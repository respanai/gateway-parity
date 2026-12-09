#!/usr/bin/env node
// Copy finished runs from results/ (working, not committed) into data/ (committed), with
// account identifiers removed. Run after a run you want to publish:
//   node scripts/publish-data.mjs results/<run> [results/<run> ...]
import { cpSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';

const SCRUB = [
  [/org-[A-Za-z0-9]{16,}/g, 'org-REDACTED'], // OpenAI organization ids in error messages
  [/user-[a-z0-9]{20,}/g, 'user-REDACTED'], // account ids some gateways echo from provider headers
  [/proj_[A-Za-z0-9]{16,}/g, 'proj_REDACTED'], // OpenAI project ids, same headers
  [/(anthropic-organization-id\\?":\s*(?:\[\s*)?\\?")[0-9a-f-]{36}/gi, '$1REDACTED'], // Anthropic organization ids, same headers
];
const scrub = (text) => SCRUB.reduce((t, [re, to]) => t.replace(re, to), text);

function copy(src, dst) {
  mkdirSync(dst, { recursive: true });
  for (const name of readdirSync(src)) {
    const from = join(src, name);
    const to = join(dst, name);
    if (statSync(from).isDirectory()) copy(from, to);
    else if (name.endsWith('.json') || name.endsWith('.md')) writeFileSync(to, scrub(readFileSync(from, 'utf8')));
    else cpSync(from, to);
  }
}

const runs = process.argv.slice(2);
if (!runs.length) { console.error('Usage: node scripts/publish-data.mjs results/<run> [more]'); process.exit(1); }
for (const run of runs) copy(run, join('data', 'runs', basename(run)));
console.log(`published ${runs.length} run(s) to data/runs`);
