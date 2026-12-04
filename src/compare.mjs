// Score one gateway response against the direct-to-provider baseline.
//
// Model text differs run to run, so we compare structure, not wording:
// status code, which fields exist and their types, which stream events arrive
// and in what order, and a few exact values the case names (token counts).
//
// Verdicts: pass | minor | changed | fail | skipped | invalid
//   minor   = only blank fields (null, empty, 0, false) or transport metadata are missing
//   fail    = the gateway rejected or doesn't support what the provider accepts
//   changed = it worked but the response differs from the provider's
//   invalid = the baseline itself failed, so the case can't be scored

import { safeJson } from './providers.mjs';

export function compare(baseline, candidate, testCase = {}, opts = {}) {
  const ignore = [...(testCase.compare?.ignore ?? []), ...(opts.noise ?? [])];
  const diffs = [];
  const minor = [];
  const info = [];

  // A case the harness can't run yet (e.g. WebSocket) is skipped for everyone.
  if (baseline.skipped || candidate.skipped) return verdict('skipped', [baseline.skipped ?? candidate.skipped]);
  if (candidate.unsupported) return verdict('fail', [`unsupported: ${candidate.unsupported}`]);
  if (!baseline.status || baseline.transportError) {
    return verdict('invalid', [`baseline failed: ${baseline.transportError ?? 'no status'}`]);
  }
  // An account problem on our side (no credit, bad key) is never a result, even for
  // cases that accept any provider answer.
  if (accountProblem(baseline)) return verdict('invalid', [`baseline hit an account problem (${baseline.status}): out of credit, over quota, or a bad key`]);
  if (testCase.expect?.status && baseline.status !== testCase.expect.status) {
    return verdict('invalid', [`baseline status ${baseline.status}, case expects ${testCase.expect.status}`]);
  }
  // A case that isn't about errors can't be scored when the direct call errors
  // (e.g. a billing 402): two identical errors would otherwise count as a pass.
  if (!testCase.expect?.status && !testCase.expect?.anyStatus && !isOk(baseline.status)) {
    return verdict('invalid', [`baseline returned ${baseline.status}, case expects success`]);
  }
  if (candidate.transportError) return verdict('fail', [`transport error: ${candidate.transportError}`]);

  const baseOk = isOk(baseline.status);
  const candOk = isOk(candidate.status);
  if (baseOk && !candOk) {
    return verdict('fail', [`provider accepted (${baseline.status}), gateway rejected (${candidate.status})`]);
  }
  if (!baseOk && candOk) diffs.push(`provider rejected (${baseline.status}), gateway accepted (${candidate.status})`);
  else if (baseline.status !== candidate.status) diffs.push(`status ${baseline.status} became ${candidate.status}`);

  // Body shape (non-streamed responses and error bodies).
  if (baseline.body !== undefined || candidate.body !== undefined) {
    const d = diffShapes(shapeOf(baseline.body), shapeOf(candidate.body), ignore);
    diffs.push(...d.diffs);
    minor.push(...d.minor);
    info.push(...d.extra.map((p) => `extra field: ${p}`));
  }

  // Streamed responses.
  if (baseline.events || candidate.events) {
    const eventType = opts.eventType ?? ((e) => e.event ?? 'message');
    if (baseline.events && !candidate.events) diffs.push('provider streamed, gateway did not');
    else if (!baseline.events && candidate.events) diffs.push('gateway streamed, provider did not');
    else {
      for (const d of diffEventOrder(baseline.events, candidate.events, eventType)) {
        // Keep-alives: Anthropic's ping, and the empty {} frames Gemini Live sends.
        (d === 'missing event: ping' || d === 'missing event: empty' ? minor : diffs).push(d);
      }
      const d = diffShapes(eventShapes(baseline.events, eventType), eventShapes(candidate.events, eventType), ignore);
      diffs.push(...d.diffs);
      minor.push(...d.minor);
      info.push(...d.extra.map((p) => `extra field: ${p}`));
    }
  }

  // Exact values the case cares about, e.g. usage.input_tokens.
  for (const path of testCase.compare?.exact ?? []) {
    const a = valueAt(finalValue(baseline), path);
    const b = valueAt(finalValue(candidate), path);
    if (a === undefined) continue;
    if (!sameValue(a, b)) diffs.push(`${path}: ${JSON.stringify(a)} became ${JSON.stringify(b)}`);
  }

  // Property checks: whatever holds for the provider must hold for the gateway.
  for (const check of testCase.compare?.checks ?? []) {
    const d = runCheck(check, baseline, candidate);
    if (d) diffs.push(d);
    const own = specDeviation(check, baseline);
    if (own) info.push(`provider's own endpoint misses the spec: ${own}`);
  }

  return verdict(diffs.length ? 'changed' : minor.length ? 'minor' : 'pass', diffs, info, minor);
}

// Paths whose shape differs between two baseline runs are noise, not gateway changes.
export function baselineNoise(a, b, eventType = (e) => e.event ?? 'message') {
  if (!a || !b) return [];
  if (a.events && b.events) return symmetricDiff(eventShapes(a.events, eventType), eventShapes(b.events, eventType));
  if (a.body !== undefined && b.body !== undefined) return symmetricDiff(shapeOf(a.body), shapeOf(b.body));
  return [];
}

function verdict(v, diffs = [], info = [], minor = []) {
  return { verdict: v, diffs, info, minor };
}

const isOk = (s) => s >= 200 && s < 300;

// Map every leaf path to its type. Arrays merge their items under "[]".
export function shapeOf(value, prefix = '', out = new Map()) {
  if (value === null || value === undefined) {
    if (prefix) out.set(prefix, mergeType(out.get(prefix), 'null'));
    return out;
  }
  if (Array.isArray(value)) {
    const p = `${prefix}[]`;
    if (value.length === 0) out.set(p, mergeType(out.get(p), 'empty'));
    for (const item of value) shapeOf(item, p, out);
    return out;
  }
  if (typeof value === 'object') {
    const keys = Object.keys(value);
    if (keys.length === 0 && prefix) out.set(prefix, mergeType(out.get(prefix), 'object'));
    for (const k of keys) shapeOf(value[k], prefix ? `${prefix}.${k}` : k, out);
    return out;
  }
  // 0, "" and false are marked ("number0") so a field that only ever held them counts as blank.
  const zero = value === 0 || value === '' || value === false;
  out.set(prefix, mergeType(out.get(prefix), zero ? `${typeof value}0` : typeof value));
  return out;
}

function mergeType(prev, next) {
  if (!prev || prev === next) return next;
  const set = new Set([...prev.split('|'), next]);
  return [...set].sort().join('|');
}

export function diffShapes(base, cand, ignore = []) {
  const diffs = [];
  const minor = [];
  const extra = [];
  const ignored = (p) => ignore.some((i) => p === i || p.startsWith(`${i}.`) || p.startsWith(`${i}[`));
  const blank = (type) => type.split('|').every((t) => t === 'null' || t === 'empty' || t.endsWith('0'));
  for (const [path, type] of base) {
    if (ignored(path)) continue;
    if (!cand.has(path)) {
      if (hasDescendant(cand, path)) continue;
      // The provider sent null or an empty list here: nothing is lost, but a strict client may notice.
      if (blank(type)) minor.push(`missing empty field: ${path}`);
      else if (isTransportMetadata(path)) minor.push(`missing metadata: ${path}`);
      else diffs.push(`missing field: ${path}`);
      continue;
    }
    if (!typesCompatible(type, cand.get(path))) diffs.push(`type of ${path}: ${type} became ${cand.get(path)}`);
  }
  for (const path of cand.keys()) {
    if (!base.has(path) && !ignored(path) && !hasDescendant(base, path)) extra.push(path);
  }
  return { diffs, minor, extra };
}

// Fields that describe the provider's own transport, not the answer: random stream
// padding, the provider's request id, and where or how fast the request ran.
// Losing them is reported as minor. The list is short on purpose.
// `payer` (billing.payer) names the account that pays, and comes and goes between direct calls.
const TRANSPORT_METADATA = ['obfuscation', 'request_id', 'service_tier', 'inference_geo', 'speed', 'system_fingerprint', 'payer'];
function isTransportMetadata(path) {
  // Keep-alive pings, and `role` repeated on stream chunks after the first.
  if (path.startsWith('event:ping.') || path === 'event:empty') return true;
  if (path.endsWith('.delta.role') && !path.startsWith('event:delta.')) return true;
  const leaf = path.split('.').pop().replace(/\[\]$/, '');
  return TRANSPORT_METADATA.includes(leaf);
}

function hasDescendant(shape, path) {
  for (const p of shape.keys()) if (p.startsWith(`${path}.`) || p.startsWith(`${path}[`)) return true;
  return false;
}

// null and empty are compatible with anything; otherwise the type sets must overlap.
function typesCompatible(a, b) {
  const real = (x) => x.split('|').filter((t) => t !== 'null' && t !== 'empty').map((t) => t.replace(/0$/, ''));
  const sa = real(a);
  const sb = real(b);
  if (!sa.length || !sb.length) return true;
  return sa.some((t) => sb.includes(t));
}

function symmetricDiff(a, b) {
  const out = new Set();
  for (const p of a.keys()) if (!b.has(p) || !typesCompatible(a.get(p), b.get(p))) out.add(p);
  for (const p of b.keys()) if (!a.has(p)) out.add(p);
  return [...out];
}

// Event types in first-seen order, consecutive repeats collapsed.
export function eventSequence(events, eventType) {
  const seq = [];
  for (const e of events) {
    const t = eventType(e);
    if (seq[seq.length - 1] !== t) seq.push(t);
  }
  return seq;
}

function diffEventOrder(baseEvents, candEvents, eventType) {
  const firstSeen = (events) => [...new Set(events.map(eventType))];
  const a = firstSeen(baseEvents);
  const b = firstSeen(candEvents);
  const diffs = a.filter((t) => !b.includes(t)).map((t) => `missing event: ${t}`);
  const common = a.filter((t) => b.includes(t));
  const commonInB = b.filter((t) => common.includes(t));
  if (common.join() !== commonInB.join()) diffs.push(`event order: ${common.join(' > ')} became ${commonInB.join(' > ')}`);
  return diffs;
}

// Shapes of each event's JSON data, keyed by event type.
function eventShapes(events, eventType) {
  const out = new Map();
  for (const e of events) {
    const data = safeJson(e.data);
    if (data && typeof data === 'object') shapeOf(data, `event:${eventType(e)}`, out);
  }
  return out;
}

// For streams, exact-value checks read the last event that has the path.
function finalValue(result) {
  if (result.body !== undefined) return result.body;
  const parsed = (result.events ?? []).map((e) => safeJson(e.data)).filter((d) => d && typeof d === 'object');
  return { _events: parsed };
}

export function valueAt(obj, path) {
  if (obj && obj._events) {
    for (let i = obj._events.length - 1; i >= 0; i--) {
      const v = valueAt(obj._events[i], path);
      if (v !== undefined) return v;
    }
    return undefined;
  }
  let cur = obj;
  for (const part of path.split('.').flatMap((p) => p.split(/\[(\d+)\]/).filter(Boolean))) {
    if (cur === null || cur === undefined) return undefined;
    cur = cur[/^\d+$/.test(part) ? Number(part) : part];
  }
  return cur;
}

function sameValue(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

// ---- property checks -------------------------------------------------------
//   { kind: 'positive', path }      provider's number > 0  =>  gateway's must be > 0 (e.g. cache reads)
//   { kind: 'json', path }          provider's text parses as JSON  =>  gateway's must too
//   { kind: 'streamToolArgs' }      OpenAI-shaped streamed tool-call arguments reassemble into valid JSON
//   { kind: 'spec', path, equals, why }  the gateway must return `equals`, whatever the provider did.
//        For cross-format cases, where the provider's own OpenAI-compatible endpoint
//        doesn't follow the OpenAI spec. A provider that misses it is noted, not scored.

export function specDeviation(check, result) {
  if (check.kind !== 'spec') return null;
  const v = valueAt(finalValue(result), check.path);
  return sameValue(v, check.equals) ? null : `${check.path}: expected ${JSON.stringify(check.equals)} (${check.why}), got ${JSON.stringify(v)}`;
}

export function runCheck(check, baseline, candidate) {
  switch (check.kind) {
    case 'spec':
      return specDeviation(check, candidate);
    case 'positive': {
      const a = Number(valueAt(finalValue(baseline), check.path));
      const b = Number(valueAt(finalValue(candidate), check.path));
      if (a > 0 && !(b > 0)) return `${check.path}: provider ${a}, gateway ${Number.isNaN(b) ? 'missing' : b}`;
      return null;
    }
    case 'json': {
      const a = valueAt(finalValue(baseline), check.path);
      const b = valueAt(finalValue(candidate), check.path);
      if (parsesJson(a) && !parsesJson(b)) return `${check.path}: provider returned valid JSON, gateway did not`;
      return null;
    }
    case 'header': {
      // The provider sent a header with this prefix (rate limits, request id): the gateway must send one too.
      const has = (r) => Object.keys(r.headers ?? {}).some((h) => h.startsWith(check.prefix));
      if (has(baseline) && !has(candidate)) return `response header ${check.prefix}*: provider sent it, gateway did not`;
      return null;
    }
    case 'present': {
      // The provider returned something here (logprobs, a reasoning item): the gateway must too.
      const has = (r) => {
        const v = valueAt(finalValue(r), check.path);
        return v !== undefined && v !== null && !(Array.isArray(v) && v.length === 0);
      };
      if (has(baseline) && !has(candidate)) return `${check.path}: provider returned it, gateway returned nothing`;
      return null;
    }
    case 'contains': {
      // The model's answer shows whether an instruction or a fact in the request reached it.
      const a = outputText(baseline);
      const b = outputText(candidate);
      if (a.includes(check.text) && !b.includes(check.text)) return `output text: provider's contains "${check.text}", gateway's does not`;
      return null;
    }
    case 'before': {
      // Key order in generated JSON follows the schema as sent; a gateway that re-sorts the schema changes it.
      const ordered = (t) => t.indexOf(check.first) !== -1 && t.indexOf(check.first) < t.indexOf(check.second);
      if (ordered(outputText(baseline)) && !ordered(outputText(candidate))) return `output text: "${check.first}" comes before "${check.second}" at the provider, not at the gateway`;
      return null;
    }
    case 'blocksSequential': {
      // Anthropic streams one content block at a time: block i stops before block i+1 starts.
      const overlap = (r) => {
        let open = null;
        for (const e of r.events ?? []) {
          const d = safeJson(e.data);
          if (d?.type === 'content_block_start') { if (open !== null) return true; open = d.index; }
          if (d?.type === 'content_block_stop') open = null;
        }
        return false;
      };
      if (!overlap(baseline) && overlap(candidate)) return 'stream: a content block started before the previous one stopped';
      return null;
    }
    case 'notContains': {
      // e.g. a stop sequence: if the provider's text stops before it, the gateway's must too.
      const a = String(valueAt(finalValue(baseline), check.path) ?? '');
      const b = String(valueAt(finalValue(candidate), check.path) ?? '');
      if (!a.includes(check.text) && b.includes(check.text)) return `${check.path}: contains "${check.text}" (${check.why}), provider's did not`;
      return null;
    }
    case 'streamToolArgs': {
      const a = streamedToolArgs(baseline.events ?? []);
      const b = streamedToolArgs(candidate.events ?? []);
      if (a.length && a.every(parsesJson)) {
        if (b.length !== a.length) return `streamed tool calls: provider ${a.length}, gateway ${b.length}`;
        if (!b.every(parsesJson)) return 'streamed tool-call arguments did not reassemble into valid JSON';
      }
      return null;
    }
    default:
      throw new Error(`Unknown check ${check.kind}`);
  }
}

function parsesJson(s) {
  if (typeof s !== 'string' || !s.trim()) return false;
  try {
    JSON.parse(s);
    return true;
  } catch {
    return false;
  }
}

// Concatenate OpenAI Chat stream deltas into one argument string per tool call.
export function streamedToolArgs(events) {
  const byIndex = new Map();
  for (const e of events) {
    const d = safeJson(e.data);
    for (const tc of d?.choices?.[0]?.delta?.tool_calls ?? []) {
      const i = tc.index ?? 0;
      byIndex.set(i, (byIndex.get(i) ?? '') + (tc.function?.arguments ?? ''));
    }
  }
  return [...byIndex.keys()].sort((x, y) => x - y).map((i) => byIndex.get(i));
}

// The text the model produced, whatever the API format, streamed or not.
export function outputText(result) {
  const b = result.body;
  const parts = [];
  if (b && typeof b === 'object') {
    for (const c of b.choices ?? []) if (typeof c.message?.content === 'string') parts.push(c.message.content);
    if (Array.isArray(b.content)) for (const x of b.content) if (typeof x.text === 'string') parts.push(x.text);
    for (const o of b.output ?? []) for (const x of o.content ?? []) if (typeof x.text === 'string') parts.push(x.text);
    for (const c of b.candidates ?? []) for (const x of c.content?.parts ?? []) if (typeof x.text === 'string' && !x.thought) parts.push(x.text);
  }
  for (const e of result.events ?? []) {
    const d = safeJson(e.data);
    if (!d || typeof d !== 'object') continue;
    const t = d.choices?.[0]?.delta?.content ?? (d.type === 'content_block_delta' ? d.delta?.text : undefined) ?? (d.type === 'response.output_text.delta' ? d.delta : undefined);
    if (typeof t === 'string') parts.push(t);
    for (const c of d.candidates ?? []) for (const x of c.content?.parts ?? []) if (typeof x.text === 'string' && !x.thought) parts.push(x.text);
  }
  return parts.join('');
}

// True when a direct call failed because of our own account, not because of the request.
export function accountProblem(result) {
  if ([401, 402, 403].includes(result.status)) return true;
  const msg = JSON.stringify(result.body?.error ?? result.body?.[0]?.error ?? '').toLowerCase();
  return /credit balance|prepayment credits|billing|insufficient_quota|exceeded your current quota|invalid api key|invalid x-api-key/.test(msg);
}
