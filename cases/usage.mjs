// Usage: token counts match the provider's. Input-side counts are deterministic
// for the same request, so they must match exactly.

export const usage = [
  {
    id: 'usage.openai.prompt-tokens',
    category: 'usage',
    title: 'prompt_tokens matches the direct call exactly',
    format: 'openai.chat',
    compare: { exact: ['usage.prompt_tokens'] },
    body: ({ model }) => ({ model, max_completion_tokens: 8, messages: [{ role: 'user', content: 'Reply with OK.' }] }),
  },
  {
    id: 'usage.anthropic.input-tokens',
    category: 'usage',
    title: 'input_tokens matches the direct call exactly',
    format: 'anthropic.messages',
    compare: { exact: ['usage.input_tokens'] },
    body: ({ model }) => ({ model, max_tokens: 8, messages: [{ role: 'user', content: 'Reply with OK.' }] }),
  },
];
