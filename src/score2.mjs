// Scoring, version 2. Written down before the next run so the rules can't follow the results.
//
// Every scored result lands in exactly one class:
//
//   match     same as the provider, or only blank fields / transport metadata missing
//   shape     the answer is right but a field or stream event the provider sends is missing
//   loud      the gateway refused or errored where the provider would not, or changed an
//             error's status. You find out, because your call fails.
//   silent    the gateway returned success but did something else: it accepted a request the
//             provider rejects, ignored an option, or changed a value we check exactly
//             (token counts, tool names, stop behavior). You don't find out.
//   absent    the gateway has no endpoint for this API format
//
// Three numbers per gateway, never blended into one:
//
//   Coverage        share of cases the gateway has an endpoint for          (1 - absent / all)
//   Fidelity        of the cases it covers, the share that are `match`
//   Silent changes  how many covered cases are `silent`, the count to read first
//
// A missing endpoint costs coverage once per case and never touches fidelity, so a gateway
// isn't marked wrong for something it doesn't claim to do. Skipped, invalid and unscored
// cases are left out of everything.

export const CLASSES = ['match', 'shape', 'loud', 'silent', 'absent'];

const SILENT = [
  /gateway accepted/, // provider rejected, gateway returned 2xx
  /: expected .* got /, // spec check: an option was ignored
  /: provider \d+, gateway/, // a count that should be positive came back zero or missing
  /provider returned valid JSON, gateway did not/,
  /provider returned it, gateway returned nothing/,
  /gateway's does not|not at the gateway/, // an instruction or the schema order didn't survive // asked for and silently not delivered
  /contains ".*", provider's did not/,
  /streamed tool/,
  /gateway streamed, provider did not|provider streamed, gateway did not/,
];
const LOUD = [/gateway rejected/, /transport error/, /^status \d+ became \d+/, /flow stopped/, /could not build this turn/];

export function classifyDiff(diff) {
  const d = diff.replace(/^turn \d+: /, '');
  if (/^unsupported:/.test(d)) return 'absent';
  if (SILENT.some((re) => re.test(d))) return 'silent';
  if (LOUD.some((re) => re.test(d))) return 'loud';
  // An exact-value check: "<path>: <a> became <b>". Type changes and status changes are handled above/below.
  if (/ became /.test(d) && !/^type of /.test(d)) return 'silent';
  return 'shape';
}

const ORDER = { match: 0, shape: 1, loud: 2, silent: 3, absent: 4 };

// The class of one result: the most serious class among its differences.
export function classify(result) {
  if (['pass', 'minor'].includes(result.verdict)) return 'match';
  if (!['changed', 'fail'].includes(result.verdict)) return null; // skipped, invalid
  let worst = result.verdict === 'fail' ? 'loud' : 'shape';
  for (const d of result.diffs ?? []) {
    const c = classifyDiff(d);
    if (c === 'absent') return 'absent';
    if (ORDER[c] > ORDER[worst]) worst = c;
  }
  return worst;
}

export function score2(results) {
  const byGateway = new Map();
  for (const r of results) {
    if (r.scored === false) continue;
    const cls = classify(r);
    if (!cls) continue;
    if (!byGateway.has(r.gateway)) byGateway.set(r.gateway, []);
    byGateway.get(r.gateway).push({ ...r, cls });
  }
  const rows = [];
  for (const [gateway, rs] of byGateway) {
    const counts = Object.fromEntries(CLASSES.map((c) => [c, rs.filter((r) => r.cls === c).length]));
    const covered = rs.length - counts.absent;
    const categories = {};
    for (const r of rs) {
      const c = (categories[r.category] ??= { covered: 0, match: 0, silent: 0, total: 0 });
      c.total++;
      if (r.cls !== 'absent') c.covered++;
      if (r.cls === 'match') c.match++;
      if (r.cls === 'silent') c.silent++;
    }
    rows.push({
      gateway,
      total: rs.length,
      coverage: rs.length ? covered / rs.length : null,
      fidelity: covered ? counts.match / covered : null,
      silent: counts.silent,
      counts,
      categories,
      silentCases: rs.filter((r) => r.cls === 'silent').map((r) => r.case),
    });
  }
  // Fewest silent changes first, then highest fidelity.
  rows.sort((a, b) => a.silent - b.silent || (b.fidelity ?? -1) - (a.fidelity ?? -1));
  return rows;
}

export function leaderboard2(rows, names = {}) {
  const pct = (v) => (v === null ? '–' : `${Math.round(v * 100)}%`);
  const lines = [
    '| Gateway | Silent changes | Fidelity | Coverage | Match / shape / loud / silent / no endpoint |',
    '| --- | --- | --- | --- | --- |',
  ];
  for (const r of rows) {
    const c = r.counts;
    lines.push(`| ${names[r.gateway] ?? r.gateway} | ${r.silent} | ${pct(r.fidelity)} | ${pct(r.coverage)} | ${c.match} / ${c.shape} / ${c.loud} / ${c.silent} / ${c.absent} |`);
  }
  return lines.join('\n');
}
