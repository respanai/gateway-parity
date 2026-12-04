#!/usr/bin/env node
// Run the benchmark.
//
//   node src/run.mjs --dry-run                       print every request, send nothing
//   node src/run.mjs --gateways respan,openrouter    run against these gateways
//   node src/run.mjs --category limits --case <id>   narrow the cases
//   node src/run.mjs --include-costly                also run cases marked costly
//
// Each case is sent direct to the provider first (twice by default, to learn
// which fields vary on their own), then through each gateway, and compared.

import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { CASES } from '../cases/index.mjs';
import { FORMATS, PROVIDERS } from './providers.mjs';
import { GATEWAYS, listGateways } from './gateways.mjs';
import { buildRequest, redact, stepsOf } from './route.mjs';
import { send } from './http.mjs';
import { runPath, compareRun } from './flow.mjs';
import { score, leaderboardMarkdown } from './score.mjs';

const { values: args } = parseArgs({
  options: {
    gateways: { type: 'string' },
    category: { type: 'string' },
    case: { type: 'string' },
    'dry-run': { type: 'boolean', default: false },
    'include-costly': { type: 'boolean', default: false },
    // Run only the size sweep (large uploads), or leave it out by default.
    sweep: { type: 'boolean', default: false },
    'baseline-runs': { type: 'string', default: '2' },
    provider: { type: 'string' },
    format: { type: 'string' },
    // Step 0: score the provider against itself. Every case should pass; any
    // "changed" is a false positive in our comparison, not a gateway finding.
    'self-check': { type: 'boolean', default: false },
    out: { type: 'string', default: 'results' },
  },
});

const selfCheck = args['self-check'];
const gatewayIds = selfCheck ? [] : listGateways(args.gateways?.split(',')).filter((id) => id !== 'direct');
const providers = args.provider?.split(',');
const cases = CASES.filter(
  (c) =>
    (!args.category || c.category === args.category) &&
    (!args.case || args.case.split(',').includes(c.id)) &&
    (!providers || providers.includes(FORMATS[c.format].provider)) &&
    (!args.format || args.format.split(',').includes(c.format)) &&
    (args['include-costly'] || !c.costly) &&
    Boolean(c.sweep) === args.sweep,
);

if (!cases.length) {
  console.error('No cases match those filters.');
  process.exit(1);
}

if (args['dry-run']) {
  for (const c of cases) {
    const turns = c.steps?.length ?? 1;
    console.log(`\n# ${c.id} [${c.category}] ${c.title}${turns > 1 ? ` (${turns} turns, first shown)` : ''}`);
    for (const target of ['direct', ...gatewayIds]) {
      const req = buildRequest(stepsOf(c)[0], target);
      console.log(`  ${target}:`, JSON.stringify(redact(req)));
    }
  }
  console.log(`\n${cases.length} cases x ${gatewayIds.length} gateways (dry run, nothing sent).`);
  process.exit(0);
}

const neededKeys = new Set(cases.map((c) => PROVIDERS[FORMATS[c.format].provider].envKey));
for (const g of gatewayIds) if (GATEWAYS[g].envKey) neededKeys.add(GATEWAYS[g].envKey);
const missing = [...neededKeys].filter((k) => !process.env[k]);
if (missing.length) {
  console.error(`Missing env vars: ${missing.join(', ')}. Set them in the environment (see .env.example).`);
  process.exit(1);
}

const runId = new Date().toISOString().replace(/[:.]/g, '-');
const outDir = join(args.out, runId);
await mkdir(join(outDir, 'raw'), { recursive: true });

const baselineRuns = selfCheck ? 3 : Math.max(1, Number(args['baseline-runs']));
const results = [];

for (const c of cases) {
  const baselines = [];
  for (let i = 0; i < baselineRuns; i++) baselines.push(await runPath(c, 'direct', send));
  await saveRaw(c.id, 'direct', baselines.map((r) => ({ requests: r.requests.map(redact), responses: r.responses })));

  if (selfCheck) {
    // Run 3 plays the gateway, scored with the noise learned from runs 1 and 2.
    const result = compareRun(baselines, baselines[2], c);
    results.push({ gateway: 'self', case: c.id, category: c.category, scored: c.scored !== false, ...result });
    const statuses = baselines.map((r) => r.responses.map((x) => x.status ?? (x.skipped ? 'skip' : '?')).join('>')).join(',');
    console.log(`${result.verdict.padEnd(8)} [${statuses}] ${c.id}${result.diffs.length ? `  (${result.diffs.join('; ')})` : ''}`);
    continue;
  }

  for (const g of gatewayIds) {
    const run = await runPath(c, g, send);
    const result = compareRun(baselines, run, c);
    results.push({ gateway: g, case: c.id, category: c.category, scored: c.scored !== false, ...result });
    await saveRaw(c.id, g, { requests: run.requests.map(redact), responses: run.responses, result });
    console.log(`${result.verdict.padEnd(8)} ${g.padEnd(11)} ${c.id}${result.diffs.length ? `  (${result.diffs[0]})` : ''}`);
  }
}

const rows = score(results);
const names = Object.fromEntries(Object.entries(GATEWAYS).map(([id, g]) => [id, g.name]));
const board = leaderboardMarkdown(rows, names);
await writeFile(join(outDir, 'results.json'), JSON.stringify({ runId, cases: cases.map((c) => c.id), results, rows }, null, 2));
await writeFile(join(outDir, 'leaderboard.md'), `${board}\n`);
console.log(`\n${board}\n\nSaved to ${outDir}`);

async function saveRaw(caseId, target, data) {
  await writeFile(join(outDir, 'raw', `${caseId}__${target}.json`), JSON.stringify(data, null, 2));
}
