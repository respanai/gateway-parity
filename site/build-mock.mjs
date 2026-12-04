#!/usr/bin/env node
// Build the landing-page mockup: site/index.html with the benchmark data inlined.
//   node site/build-mock.mjs            (reads results/combined/results.json)
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CASES } from '../cases/index.mjs';
import { classify, score2 } from '../src/score2.mjs';

const { results, runs } = JSON.parse(readFileSync('results/combined/results.json', 'utf8'));
const GW = [['respan2', 'Respan'], ['litellm', 'LiteLLM'], ['vercel', 'Vercel AI Gateway'], ['openrouter', 'OpenRouter'], ['bifrost', 'Bifrost']];
const read = (p) => { try { return JSON.parse(readFileSync(p, 'utf8')); } catch { return null; } };
const status = (responses) => (responses ?? []).map((r) => r.status || (r.unsupported ? 'none' : r.transportError ?? '?')).join(' > ');
const provider = (f) => ({ openai: 'OpenAI', anthropic: 'Anthropic', gemini: 'Gemini' })[f.split('.')[0]];

const cases = [];
for (const c of CASES) {
  const row = { id: c.id, cat: c.category, title: c.title, provider: provider(c.format), source: c.source ?? '', scored: c.scored !== false, direct: '', r: {} };
  for (const [id] of GW) {
    const res = results.find((x) => x.gateway === id && x.case === c.id);
    if (!res) continue;
    const cls = classify(res);
    if (!cls) continue;
    const raw = read(join(res.run, 'raw', `${c.id}__${id}.json`));
    if (!row.direct) row.direct = status(read(join(res.run, 'raw', `${c.id}__direct.json`))?.[0]?.responses);
    row.r[id] = { c: cls, s: status(raw?.responses), d: (res.diffs ?? []).slice(0, 3) };
  }
  if (Object.keys(row.r).length) cases.push(row);
}
const rows = score2(results).map((r) => ({ id: r.gateway, silent: r.silent, fidelity: r.fidelity, coverage: r.coverage, counts: r.counts }));
const dates = [...new Set(runs.map((d) => d.match(/\d{4}-\d{2}-\d{2}/)?.[0]).filter(Boolean))].sort();
const data = { gateways: GW.map(([id, name]) => ({ id, name })), rows, cases, dates };
const html = readFileSync('site/template.html', 'utf8').replace('/*__DATA__*/', `const DATA = ${JSON.stringify(data)};`);
writeFileSync('site/index.html', html);
console.log(cases.length, 'cases,', (html.length / 1024).toFixed(0), 'KB, runs', dates.join(', '));
