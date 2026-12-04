// Streaming: every event the provider sends arrives, in order.

export const streaming = [
  {
    id: 'streaming.anthropic.events',
    category: 'streaming',
    title: 'All Messages stream event types arrive in order',
    format: 'anthropic.messages',
    stream: true,
    body: ({ model }) => ({ model, max_tokens: 64, stream: true, messages: [{ role: 'user', content: 'Count from 1 to 5.' }] }),
  },
  {
    id: 'streaming.openai.include-usage',
    category: 'streaming',
    title: 'stream_options.include_usage returns a final usage chunk',
    format: 'openai.chat',
    stream: true,
    body: ({ model }) => ({
      model,
      max_completion_tokens: 32,
      stream: true,
      stream_options: { include_usage: true },
      messages: [{ role: 'user', content: 'Count from 1 to 5.' }],
    }),
  },
];
