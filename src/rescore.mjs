#!/usr/bin/env node
// Re-score saved runs with the current comparison rules, without sending anything.
//   node src/rescore.mjs results/<run> [results/<run> ...]
// Later runs win for the same gateway and case. Writes results/combined/.

import { readdir, readFile, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { CASES } from '../cases/index.mjs';
import { GATEWAYS } from './gateways.mjs';
import { compareRun } from './flow.mjs';
import { score, leaderboardMarkdown } from './score.mjs';

const dirs = process.argv.slice(2);
if (!dirs.length) {
  console.error('Usage: node src/rescore.mjs results/<run> [more runs]');
  process.exit(1);
}
const byId = new Map(CASES.map((c) => [c.id, c]));
const merged = new Map();

for (const dir of dirs) {
  const raw = join(dir, 'raw');
  const files = await readdir(raw);
  for (const f of files) {
    const [caseId, target] = f.replace(/\.json$/, '').split('__');
    if (target === 'direct' || !byId.has(caseId)) continue;
    const c = byId.get(caseId);
    const baselines = JSON.parse(await readFile(join(raw, `${caseId}__direct.json`), 'utf8'));
    const run = JSON.parse(await readFile(join(raw, f), 'utf8'));
    const result = compareRun(baselines, run, c);
    merged.set(`${target} ${caseId}`, { gateway: target, case: caseId, category: c.category, scored: c.scored !== false, run: dir, ...result });
  }
}

const results = [...merged.values()];
const rows = score(results);
const names = Object.fromEntries(Object.entries(GATEWAYS).map(([id, g]) => [id, g.name]));
const board = leaderboardMarkdown(rows, names);
const out = 'results/combined';
await mkdir(out, { recursive: true });
await writeFile(join(out, 'results.json'), JSON.stringify({ runs: dirs, results, rows }, null, 2));
await writeFile(join(out, 'leaderboard.md'), `${board}\n`);
console.log(board);
