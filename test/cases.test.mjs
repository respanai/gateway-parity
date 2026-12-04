import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CASES } from '../cases/index.mjs';
import { CATEGORIES } from '../src/score.mjs';
import { FORMATS } from '../src/providers.mjs';
import { GATEWAYS } from '../src/gateways.mjs';
import { buildRequest, stepsOf } from '../src/route.mjs';
import { parseSse } from '../src/http.mjs';

test('case ids are unique and well formed', () => {
  const ids = CASES.map((c) => c.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const c of CASES) {
    assert.ok(CATEGORIES.includes(c.category), `${c.id}: bad category`);
    assert.ok(c.id.startsWith(`${c.category}.`), `${c.id}: id must start with its category`);
    assert.ok(FORMATS[c.format], `${c.id}: unknown format`);
    assert.ok(c.title, `${c.id}: needs a title`);
  }
});

test('every category has at least one case', () => {
  for (const cat of CATEGORIES) assert.ok(CASES.some((c) => c.category === cat), `no cases for ${cat}`);
});

test('every case builds a request for every target', () => {
  const env = { LITELLM_BASE_URL: 'http://localhost:4000', BIFROST_BASE_URL: 'http://localhost:8080' };
  for (const c of CASES) {
    for (const target of Object.keys(GATEWAYS)) {
      const req = buildRequest(stepsOf(c)[0], target, env);
      if (req.unsupported || req.skipped) continue;
      assert.match(req.url, /^https?:\/\//, `${c.id} -> ${target}`);
      if (req.body) JSON.stringify(req.body);
    }
  }
});

test('routes: direct, Respan strips /v1, local gateways use their base URL, missing route is unsupported', () => {
  const c = CASES.find((x) => x.format === 'openai.chat' && !x.costly);
  assert.equal(buildRequest(c, 'direct', {}).url, 'https://api.openai.com/v1/chat/completions');
  assert.equal(buildRequest(c, 'respan', {}).url, 'https://api.respan.ai/api/chat/completions');
  assert.equal(
    buildRequest(c, 'litellm', { LITELLM_BASE_URL: 'http://localhost:4000/' }).url,
    'http://localhost:4000/v1/chat/completions',
  );
  const g = CASES.find((x) => x.format === 'gemini.generateContent');
  assert.ok(buildRequest(g, 'openrouter', {}).unsupported);
  assert.ok(buildRequest(c, 'litellm', {}).skipped, 'unset gateway URL is skipped, not a failure');
  assert.match(buildRequest(g, 'direct', { GEMINI_MODEL: 'm' }).url, /models\/.+:generateContent$/);
});

test('OpenRouter model names get a provider prefix', () => {
  const c = CASES.find((x) => x.format === 'openai.chat' && !x.costly);
  assert.match(buildRequest(c, 'openrouter', {}).body.model, /^openai\//);
});

test('parseSse reads named and unnamed events', () => {
  const events = parseSse('event: message_start\ndata: {"a":1}\n\n: ping\n\ndata: {"b":2}\n\ndata: [DONE]\n\n');
  assert.deepEqual(events, [
    { event: 'message_start', data: '{"a":1}' },
    { event: undefined, data: '{"b":2}' },
    { event: undefined, data: '[DONE]' },
  ]);
});

test('gateway model names: lookup table first, then the route rule', () => {
  const claude = CASES.find((x) => x.id === 'formats.anthropic-compat.basic');
  const gem = CASES.find((x) => x.id === 'formats.gemini-compat.basic');
  assert.equal(buildRequest(claude, 'openrouter', {}).body.model, 'anthropic/claude-haiku-5.5');
  assert.match(buildRequest(gem, 'openrouter', {}).body.model, /^google\//);
  assert.equal(buildRequest(claude, 'openrouter', {}).url, 'https://openrouter.ai/api/v1/chat/completions');
  assert.equal(buildRequest(gem, 'direct', {}).url, 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions');
});
