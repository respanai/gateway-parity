// More error pass-through: requests the provider rejects. The gateway should
// return the provider's status and error body. Each case accepts whatever the
// provider answers (anyStatus), so a provider that turns out to accept one is
// still a valid comparison.

const any = { anyStatus: true };
const pad = (bytes) => 'lorem ipsum dolor sit amet '.repeat(Math.ceil(bytes / 27)).slice(0, bytes);
const MB = 1024 * 1024;
const hi = [{ role: 'user', content: 'Reply with OK.' }];

export const errors2 = [
  // --- OpenAI Chat ---
  {
    id: 'errors.openai.rate-limit-429',
    category: 'errors',
    // 12 MB of text is about 3.1M tokens, over this account's 2M tokens-per-minute limit,
    // so OpenAI answers 429 without running anything (seen 2026-11-25).
    title: 'A request over the tokens-per-minute limit gets the provider\'s 429 and its rate-limit headers',
    // Recorded, not scored: the limit belongs to our OpenAI account. Hosted gateways call
    // OpenAI on their own accounts, so only LiteLLM and Bifrost (our key) are comparable.
    scored: false,
    format: 'openai.chat',
    expect: any,
    timeoutMs: 300_000,
    compare: { checks: [{ kind: 'header', prefix: 'x-ratelimit-' }] },
    body: ({ model }) => ({ model, max_completion_tokens: 16, messages: [{ role: 'user', content: pad(12 * MB) }] }),
  },
  {
    id: 'errors.openai.context-overflow',
    category: 'errors',
    // About 290K tokens against a 272K limit. Rejected prompts still count toward the
    // tokens-per-minute limit, so calls are spaced 30 seconds apart.
    title: 'A prompt past the context window gets the provider\'s error',
    format: 'openai.chat',
    expect: { status: 400 },
    timeoutMs: 300_000,
    pauseMs: 30_000,
    body: ({ model }) => ({ model, max_completion_tokens: 16, messages: [{ role: 'user', content: pad(1.65 * MB) }] }),
  },
  {
    id: 'errors.openai.invalid-image',
    category: 'errors',
    title: 'An image that is not a real image gets the provider\'s error',
    format: 'openai.chat',
    expect: any,
    body: ({ model }) => ({
      model,
      max_completion_tokens: 16,
      messages: [{ role: 'user', content: [{ type: 'text', text: 'Describe this.' }, { type: 'image_url', image_url: { url: 'data:image/png;base64,bm90IGFuIGltYWdl' } }] }],
    }),
  },
  {
    id: 'errors.openai.empty-messages',
    category: 'errors',
    title: 'An empty messages array gets the provider\'s error',
    format: 'openai.chat',
    expect: any,
    body: ({ model }) => ({ model, messages: [] }),
  },
  {
    id: 'errors.openai.bad-role',
    category: 'errors',
    title: 'A message role that doesn\'t exist gets the provider\'s error',
    format: 'openai.chat',
    expect: any,
    body: ({ model }) => ({ model, max_completion_tokens: 16, messages: [{ role: 'wizard', content: 'Reply with OK.' }] }),
  },
  {
    id: 'errors.openai.temperature-3',
    category: 'errors',
    title: 'temperature 3 (above the maximum) gets the provider\'s error',
    format: 'openai.chat',
    expect: any,
    body: ({ model }) => ({ model, max_completion_tokens: 16, temperature: 3, messages: hi }),
  },
  {
    id: 'errors.openai.bad-tool-schema',
    category: 'errors',
    title: 'A tool schema with an invalid type gets the provider\'s error',
    format: 'openai.chat',
    expect: any,
    body: ({ model }) => ({
      model,
      max_completion_tokens: 64,
      tools: [{ type: 'function', function: { name: 'f', description: 'x', parameters: { type: 'object', properties: { x: { type: 'banana' } } } } }],
      messages: hi,
    }),
  },
  {
    id: 'errors.openai.model-not-found',
    category: 'errors',
    title: 'A model that doesn\'t exist gets a not-found error, not another model\'s answer',
    format: 'openai.chat',
    model: 'gpt-does-not-exist-9',
    expect: any,
    body: ({ model }) => ({ model, messages: hi }),
  },
  {
    id: 'errors.openai.malformed-json',
    category: 'errors',
    title: 'A body that isn\'t valid JSON gets a 400',
    format: 'openai.chat',
    expect: any,
    rawBody: '{"model": "gpt-5.4-mini", "messages": [{"role": "user", "content": "hi"}',
  },
  {
    id: 'errors.openai.responses-bad-input',
    category: 'errors',
    title: 'Responses API with a number as input gets the provider\'s error',
    format: 'openai.responses',
    expect: any,
    body: ({ model }) => ({ model, input: 123 }),
  },

  // --- Anthropic Messages ---
  {
    id: 'errors.anthropic.context-overflow',
    category: 'errors',
    title: 'A prompt far past the context window gets the provider\'s error',
    format: 'anthropic.messages',
    expect: any,
    timeoutMs: 300_000,
    body: ({ model }) => ({ model, max_tokens: 16, messages: [{ role: 'user', content: pad(12 * MB) }] }),
  },
  {
    id: 'errors.anthropic.invalid-image',
    category: 'errors',
    title: 'An image that is not a real image gets the provider\'s error',
    format: 'anthropic.messages',
    expect: any,
    body: ({ model }) => ({
      model,
      max_tokens: 16,
      messages: [{ role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'bm90IGFuIGltYWdl' } }, { type: 'text', text: 'Describe this.' }] }],
    }),
  },
  {
    id: 'errors.anthropic.empty-messages',
    category: 'errors',
    title: 'An empty messages array gets the provider\'s error',
    format: 'anthropic.messages',
    expect: any,
    body: ({ model }) => ({ model, max_tokens: 16, messages: [] }),
  },
  {
    id: 'errors.anthropic.temperature-1_5',
    category: 'errors',
    title: 'temperature 1.5 (above Claude\'s maximum) gets the provider\'s error',
    format: 'anthropic.messages',
    expect: any,
    body: ({ model }) => ({ model, max_tokens: 16, temperature: 1.5, messages: hi }),
  },
  {
    id: 'errors.anthropic.max-tokens-too-big',
    category: 'errors',
    title: 'max_tokens far above the model\'s limit gets the provider\'s error',
    format: 'anthropic.messages',
    expect: any,
    body: ({ model }) => ({ model, max_tokens: 100_000_000, messages: hi }),
  },
  {
    id: 'errors.anthropic.orphan-tool-result',
    category: 'errors',
    title: 'A tool_result with no matching tool_use gets the provider\'s error',
    format: 'anthropic.messages',
    expect: any,
    body: ({ model }) => ({
      model,
      max_tokens: 16,
      messages: [{ role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_does_not_exist', content: 'Rain' }] }],
    }),
  },
  {
    id: 'errors.anthropic.model-not-found',
    category: 'errors',
    title: 'A model that doesn\'t exist gets a not-found error, not another model\'s answer',
    format: 'anthropic.messages',
    model: 'claude-does-not-exist-9',
    expect: any,
    body: ({ model }) => ({ model, max_tokens: 16, messages: hi }),
  },

  // --- Gemini ---
  {
    id: 'errors.gemini.bad-role',
    category: 'errors',
    title: 'A content role that doesn\'t exist gets the provider\'s error',
    format: 'gemini.generateContent',
    expect: any,
    body: () => ({ contents: [{ role: 'wizard', parts: [{ text: 'Reply with OK.' }] }] }),
  },
  {
    id: 'errors.gemini.model-not-found',
    category: 'errors',
    title: 'A model that doesn\'t exist gets a not-found error, not another model\'s answer',
    format: 'gemini.generateContent',
    model: 'gemini-does-not-exist-9',
    expect: any,
    body: () => ({ contents: [{ role: 'user', parts: [{ text: 'Reply with OK.' }] }] }),
  },
  {
    id: 'errors.gemini.invalid-image',
    category: 'errors',
    title: 'An image that is not a real image gets the provider\'s error',
    format: 'gemini.generateContent',
    expect: any,
    body: () => ({ contents: [{ role: 'user', parts: [{ inlineData: { mimeType: 'image/png', data: 'bm90IGFuIGltYWdl' } }, { text: 'Describe this.' }] }] }),
  },
];
