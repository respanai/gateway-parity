// Provider features: fields with no OpenAI equivalent survive the gateway.

export const features = [
  {
    id: 'features.anthropic.cache-control',
    category: 'features',
    title: 'cache_control on a system block is honored (cache fields come back in usage)',
    format: 'anthropic.messages',
    body: ({ model }) => ({
      model,
      max_tokens: 16,
      system: [{ type: 'text', text: 'You are a test assistant. '.repeat(400), cache_control: { type: 'ephemeral' } }],
      messages: [{ role: 'user', content: 'Reply with OK.' }],
    }),
  },
  {
    id: 'features.anthropic.thinking',
    category: 'features',
    title: 'Adaptive thinking returns thinking blocks',
    format: 'anthropic.messages',
    // Current Claude models reject thinking.type "enabled" (checked 2026-11-17).
    body: ({ model }) => ({
      model,
      max_tokens: 2048,
      thinking: { type: 'adaptive' },
      output_config: { effort: 'high' },
      messages: [{ role: 'user', content: 'Is 1000003 a prime number? Check carefully, then answer yes or no.' }],
    }),
  },
  {
    id: 'features.openai.logprobs',
    category: 'features',
    title: 'logprobs and top_logprobs come back',
    format: 'openai.chat',
    compare: { checks: [{ kind: 'present', path: 'choices[0].logprobs.content' }] },
    body: ({ model }) => ({
      model,
      max_completion_tokens: 8,
      logprobs: true,
      top_logprobs: 2,
      messages: [{ role: 'user', content: 'Reply with OK.' }],
    }),
  },
  {
    id: 'features.gemini.safety-settings',
    category: 'features',
    title: 'safetySettings are accepted and safety ratings come back',
    format: 'gemini.generateContent',
    body: () => ({
      contents: [{ role: 'user', parts: [{ text: 'Reply with the word OK.' }] }],
      safetySettings: [{ category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_ONLY_HIGH' }],
    }),
  },
];
