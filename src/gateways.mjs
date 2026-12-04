// How each gateway is reached for each provider format.
//
// A route says where a request in that format goes and how the model is named.
// A format with no route counts as "unsupported" (scored fail) for that gateway.
// Every route starts verified: false. Set it true only after checking the
// gateway's current docs, and note the doc URL and date in `source`.

const keep = (_provider, model) => model;
const prefixed = (provider, model) => `${provider}/${model}`;
// Hosted catalogs name Gemini models under "google/".
const vendorPrefixed = (provider, model) => `${provider === 'gemini' ? 'google' : provider}/${model}`;

// Exact model names per gateway where no simple rule fits. Key: "<provider>/<model>".
// Model names are not scored: a mismatch here is our setup, not the gateway's fault.

export const GATEWAYS = {
  direct: {
    name: 'Direct to provider (baseline)',
    baseline: true,
  },

  respan: {
    name: 'Respan (api.respan.ai, older)',
    envKey: 'RESPAN_API_KEY',
    // Paths from Respan's own docs (ai-gateway quickstart, routing-and-passthrough).
    routes: {
      'openai.chat': { baseUrl: 'https://api.respan.ai/api', stripV1: true, model: keep, auth: 'bearer', verified: false },
      'openai.responses': { baseUrl: 'https://api.respan.ai/api', stripV1: true, model: keep, auth: 'bearer', verified: false },
      'anthropic.messages': { baseUrl: 'https://api.respan.ai/api/anthropic', model: keep, auth: 'x-api-key', verified: false },
      'gemini.generateContent': { baseUrl: 'https://api.respan.ai/api/google/gemini', model: keep, auth: 'x-goog-api-key', verified: false },
      'openai.realtime': { baseUrl: 'https://api.respan.ai/api', stripV1: true, model: keep, auth: 'bearer', verified: true },
      'gemini.live': { baseUrl: 'https://api.respan.ai/api/google/gemini', model: keep, auth: 'x-goog-api-key', query: (m) => `model=${m}`, verified: true },
    },
  },

  respan2: {
    name: 'Respan (gateway.respan.ai)',
    envKey: 'RESPAN_API_KEY',
    // The gateway that Respan's docs say replaces api.respan.ai. HTTP formats answered
    // a probe on 2026-11-23 (results/probe-respan-new.log); realtime paths are from its docs.
    routes: {
      'openai.chat': { baseUrl: 'https://gateway.respan.ai', model: keep, auth: 'bearer', verified: true },
      'openai.responses': { baseUrl: 'https://gateway.respan.ai', model: keep, auth: 'bearer', verified: true },
      'anthropic.messages': { baseUrl: 'https://gateway.respan.ai', model: keep, auth: 'x-api-key', verified: true },
      'gemini.generateContent': { baseUrl: 'https://gateway.respan.ai', model: keep, auth: 'x-goog-api-key', verified: true },
      'openai.realtime': { baseUrl: 'https://gateway.respan.ai', model: keep, auth: 'bearer', verified: true },
      'gemini.live': { baseUrl: 'https://gateway.respan.ai', model: keep, auth: 'x-goog-api-key', query: (m) => `model=${m}`, verified: true },
    },
  },

  openrouter: {
    name: 'OpenRouter',
    envKey: 'OPENROUTER_API_KEY',
    // From openrouter.ai/api/v1/models, checked 2026-11-16.
    models: { 'anthropic/claude-haiku-5-5': 'anthropic/claude-haiku-5.5' },
    routes: {
      // Chat, Responses and Messages answered a probe on 2026-11-23 (results/probe-hosted.log).
      'openai.chat': { baseUrl: 'https://openrouter.ai/api', model: vendorPrefixed, auth: 'bearer', verified: true },
      'openai.responses': { baseUrl: 'https://openrouter.ai/api', model: vendorPrefixed, auth: 'bearer', verified: true },
      'anthropic.messages': { baseUrl: 'https://openrouter.ai/api', model: vendorPrefixed, auth: 'x-api-key', verified: true },
      // No OpenAI Realtime endpoint: the WebSocket handshake got 404 on 2026-11-23 (results/r2-*.log).
      // No Gemini Live endpoint: the WebSocket handshake got 404 on 2026-11-23 (results/r2-*.log).
      // No Gemini-format endpoint: 404 on probe, and none in the API reference
      // (openrouter.ai/docs/api-reference/overview and llms.txt index, read 2026-11-23).
    },
  },

  vercel: {
    name: 'Vercel AI Gateway',
    envKey: 'AI_GATEWAY_API_KEY',
    routes: {
      // Chat, Responses and Messages answered a probe on 2026-11-23 (results/probe-hosted.log).
      'openai.chat': { baseUrl: 'https://ai-gateway.vercel.sh', model: vendorPrefixed, auth: 'bearer', verified: true },
      'openai.responses': { baseUrl: 'https://ai-gateway.vercel.sh', model: vendorPrefixed, auth: 'bearer', verified: true },
      'anthropic.messages': { baseUrl: 'https://ai-gateway.vercel.sh', model: vendorPrefixed, auth: 'x-api-key', verified: true },
      'openai.realtime': { baseUrl: 'https://ai-gateway.vercel.sh', model: vendorPrefixed, auth: 'bearer', verified: true },
      // No Gemini Live endpoint: the WebSocket handshake got 404 on 2026-11-23 (results/r2-*.log).
      // No Gemini-format endpoint: 404 on probe, and none listed on
      // vercel.com/docs/ai-gateway/sdks-and-apis (read 2026-11-23).
    },
  },

  litellm: {
    name: 'LiteLLM (self-hosted)',
    envKey: 'LITELLM_API_KEY',
    // Local proxy (local/litellm/config.yaml), wildcard routing per provider.
    // Every route below answered a probe on 2026-11-23.
    routes: {
      'openai.chat': { baseUrlEnv: 'LITELLM_BASE_URL', model: prefixed, auth: 'bearer', verified: true },
      'openai.responses': { baseUrlEnv: 'LITELLM_BASE_URL', model: prefixed, auth: 'bearer', verified: true },
      'anthropic.messages': { baseUrlEnv: 'LITELLM_BASE_URL', model: prefixed, auth: 'x-api-key', verified: true },
      // LiteLLM's own Gemini-format endpoint. Its /gemini passthrough also exists and is not scored.
      'gemini.generateContent': { baseUrlEnv: 'LITELLM_BASE_URL', model: prefixed, auth: 'x-goog-api-key', verified: true },
      'openai.realtime': { baseUrlEnv: 'LITELLM_BASE_URL', model: prefixed, auth: 'bearer', verified: true },
      // No Gemini Live endpoint: the WebSocket handshake got 404 on 2026-11-23 (results/r2-*.log).
    },
  },

  bifrost: {
    name: 'Bifrost (self-hosted)',
    // Local container (local/bifrost/config.json) with inference auth turned off.
    // Every route below answered a probe on 2026-11-23.
    routes: {
      'openai.chat': { baseUrlEnv: 'BIFROST_BASE_URL', model: prefixed, auth: 'none', verified: true },
      'openai.responses': { baseUrlEnv: 'BIFROST_BASE_URL', model: prefixed, auth: 'none', verified: true },
      'anthropic.messages': { baseUrlEnv: 'BIFROST_BASE_URL', suffix: '/anthropic', model: keep, auth: 'none-anthropic', verified: true },
      'gemini.generateContent': { baseUrlEnv: 'BIFROST_BASE_URL', suffix: '/genai', model: keep, auth: 'none', verified: true },
      'openai.realtime': { baseUrlEnv: 'BIFROST_BASE_URL', model: prefixed, auth: 'none', verified: true },
      'gemini.live': { baseUrlEnv: 'BIFROST_BASE_URL', suffix: '/genai', model: keep, auth: 'none', query: (m) => `model=${m}`, verified: true },
    },
  },
};

export function listGateways(ids) {
  const all = Object.keys(GATEWAYS);
  if (!ids) return all;
  const unknown = ids.filter((id) => !GATEWAYS[id]);
  if (unknown.length) throw new Error(`Unknown gateway(s): ${unknown.join(', ')}. Known: ${all.join(', ')}`);
  return ids;
}
