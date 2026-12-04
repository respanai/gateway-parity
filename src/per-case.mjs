#!/usr/bin/env node
// Per-case table: what the provider returned and what each gateway returned.
//   node src/per-case.mjs   (reads results/combined/results.json, writes results/per-case.csv and .md)
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CASES } from '../cases/index.mjs';

const { results } = JSON.parse(readFileSync('results/combined/results.json', 'utf8'));
const v1 = new Set(JSON.parse(readFileSync('results/results-v1.json', 'utf8')).results.filter((r) => r.verdict !== 'skipped').map((r) => r.case));
const GW = [['respan2', 'Respan'], ['openrouter', 'OpenRouter'], ['vercel', 'Vercel'], ['litellm', 'LiteLLM'], ['bifrost', 'Bifrost']];
const read = (p) => { try { return JSON.parse(readFileSync(p, 'utf8')); } catch { return null; } };
const statuses = (responses) => (responses ?? []).map((r) => r.status || (r.unsupported ? 'no endpoint' : r.skipped ? 'skipped' : r.transportError ?? '?')).join(' > ');

const rows = [];
for (const c of CASES) {
  const row = { case: c.id, category: c.category, title: c.title, in_v1_score: v1.has(c.id) && c.scored !== false ? 'yes' : 'no', scored: c.scored === false ? 'no' : 'yes', source: c.source ?? '' };
  let direct = '';
  for (const [id, name] of GW) {
    const r = results.find((x) => x.gateway === id && x.case === c.id);
    if (!r) { row[name] = ''; row[`${name} status`] = ''; row[`${name} difference`] = ''; continue; }
    const raw = read(join(r.run, 'raw', `${c.id}__${id}.json`));
    if (!direct) direct = statuses(read(join(r.run, 'raw', `${c.id}__direct.json`))?.[0]?.responses);
    row[name] = r.verdict;
    row[`${name} status`] = statuses(raw?.responses);
    row[`${name} difference`] = [...r.diffs, ...(r.verdict === 'minor' ? r.minor ?? [] : [])].slice(0, 3).join('; ');
  }
  row.provider_status = direct;
  if (GW.some(([, n]) => row[n])) rows.push(row); // skip cases that were never run
}

const cols = ['case', 'category', 'title', 'in_v1_score', 'scored', 'provider_status', ...GW.flatMap(([, n]) => [n, `${n} status`, `${n} difference`]), 'source'];
const csv = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
writeFileSync('results/per-case.csv', [cols.join(','), ...rows.map((r) => cols.map((k) => csv(r[k])).join(','))].join('\n') + '\n');

const md = ['| Case | Provider | ' + GW.map(([, n]) => n).join(' | ') + ' |', '| --- | --- | ' + GW.map(() => '---').join(' | ') + ' |'];
for (const r of rows) md.push(`| \`${r.case}\` | ${r.provider_status} | ${GW.map(([, n]) => (r[n] ? `${r[n]} (${r[`${n} status`]})` : '')).join(' | ')} |`);
writeFileSync('results/per-case.md', md.join('\n') + '\n');
console.log(rows.length, 'cases written');
