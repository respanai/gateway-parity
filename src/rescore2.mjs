#!/usr/bin/env node
// Print the version-2 leaderboard for results/combined/results.json (or a file given as an argument).
import { readFileSync, writeFileSync } from 'node:fs';
import { score2, leaderboard2 } from './score2.mjs';
const given = process.argv.slice(2).find((a) => !a.startsWith('--'));
const file = given ?? 'results/combined/results.json';
const { results } = JSON.parse(readFileSync(file, 'utf8'));
const rows = score2(results);
const names = { respan2: 'Respan', respan: 'Respan (api.respan.ai)', openrouter: 'OpenRouter', vercel: 'Vercel AI Gateway', litellm: 'LiteLLM', bifrost: 'Bifrost' };
const md = leaderboard2(rows, names);
if (!given) writeFileSync('results/combined/leaderboard-v2.md', md + '\n');
console.log(md);
if (process.argv.includes('--silent')) for (const r of rows) console.log(`\n${names[r.gateway] ?? r.gateway} silent changes:\n  ${r.silentCases.join('\n  ')}`);
