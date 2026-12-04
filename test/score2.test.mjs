import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classify, classifyDiff, score2, leaderboard2 } from '../src/score2.mjs';

test('differences fall into the right class', () => {
  assert.equal(classifyDiff('provider rejected (400), gateway accepted (200)'), 'silent');
  assert.equal(classifyDiff('choices.length: 2 became 1'), 'silent');
  assert.equal(classifyDiff('usage.prompt_tokens: 174775 became 8'), 'silent');
  assert.equal(classifyDiff('choices[0].message.tool_calls.length: expected 1 (parallel_tool_calls is false), got 2'), 'silent');
  assert.equal(classifyDiff('turn 2: usage.cache_read_input_tokens: provider 4503, gateway 0'), 'silent');
  assert.equal(classifyDiff('provider accepted (200), gateway rejected (413)'), 'loud');
  assert.equal(classifyDiff('status 404 became 400'), 'loud');
  assert.equal(classifyDiff('transport error: timeout'), 'loud');
  assert.equal(classifyDiff('missing field: error.type'), 'shape');
  assert.equal(classifyDiff('type of error.code: string became number'), 'shape');
  assert.equal(classifyDiff('unsupported: OpenRouter has no route for gemini.generateContent'), 'absent');
});

test('a result takes its most serious class', () => {
  assert.equal(classify({ verdict: 'minor', diffs: [] }), 'match');
  assert.equal(classify({ verdict: 'changed', diffs: ['missing field: a', 'provider rejected (400), gateway accepted (200)'] }), 'silent');
  assert.equal(classify({ verdict: 'fail', diffs: ['unsupported: no route'] }), 'absent');
  assert.equal(classify({ verdict: 'skipped', diffs: [] }), null);
});

test('a missing endpoint lowers coverage, not fidelity', () => {
  const r = (c, verdict, diffs = []) => ({ gateway: 'g', case: c, category: 'formats', verdict, diffs });
  const [row] = score2([r('a', 'pass'), r('b', 'pass'), r('c', 'fail', ['unsupported: x']), r('d', 'fail', ['unsupported: x'])]);
  assert.equal(row.coverage, 0.5);
  assert.equal(row.fidelity, 1);
  assert.equal(row.silent, 0);
});

test('fewest silent changes ranks first', () => {
  const r = (g, verdict, diffs = []) => ({ gateway: g, case: 'c' + Math.random(), category: 'errors', verdict, diffs });
  const rows = score2([r('a', 'changed', ['provider rejected (400), gateway accepted (200)']), r('a', 'pass'), r('b', 'changed', ['missing field: x']), r('b', 'pass')]);
  assert.deepEqual(rows.map((x) => x.gateway), ['b', 'a']);
  assert.match(leaderboard2(rows), /\| b \| 0 \| 50% \| 100% \|/);
});
