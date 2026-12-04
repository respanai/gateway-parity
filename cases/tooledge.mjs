// Tool edge cases, sent in each OpenAI-Chat-shaped format. Translating tool
// schemas and names is where Claude and Gemini through an OpenAI-shaped
// gateway most often break.

import { CHAT_FORMATS, weatherTool, openaiChatTools } from './lib.mjs';

const dashed = { ...weatherTool, name: 'weather-lookup_v2' };

const nested = {
  name: 'book_trip',
  description: 'Book a trip',
  schema: {
    type: 'object',
    properties: {
      traveler: {
        type: 'object',
        properties: { name: { type: 'string' }, seat: { type: 'string', enum: ['window', 'aisle'] } },
        required: ['name', 'seat'],
      },
      legs: {
        type: 'array',
        items: {
          type: 'object',
          properties: { from: { type: 'string' }, to: { type: 'string' }, date: { type: 'string' } },
          required: ['from', 'to'],
        },
      },
      budget: { anyOf: [{ type: 'number' }, { type: 'string' }] },
    },
    required: ['traveler', 'legs'],
  },
};

const noArgs = { name: 'get_time', description: 'Get the current UTC time', schema: { type: 'object', properties: {} } };

const toolCallPath = 'choices[0].message.tool_calls[0].function';

export const tooledge = CHAT_FORMATS.flatMap(({ format, tag, maxKey }) => [
  {
    id: `tools.${tag}.dashed-name`,
    category: 'tools',
    title: `A tool name with "-" and "_" comes back unchanged (${tag})`,
    format,
    compare: { exact: [`${toolCallPath}.name`] },
    body: ({ model }) => ({
      model,
      [maxKey]: 512,
      tool_choice: 'required',
      tools: openaiChatTools(dashed),
      messages: [{ role: 'user', content: 'Get the weather in Paris.' }],
    }),
  },
  {
    id: `tools.${tag}.nested-schema`,
    category: 'tools',
    title: `A nested schema with enum and anyOf is accepted, arguments are valid JSON (${tag})`,
    format,
    source: 'https://ai.google.dev/gemini-api/docs/function-calling',
    compare: { checks: [{ kind: 'json', path: `${toolCallPath}.arguments` }] },
    body: ({ model }) => ({
      model,
      [maxKey]: 1024,
      tool_choice: 'required',
      tools: openaiChatTools(nested),
      messages: [{ role: 'user', content: 'Book Ana a window seat from Paris to Rome on 2026-12-01, budget 300.' }],
    }),
  },
  {
    id: `tools.${tag}.no-args`,
    category: 'tools',
    title: `A tool with no parameters is called by name (${tag})`,
    format,
    compare: { exact: [`${toolCallPath}.name`] },
    body: ({ model }) => ({
      model,
      [maxKey]: 512,
      tool_choice: 'required',
      tools: openaiChatTools(noArgs),
      messages: [{ role: 'user', content: 'What time is it?' }],
    }),
  },
  {
    id: `tools.${tag}.choice-specific`,
    category: 'tools',
    title: `tool_choice naming one function forces that function (${tag})`,
    format,
    source: 'https://platform.openai.com/docs/api-reference/chat/create#chat-create-tool_choice',
    // OpenAI and Gemini are held to the spec. Claude Haiku 5.5 calls get_weather even
    // with a native forced tool_choice (tools.anthropic.choice-specific, 2026-11-23),
    // so no gateway can do better there: that variant compares against the provider.
    compare: tag === 'anthropic-compat'
      ? { exact: [`${toolCallPath}.name`] }
      : { checks: [{ kind: 'spec', path: `${toolCallPath}.name`, equals: 'get_time', why: 'tool_choice names get_time' }] },
    body: ({ model }) => ({
      model,
      [maxKey]: 512,
      tool_choice: { type: 'function', function: { name: 'get_time' } },
      tools: openaiChatTools(weatherTool, noArgs),
      messages: [{ role: 'user', content: 'Get the weather in Paris.' }],
    }),
  },
  {
    id: `streaming.${tag}.tool-args`,
    category: 'streaming',
    title: `Streamed tool-call arguments reassemble into valid JSON (${tag})`,
    format,
    stream: true,
    compare: { checks: [{ kind: 'streamToolArgs' }] },
    body: ({ model }) => ({
      model,
      [maxKey]: 1024,
      stream: true,
      tool_choice: 'required',
      tools: openaiChatTools(nested),
      messages: [{ role: 'user', content: 'Book Ana a window seat from Paris to Rome on 2026-12-01, budget 300.' }],
    }),
  },
  {
    id: `tools.${tag}.parallel-off`,
    category: 'tools',
    title: `parallel_tool_calls: false limits the reply to one tool call (${tag})`,
    format,
    source: 'https://platform.openai.com/docs/api-reference/chat/create#chat-create-parallel_tool_calls',
    // Scored against the spec for OpenAI and Claude (Claude has a native switch,
    // disable_parallel_tool_use). Gemini has no native switch, so a gateway could
    // only truncate: that variant is recorded, not scored.
    scored: tag !== 'gemini-compat',
    compare: { checks: [{ kind: 'spec', path: 'choices[0].message.tool_calls.length', equals: 1, why: 'parallel_tool_calls is false' }] },
    body: ({ model }) => ({
      model,
      [maxKey]: 512,
      tool_choice: 'required',
      parallel_tool_calls: false,
      tools: openaiChatTools(weatherTool),
      messages: [{ role: 'user', content: 'Get the weather in Paris and in Tokyo.' }],
    }),
  },
]);
