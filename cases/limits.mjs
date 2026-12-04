// Limits: anything the provider accepts, the gateway accepts.
// Large-body cases pad a prompt to a target size. A body larger than the context
// window is still a useful case: the provider answers with its own error
// (usually 400), and a gateway that answers 413 instead is scored fail.

const MB = 1024 * 1024;
const pad = (bytes) => 'lorem ipsum '.repeat(Math.ceil(bytes / 12)).slice(0, bytes);

export const limits = [
  {
    id: 'limits.openai.body-1mb',
    category: 'limits',
    title: 'A 1 MB Chat Completions request goes through and the model reads all of it',
    format: 'openai.chat',
    // The token count shows whether the prompt arrived: three gateways returned 200
    // here having passed on 8 tokens of a 175K-token prompt (found 2026-11-25).
    compare: { exact: ['usage.prompt_tokens'] },
    body: ({ model }) => ({
      model,
      max_completion_tokens: 16,
      messages: [{ role: 'user', content: `${pad(1 * MB)}\n\nReply with OK.` }],
    }),
  },
  {
    id: 'limits.openai.body-20mb',
    category: 'limits',
    title: 'A 20 MB request gets the same answer as direct (accepted, or the provider\'s own error)',
    expect: { anyStatus: true },
    format: 'openai.chat',
    costly: true,
    body: ({ model }) => ({
      model,
      max_completion_tokens: 16,
      messages: [{ role: 'user', content: pad(20 * MB) }],
    }),
  },
  {
    id: 'limits.anthropic.tools-128',
    category: 'limits',
    title: '128 tool definitions in one Messages request',
    format: 'anthropic.messages',
    body: ({ model }) => ({
      model,
      max_tokens: 16,
      tools: Array.from({ length: 128 }, (_, i) => ({
        name: `tool_${i}`,
        description: `Test tool number ${i}`,
        input_schema: { type: 'object', properties: { x: { type: 'string' } } },
      })),
      messages: [{ role: 'user', content: 'Reply with OK. Do not call any tool.' }],
    }),
  },
  // Long text at several sizes, to find where a prompt stops arriving whole.
  ...[100, 300, 600].map((kb) => ({
    id: `limits.openai.text-${kb}kb`,
    category: 'limits',
    title: `A ${kb} KB text prompt reaches the model whole (same prompt token count)`,
    format: 'openai.chat',
    compare: { exact: ['usage.prompt_tokens'] },
    body: ({ model }) => ({ model, max_completion_tokens: 16, messages: [{ role: 'user', content: `${pad(kb * 1024)}\n\nReply with OK.` }] }),
  })),
  {
    id: 'limits.openai.responses-text-1mb',
    category: 'limits',
    title: 'A 1 MB text input on the Responses API gets the provider\'s result (OpenAI itself counts 8 tokens)',
    format: 'openai.responses',
    compare: { exact: ['usage.input_tokens'] },
    body: ({ model }) => ({ model, max_output_tokens: 64, input: `${pad(1 * MB)}\n\nReply with OK.` }),
  },
  {
    id: 'limits.anthropic.text-1mb',
    category: 'limits',
    title: 'A 1 MB text prompt reaches Claude whole',
    format: 'anthropic.messages',
    compare: { exact: ['usage.input_tokens'] },
    body: ({ model }) => ({ model, max_tokens: 16, messages: [{ role: 'user', content: `${pad(1 * MB)}\n\nReply with OK.` }] }),
  },
  {
    id: 'limits.anthropic-compat.text-1mb',
    category: 'limits',
    title: 'A 1 MB text prompt reaches Claude whole through the OpenAI Chat shape',
    format: 'anthropic.openai-compat',
    compare: { exact: ['usage.prompt_tokens'] },
    body: ({ model }) => ({ model, max_tokens: 16, messages: [{ role: 'user', content: `${pad(1 * MB)}\n\nReply with OK.` }] }),
  },
];
