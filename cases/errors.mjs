// Errors: the provider's error reaches you unchanged (status and body shape).

export const errors = [
  {
    id: 'errors.openai.bad-param',
    category: 'errors',
    title: 'An invalid parameter returns the provider\'s 400 and error body',
    format: 'openai.chat',
    expect: { status: 400 },
    body: ({ model }) => ({ model, max_completion_tokens: -1, messages: [{ role: 'user', content: 'hi' }] }),
  },
  {
    id: 'errors.anthropic.bad-param',
    category: 'errors',
    title: 'A missing max_tokens returns the provider\'s 400 and error body',
    format: 'anthropic.messages',
    expect: { status: 400 },
    body: ({ model }) => ({ model, messages: [{ role: 'user', content: 'hi' }] }),
  },
  // TODO: 429 with retry-after and 529 overloaded need a way to trigger them on demand.
];
