import { FORMATS, PROVIDERS, MODELS } from './providers.mjs';
import { GATEWAYS } from './gateways.mjs';

// A case is one request, or a multi-turn flow with `steps`. Each step can read the
// earlier responses on the same path (`prev`), so turn 2 through a gateway is
// built from that gateway's own turn 1, not the provider's.
export function stepsOf(testCase) {
  if (!testCase.steps) return [testCase];
  const last = testCase.steps.length - 1;
  return testCase.steps.map((step, i) => ({
    ...testCase,
    // Case-level value checks describe the outcome, so they apply to the last turn only
    // (a cache read on turn 1 depends on whose cache is warm, not on the gateway).
    compare: i === last ? testCase.compare : { ignore: testCase.compare?.ignore },
    ...step,
    id: `${testCase.id}#${i + 1}`,
    stream: Boolean(step.stream),
    steps: undefined,
  }));
}

// Build the concrete HTTP request for one case (or step) against one target.
// Returns { url, headers, body, stream, transport } or { unsupported: reason }.
// ctx.prev holds the earlier responses in a flow.
export function buildRequest(testCase, targetId, env = process.env, ctx = {}) {
  const format = FORMATS[testCase.format];
  if (!format) throw new Error(`Case ${testCase.id}: unknown format ${testCase.format}`);
  const providerId = format.provider;
  const provider = PROVIDERS[providerId];
  const baseModel = testCase.model ?? MODELS[providerId];
  const stream = Boolean(testCase.stream);
  const transport = format.transport ?? 'http';

  let baseUrl;
  let model = baseModel;
  let headers;
  let stripV1 = false;
  let pathFormat = format;
  let routeQuery = null;

  if (targetId === 'direct') {
    baseUrl = provider.baseUrl;
    const key = keyFor(provider.envKey, env);
    headers = format.headers ? format.headers(key) : provider.headers(key);
  } else {
    const gateway = GATEWAYS[targetId];
    if (!gateway) throw new Error(`Unknown target ${targetId}`);
    // Cross-format cases reach the gateway through its OpenAI Chat route.
    const routeFormat = format.gatewayFormat ?? testCase.format;
    const route = gateway.routes?.[routeFormat];
    if (!route) return { unsupported: `${gateway.name} has no route for ${routeFormat}` };
    baseUrl = route.baseUrl ?? env[route.baseUrlEnv];
    // Our setup is missing, not the gateway's fault: skip rather than fail.
    if (!baseUrl) return { skipped: `set ${route.baseUrlEnv} to test ${gateway.name}` };
    baseUrl += route.suffix ?? '';
    stripV1 = Boolean(route.stripV1);
    routeQuery = route.query ?? null;
    // A gateway's own name for the model, if it differs from a simple rule.
    model = gateway.models?.[`${providerId}/${baseModel}`] ?? route.model(providerId, baseModel);
    headers = gatewayHeaders(route.auth, gateway, provider, env);
    // Side endpoints (token counting) keep their own path on the gateway's route.
    pathFormat = format.ownPath ? format : FORMATS[routeFormat];
  }

  let path = pathFormat.path(model, stream);
  // Some gateways need the model in the URL where the provider takes it in a message.
  if (routeQuery) path += (path.includes('?') ? '&' : '?') + routeQuery(model);
  if (stripV1) path = path.replace(/^\/v1(?=\/)/, '');
  const body = testCase.body ? testCase.body({ model, stream, prev: ctx.prev ?? [] }) : undefined;

  return {
    url: baseUrl.replace(/\/$/, '') + path,
    method: testCase.method ?? 'POST',
    headers: { 'content-type': 'application/json', ...headers, ...(testCase.headers ?? {}) },
    body,
    rawBody: typeof testCase.rawBody === 'function' ? testCase.rawBody({ model }) : testCase.rawBody,
    ws: testCase.ws ? { ...testCase.ws({ model }), label: format.eventType } : undefined,
    stream,
    transport,
    timeoutMs: testCase.timeoutMs ?? 120_000,
  };
}

function gatewayHeaders(auth, gateway, provider, env) {
  const key = gateway.envKey ? keyFor(gateway.envKey, env) : '';
  switch (auth) {
    case 'bearer':
      return { authorization: `Bearer ${key}` };
    case 'x-api-key':
      return { 'x-api-key': key, 'anthropic-version': '2023-06-01' };
    case 'x-goog-api-key':
      return { 'x-goog-api-key': key };
    case 'none':
      return {};
    case 'none-anthropic':
      return { 'anthropic-version': '2023-06-01' };
    default:
      throw new Error(`Unknown auth mode ${auth}`);
  }
}

function keyFor(name, env) {
  return env[name] ?? `<${name}>`;
}

// Hide secrets when printing a request.
export function redact(req) {
  if (req.unsupported || req.skipped) return req;
  const headers = {};
  for (const [k, v] of Object.entries(req.headers)) {
    headers[k] = /key|authorization/i.test(k) && !/<[A-Z_]+>/.test(String(v)) ? `[${String(v).length} chars]` : v;
  }
  const bodySize = req.body ? Buffer.byteLength(JSON.stringify(req.body)) : 0;
  return { ...req, headers, body: bodySize > 4096 ? `[${bodySize} bytes]` : req.body };
}
