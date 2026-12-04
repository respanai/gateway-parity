// Shared pieces for edge cases: tools, a tiny image, and helpers that build the
// next turn from the previous reply in each API format. A helper throws when the
// reply lacks what the next turn needs; the flow records that as "changed".

export const weatherTool = {
  name: 'get_weather',
  description: 'Get the current weather for a city',
  schema: { type: 'object', properties: { city: { type: 'string' } }, required: ['city'] },
};

// 1x1 transparent PNG.
export const TINY_PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

// The three ways a request can be shaped as OpenAI Chat, and the token-limit field each takes.
export const CHAT_FORMATS = [
  { format: 'openai.chat', tag: 'openai', maxKey: 'max_completion_tokens' },
  { format: 'anthropic.openai-compat', tag: 'anthropic-compat', maxKey: 'max_tokens' },
  { format: 'gemini.openai-compat', tag: 'gemini-compat', maxKey: 'max_tokens' },
];

export function openaiChatTools(...tools) {
  return tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.schema } }));
}

// OpenAI Chat: echo the assistant message, answer each tool call.
export function openaiToolTurn(prev, result) {
  const msg = prev?.body?.choices?.[0]?.message;
  if (!msg?.tool_calls?.length) throw new Error('previous reply has no tool_calls');
  return [msg, ...msg.tool_calls.map((tc) => ({ role: 'tool', tool_call_id: tc.id, content: result }))];
}

// Anthropic Messages: echo every content block (thinking and signatures included), answer each tool_use.
export function anthropicToolTurn(prev, makeResult) {
  const content = prev?.body?.content;
  const uses = (content ?? []).filter((b) => b.type === 'tool_use');
  if (!uses.length) throw new Error('previous reply has no tool_use block');
  return [
    { role: 'assistant', content },
    { role: 'user', content: uses.map((u) => ({ type: 'tool_result', tool_use_id: u.id, ...makeResult(u) })) },
  ];
}

// Gemini: echo the model content (thought signatures included), answer each functionCall.
export function geminiToolTurn(prev, response) {
  const content = prev?.body?.candidates?.[0]?.content;
  const calls = (content?.parts ?? []).filter((p) => p.functionCall);
  if (!calls.length) throw new Error('previous reply has no functionCall part');
  return [
    content,
    { role: 'user', parts: calls.map((p) => ({ functionResponse: { name: p.functionCall.name, response } })) },
  ];
}
