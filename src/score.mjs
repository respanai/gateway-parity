// Turn per-case verdicts into the leaderboard.
//
// Category score = % of that category's scored cases that pass.
// Overall = plain average of the category scores, no weights.
// "minor" (only null or empty fields missing) counts as a pass; "changed" never does.
// All four counts are always shown.
// skipped and invalid cases are left out of every score.

export const CATEGORIES = ['limits', 'formats', 'features', 'tools', 'streaming', 'usage', 'errors'];

export const CATEGORY_LABELS = {
  limits: 'Limits',
  formats: 'Formats',
  features: 'Provider features',
  tools: 'Tool calls',
  streaming: 'Streaming',
  usage: 'Usage',
  errors: 'Errors',
};

const SCORED = new Set(['pass', 'minor', 'changed', 'fail']);
// Counts as a pass on the leaderboard: exact, or only null/empty fields missing.
const OK = new Set(['pass', 'minor']);

export function score(results) {
  const byGateway = new Map();
  for (const r of results) {
    if (!byGateway.has(r.gateway)) byGateway.set(r.gateway, []);
    byGateway.get(r.gateway).push(r);
  }

  const rows = [];
  for (const [gateway, all] of byGateway) {
    // Cases marked scored: false are recorded for the write-up but left out of scores.
    const rs = all.filter((r) => r.scored !== false);
    const counts = { pass: 0, minor: 0, changed: 0, fail: 0, skipped: 0, invalid: 0, unscored: all.length - rs.length };
    const categories = {};
    for (const cat of CATEGORIES) {
      const scored = rs.filter((r) => r.category === cat && SCORED.has(r.verdict));
      categories[cat] = scored.length ? scored.filter((r) => OK.has(r.verdict)).length / scored.length : null;
    }
    for (const r of rs) counts[r.verdict] = (counts[r.verdict] ?? 0) + 1;
    const present = Object.values(categories).filter((v) => v !== null);
    const overall = present.length ? present.reduce((a, b) => a + b, 0) / present.length : null;
    rows.push({ gateway, overall, categories, counts });
  }

  rows.sort((a, b) => (b.overall ?? -1) - (a.overall ?? -1));
  return rows;
}

export function leaderboardMarkdown(rows, names = {}) {
  const pct = (v) => (v === null ? '–' : `${Math.round(v * 100)}%`);
  const header = ['Gateway', 'Overall', ...CATEGORIES.map((c) => CATEGORY_LABELS[c]), 'Exact / minor / changed / fail'];
  const lines = [
    `| ${header.join(' | ')} |`,
    `| ${header.map(() => '---').join(' | ')} |`,
  ];
  for (const r of rows) {
    const cells = [
      names[r.gateway] ?? r.gateway,
      pct(r.overall),
      ...CATEGORIES.map((c) => pct(r.categories[c])),
      `${r.counts.pass} / ${r.counts.minor} / ${r.counts.changed} / ${r.counts.fail}`,
    ];
    lines.push(`| ${cells.join(' | ')} |`);
  }
  return lines.join('\n');
}
