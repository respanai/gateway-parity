import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compare, baselineNoise, shapeOf } from '../src/compare.mjs';
import { FORMATS } from '../src/providers.mjs';

const ok = (body) => ({ status: 200, body });
const chat = (content, extra = {}) =>
  ok({ id: 'x', choices: [{ index: 0, message: { role: 'assistant', content } }], usage: { prompt_tokens: 9, completion_tokens: 2 }, ...extra });

test('same structure, different text passes', () => {
  assert.equal(compare(chat('OK'), chat('Okay!')).verdict, 'pass');
});

test('a dropped field is changed', () => {
  const cand = chat('OK');
  delete cand.body.usage;
  const r = compare(chat('OK'), cand);
  assert.equal(r.verdict, 'changed');
  assert.ok(r.diffs.some((d) => d.includes('usage')));
});

test('extra gateway fields are reported but not penalized', () => {
  const r = compare(chat('OK'), chat('OK', { provider: 'openai' }));
  assert.equal(r.verdict, 'pass');
  assert.ok(r.info.some((i) => i.includes('provider')));
});

test('gateway rejecting what the provider accepts fails', () => {
  const r = compare(chat('OK'), { status: 413, body: { error: 'too large' } });
  assert.equal(r.verdict, 'fail');
});

test('a different error status is changed', () => {
  const errorCase = { expect: { status: 400 } };
  const r = compare({ status: 400, body: { error: { message: 'x' } } }, { status: 500, body: { error: { message: 'y' } } }, errorCase);
  assert.equal(r.verdict, 'changed');
});

test('same error status and shape passes', () => {
  const err = (m) => ({ status: 400, body: { error: { message: m, type: 'invalid_request_error' } } });
  assert.equal(compare(err('a'), err('b'), { expect: { status: 400 } }).verdict, 'pass');
});

test('unsupported route fails, skipped baseline skips', () => {
  assert.equal(compare(chat('OK'), { unsupported: 'no route' }).verdict, 'fail');
  assert.equal(compare({ skipped: 'websocket' }, { unsupported: 'no route' }).verdict, 'skipped');
});

test('baseline that fails makes the case invalid', () => {
  assert.equal(compare({ status: 0, transportError: 'timeout' }, chat('OK')).verdict, 'invalid');
  assert.equal(compare({ status: 200, body: {} }, chat('OK'), { expect: { status: 400 } }).verdict, 'invalid');
});

test('exact values must match', () => {
  const cand = chat('OK');
  cand.body.usage.prompt_tokens = 12;
  const r = compare(chat('OK'), cand, { compare: { exact: ['usage.prompt_tokens'] } });
  assert.equal(r.verdict, 'changed');
  assert.ok(r.diffs[0].includes('usage.prompt_tokens'));
});

test('null is compatible with any type', () => {
  assert.equal(compare(chat(null), chat('OK')).verdict, 'pass');
});

const sse = (...types) => types.map((t) => ({ event: t, data: JSON.stringify({ type: t, usage: t === 'message_delta' ? { output_tokens: 3 } : undefined }) }));
const stream = (...types) => ({ status: 200, events: sse(...types) });
const eventType = FORMATS['anthropic.messages'].eventType;

test('stream with the same events passes', () => {
  const s = ['message_start', 'content_block_start', 'content_block_delta', 'content_block_stop', 'message_delta', 'message_stop'];
  assert.equal(compare(stream(...s), stream(...s), {}, { eventType }).verdict, 'pass');
});

test('a missing stream event is changed', () => {
  const r = compare(stream('message_start', 'message_delta', 'message_stop'), stream('message_start', 'message_stop'), {}, { eventType });
  assert.equal(r.verdict, 'changed');
  assert.ok(r.diffs.some((d) => d.includes('message_delta')));
});

test('events out of order are changed', () => {
  const r = compare(stream('message_start', 'message_stop'), stream('message_stop', 'message_start'), {}, { eventType });
  assert.equal(r.verdict, 'changed');
});

test('fields that vary between two baseline runs are ignored', () => {
  const a = chat('OK');
  const b = chat('OK', { system_fingerprint: 'fp' });
  const noise = baselineNoise(a, b);
  assert.deepEqual(noise, ['system_fingerprint']);
  assert.equal(compare(b, a, {}, { noise }).verdict, 'pass');
});

test('shapeOf merges array items', () => {
  const s = shapeOf({ a: [{ x: 1 }, { y: 'z' }] });
  assert.equal(s.get('a[].x'), 'number');
  assert.equal(s.get('a[].y'), 'string');
});

test('an error baseline makes a non-error case invalid, not a pass', () => {
  const rejected = { status: 422, body: { error: { code: 422 } } };
  assert.equal(compare(rejected, rejected).verdict, 'invalid');
  assert.equal(compare(rejected, rejected, { expect: { anyStatus: true } }).verdict, 'pass');
  assert.equal(compare(rejected, rejected, { expect: { status: 422 } }).verdict, 'pass');
});

test('positive check: cache reads must survive', () => {
  const r = (n) => ({ status: 200, body: { usage: { cache_read_input_tokens: n } } });
  const c = { compare: { checks: [{ kind: 'positive', path: 'usage.cache_read_input_tokens' }] } };
  assert.equal(compare(r(3203), r(3203), c).verdict, 'pass');
  assert.equal(compare(r(3203), r(0), c).verdict, 'changed');
  assert.equal(compare(r(0), r(0), c).verdict, 'pass');
});

test('json check: JSON output must stay JSON', () => {
  const r = (s) => ({ status: 200, body: { choices: [{ message: { content: s } }] } });
  const c = { compare: { checks: [{ kind: 'json', path: 'choices[0].message.content' }] } };
  assert.equal(compare(r('{"a":1}'), r('{"b":2}'), c).verdict, 'pass');
  assert.equal(compare(r('{"a":1}'), r('```json\n{"a":1}\n```'), c).verdict, 'changed');
});

test('streamToolArgs check: deltas reassemble into JSON', () => {
  const ev = (...parts) => ({
    status: 200,
    events: parts.map((p) => ({ data: JSON.stringify({ choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: p } }] } }] }) })),
  });
  const c = { compare: { checks: [{ kind: 'streamToolArgs' }] } };
  assert.equal(compare(ev('{"ci', 'ty":"Paris"}'), ev('{"city"', ':"Rome"}'), c).verdict, 'pass');
  assert.equal(compare(ev('{"ci', 'ty":"Paris"}'), ev('{"city":'), c).verdict, 'changed');
});

test('spec check: the gateway is held to the spec, a provider miss is only noted', () => {
  const r = (name) => ({ status: 200, body: { choices: [{ message: { tool_calls: [{ function: { name } }] } }] } });
  const c = { compare: { checks: [{ kind: 'spec', path: 'choices[0].message.tool_calls[0].function.name', equals: 'get_time', why: 'tool_choice names it' }] } };
  // Provider ignores tool_choice, gateway honors it: pass, with a note about the provider.
  const ok = compare(r('get_weather'), r('get_time'), c);
  assert.equal(ok.verdict, 'pass');
  assert.ok(ok.info.some((i) => i.startsWith("provider's own endpoint misses the spec")));
  // Gateway ignores it: changed, even though the provider did the same.
  assert.equal(compare(r('get_weather'), r('get_weather'), c).verdict, 'changed');
});

test('contains / before / blocksSequential checks', () => {
  const chat = (t) => ({ status: 200, body: { choices: [{ message: { content: t } }] } });
  const c1 = { compare: { checks: [{ kind: 'contains', text: 'PINEAPPLE' }] } };
  assert.equal(compare(chat('PINEAPPLE'), chat('PINEAPPLE!'), c1).verdict, 'pass');
  assert.equal(compare(chat('PINEAPPLE'), chat('Hello there'), c1).verdict, 'changed');
  const resp = (t) => ({ status: 200, body: { output: [{ type: 'reasoning' }, { type: 'message', content: [{ type: 'output_text', text: t }] }] } });
  const c2 = { compare: { checks: [{ kind: 'before', first: '"zebra"', second: '"apple"' }] } };
  assert.equal(compare(resp('{"zebra":"x","apple":"x"}'), resp('{"apple":"x","zebra":"x"}'), c2).verdict, 'changed');
  const ev = (...types) => ({ status: 200, events: types.map(([type, index]) => ({ event: type, data: JSON.stringify({ type, index }) })) });
  const c3 = { compare: { checks: [{ kind: 'blocksSequential' }] } };
  const good = ev(['content_block_start', 0], ['content_block_stop', 0], ['content_block_start', 1], ['content_block_stop', 1]);
  const bad = ev(['content_block_start', 0], ['content_block_start', 1], ['content_block_stop', 0], ['content_block_stop', 1]);
  assert.equal(compare(good, good, c3).verdict, 'pass');
  assert.equal(compare(good, bad, c3).verdict, 'changed');
});

test('a baseline that failed on our own account is invalid, even when any status is accepted', () => {
  const broke = { status: 400, body: { type: 'error', error: { type: 'invalid_request_error', message: 'Your credit balance is too low to access the Anthropic API.' } } };
  const ok = { status: 200, body: { content: [{ type: 'text', text: 'OK' }] } };
  assert.equal(compare(broke, ok, { expect: { anyStatus: true } }).verdict, 'invalid');
  assert.equal(compare({ status: 401, body: {} }, ok, { expect: { anyStatus: true } }).verdict, 'invalid');
});
