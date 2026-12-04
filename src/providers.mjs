// Direct provider endpoints, one entry per API format.
// A "format" is a provider's own API shape. Cases are written in a format; the
// baseline sends them here, and each gateway must accept the same format.

export const MODELS = {
  // Cheapest current model per provider. Override with env vars.
  openai: process.env.OPENAI_MODEL ?? '<OPENAI_MODEL>',
  anthropic: process.env.ANTHROPIC_MODEL ?? 'claude-haiku-5-5',
  gemini: process.env.GEMINI_MODEL ?? '<GEMINI_MODEL>',
};

export const FORMATS = {
  'openai.chat': {
    provider: 'openai',
    path: () => '/v1/chat/completions',
    eventType: (e) => openaiChatEventType(e),
  },
  'openai.responses': {
    provider: 'openai',
    path: () => '/v1/responses',
    eventType: (e) => e.event ?? safeJson(e.data)?.type ?? 'message',
  },
  'openai.realtime': {
    provider: 'openai',
    transport: 'websocket',
    path: (model) => `/v1/realtime?model=${encodeURIComponent(model)}`,
    eventType: (e) => safeJson(e.data)?.type ?? 'unparsed',
  },
  'anthropic.messages': {
    provider: 'anthropic',
    path: () => '/v1/messages',
    eventType: (e) => e.event ?? safeJson(e.data)?.type ?? 'message',
  },
  'gemini.generateContent': {
    provider: 'gemini',
    path: (model, stream) =>
      stream
        ? `/v1beta/models/${model}:streamGenerateContent?alt=sse`
        : `/v1beta/models/${model}:generateContent`,
    eventType: (e) => geminiEventType(e),
  },
  'gemini.live': {
    provider: 'gemini',
    transport: 'websocket',
    path: () => '/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent',
    eventType: (e) => geminiLiveEventType(e),
  },

  // Side endpoints: same gateway route as the main format, their own path.
  'anthropic.count_tokens': {
    provider: 'anthropic',
    gatewayFormat: 'anthropic.messages',
    ownPath: true,
    path: () => '/v1/messages/count_tokens',
  },
  'gemini.countTokens': {
    provider: 'gemini',
    gatewayFormat: 'gemini.generateContent',
    ownPath: true,
    path: (model) => `/v1beta/models/${model}:countTokens`,
  },

  // Cross-format: a non-OpenAI model called in the OpenAI Chat shape, the way most
  // people use gateways. The baseline is the provider's own OpenAI-compatible
  // endpoint (itself a translation, noted in the methodology). Gateways are
  // reached through their 'openai.chat' route.
  'anthropic.openai-compat': {
    provider: 'anthropic',
    gatewayFormat: 'openai.chat',
    path: () => '/v1/chat/completions',
    headers: (key) => ({ authorization: `Bearer ${key}` }),
    eventType: (e) => openaiChatEventType(e),
  },
  'gemini.openai-compat': {
    provider: 'gemini',
    gatewayFormat: 'openai.chat',
    path: () => '/v1beta/openai/chat/completions',
    headers: (key) => ({ authorization: `Bearer ${key}` }),
    eventType: (e) => openaiChatEventType(e),
  },
};

export const PROVIDERS = {
  openai: {
    baseUrl: 'https://api.openai.com',
    envKey: 'OPENAI_API_KEY',
    headers: (key) => ({ authorization: `Bearer ${key}` }),
  },
  anthropic: {
    baseUrl: 'https://api.anthropic.com',
    envKey: 'ANTHROPIC_API_KEY',
    headers: (key) => ({ 'x-api-key': key, 'anthropic-version': '2023-06-01' }),
  },
  gemini: {
    baseUrl: 'https://generativelanguage.googleapis.com',
    envKey: 'GEMINI_API_KEY',
    headers: (key) => ({ 'x-goog-api-key': key }),
  },
};

// Chat Completions chunks carry no event name, so label them by what they hold.
function openaiChatEventType(e) {
  if (e.data === '[DONE]') return 'done';
  const d = safeJson(e.data);
  if (!d) return 'unparsed';
  if (d.error) return 'error';
  const choice = d.choices?.[0];
  if (!choice && d.usage) return 'usage';
  if (choice?.finish_reason) return 'finish';
  if (choice?.delta?.tool_calls) return 'tool_call_delta';
  // Role and content chunks share one label: providers and gateways split them
  // differently (role alone first, or role repeated on every chunk).
  return 'delta';
}

// Gemini Live messages have no type field: label them by what they carry.
function geminiLiveEventType(e) {
  const d = safeJson(e.data);
  if (!d) return 'unparsed';
  if (d.error) return 'error';
  if (d.setupComplete) return 'setupComplete';
  const sc = d.serverContent;
  if (sc) {
    if (sc.turnComplete) return 'turnComplete';
    if (sc.generationComplete) return 'generationComplete';
    if (sc.modelTurn) return 'modelTurn';
    return `serverContent.${Object.keys(sc)[0] ?? 'empty'}`;
  }
  return Object.keys(d)[0] ?? 'empty';
}

function geminiEventType(e) {
  const d = safeJson(e.data);
  if (!d) return 'unparsed';
  if (d.error) return 'error';
  if (d.candidates?.[0]?.finishReason) return 'finish';
  return 'chunk';
}

export function safeJson(s) {
  if (typeof s !== 'string') return s ?? null;
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}
