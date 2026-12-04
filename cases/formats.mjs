// Formats: each provider's native API works end to end through the gateway.

export const formats = [
  {
    id: 'formats.openai.responses',
    category: 'formats',
    title: 'OpenAI Responses API, basic request',
    format: 'openai.responses',
    body: ({ model }) => ({ model, max_output_tokens: 32, input: 'Reply with the word OK.' }),
  },
  {
    id: 'formats.anthropic.messages',
    category: 'formats',
    title: 'Anthropic Messages API, basic request',
    format: 'anthropic.messages',
    body: ({ model }) => ({ model, max_tokens: 32, messages: [{ role: 'user', content: 'Reply with the word OK.' }] }),
  },
  {
    id: 'formats.gemini.generate-content',
    category: 'formats',
    title: 'Gemini generateContent, basic request',
    format: 'gemini.generateContent',
    body: () => ({ contents: [{ role: 'user', parts: [{ text: 'Reply with the word OK.' }] }] }),
  },
  {
    id: 'formats.openai.realtime',
    category: 'formats',
    title: 'OpenAI Realtime session over WebSocket returns a text response',
    format: 'openai.realtime',
    model: 'gpt-realtime-mini',
    source: 'https://platform.openai.com/docs/guides/realtime',
    timeoutMs: 45_000,
    ws: () => ({
      script: [
        { send: { type: 'session.update', session: { type: 'realtime', output_modalities: ['text'] } } },
        { send: { type: 'conversation.item.create', item: { type: 'message', role: 'user', content: [{ type: 'input_text', text: 'Reply with the word OK.' }] } } },
        { send: { type: 'response.create' } },
      ],
      doneOn: ['response.done', 'error'],
    }),
  },
  {
    id: 'formats.gemini.live',
    category: 'formats',
    title: 'Gemini Live session over WebSocket completes a turn',
    format: 'gemini.live',
    model: 'gemini-3.8-live',
    source: 'https://ai.google.dev/gemini-api/docs/live',
    timeoutMs: 45_000,
    ws: ({ model }) => ({
      script: [
        { send: { setup: { model: `models/${model}`, generationConfig: { responseModalities: ['AUDIO'] } } } },
        { wait: 'setupComplete' },
        { send: { clientContent: { turns: [{ role: 'user', parts: [{ text: 'Say the word OK.' }] }], turnComplete: true } } },
      ],
      doneOn: ['turnComplete', 'error'],
    }),
  },
];
