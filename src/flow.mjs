// Run a case (one request or a multi-turn flow) on one path, and score a
// gateway's run against the direct runs.

import { FORMATS } from './providers.mjs';
import { buildRequest, stepsOf } from './route.mjs';
import { compare, baselineNoise } from './compare.mjs';

const isOk = (s) => s >= 200 && s < 300;

// Returns { requests, responses }, one entry per step that was attempted.
// A flow stops at the first step that errors or can't be built, since the next
// turn depends on it.
export async function runPath(testCase, target, send, env = process.env) {
  const requests = [];
  const responses = [];
  for (const step of stepsOf(testCase)) {
    let req;
    try {
      req = buildRequest(step, target, env, { prev: responses });
    } catch (err) {
      responses.push({ buildError: String(err.message ?? err) });
      break;
    }
    requests.push(req);
    if (req.unsupported || req.skipped) {
      responses.push(req);
      break;
    }
    const res = await send(req);
    responses.push(res);
    // Cases that eat into a per-minute token limit space their calls out.
    if (step.pauseMs) await new Promise((r) => setTimeout(r, step.pauseMs));
    if (!isOk(res.status)) break;
  }
  return { requests, responses };
}

const RANK = { pass: 0, minor: 0.5, changed: 1, fail: 2, skipped: 3, invalid: 4 };

// baselineRuns: two or more direct runs (run 0 is the reference, run 1 gives noise).
export function compareRun(baselineRuns, candidate, testCase) {
  const steps = stepsOf(testCase);
  const multi = steps.length > 1;
  const base = baselineRuns[0].responses;
  const second = baselineRuns[1]?.responses ?? [];
  let worst = 'pass';
  const diffs = [];
  const minor = [];
  const info = [];

  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];
    const eventType = FORMATS[step.format].eventType;
    const b = base[i];
    const label = multi ? `turn ${i + 1}: ` : '';
    let result;
    if (!b) result = { verdict: 'invalid', diffs: ['baseline flow stopped early'], info: [] };
    else if (b.buildError) result = { verdict: 'invalid', diffs: [`baseline next turn: ${b.buildError}`], info: [] };
    else {
      const c = candidate.responses[i];
      if (!c) result = { verdict: 'changed', diffs: ['gateway flow stopped before this turn'], info: [] };
      else if (c.buildError) result = { verdict: 'changed', diffs: [`could not build this turn from the gateway's reply: ${c.buildError}`], info: [] };
      else {
        const noise = second[i] ? baselineNoise(b, second[i], eventType) : [];
        result = compare(b, c, step, { noise, eventType });
      }
    }
    if (RANK[result.verdict] > RANK[worst]) worst = result.verdict;
    diffs.push(...result.diffs.map((d) => label + d));
    info.push(...result.info.map((d) => label + d));
    minor.push(...(result.minor ?? []).map((d) => label + d));
    // Once a turn is unusable, later turns say nothing new.
    if (['fail', 'skipped', 'invalid'].includes(result.verdict)) break;
  }
  return { verdict: worst, diffs, info, minor };
}
