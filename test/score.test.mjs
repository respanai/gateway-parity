import { test } from 'node:test';
import assert from 'node:assert/strict';
import { score, leaderboardMarkdown } from '../src/score.mjs';

const r = (gateway, category, verdict) => ({ gateway, category, verdict });

test('category score is % pass, overall is the plain average', () => {
  const [row] = score([r('g', 'limits', 'pass'), r('g', 'limits', 'fail'), r('g', 'errors', 'pass'), r('g', 'errors', 'changed')]);
  assert.equal(row.categories.limits, 0.5);
  assert.equal(row.categories.errors, 0.5);
  assert.equal(row.overall, 0.5);
  assert.deepEqual([row.counts.pass, row.counts.changed, row.counts.fail], [2, 1, 1]);
});

test('skipped and invalid cases are left out of scores', () => {
  const [row] = score([r('g', 'formats', 'pass'), r('g', 'formats', 'skipped'), r('g', 'formats', 'invalid')]);
  assert.equal(row.categories.formats, 1);
  assert.equal(row.categories.limits, null);
  assert.equal(row.overall, 1);
});

test('rows sort by overall, leaderboard renders', () => {
  const rows = score([r('a', 'limits', 'fail'), r('b', 'limits', 'pass')]);
  assert.deepEqual(rows.map((x) => x.gateway), ['b', 'a']);
  const md = leaderboardMarkdown(rows, { b: 'Gateway B' });
  assert.match(md, /\| Gateway B \| 100% \| 100% \| – /);
});

test('cases marked scored: false are counted but not scored', () => {
  const [row] = score([
    { gateway: 'g', category: 'features', verdict: 'pass' },
    { gateway: 'g', category: 'features', verdict: 'changed', scored: false },
  ]);
  assert.equal(row.categories.features, 1);
  assert.equal(row.counts.unscored, 1);
  assert.equal(row.counts.changed, 0);
});
