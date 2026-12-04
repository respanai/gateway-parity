// Tool calls: definitions and calls round-trip intact.

const weather = {
  name: 'get_weather',
  description: 'Get the weather for a city',
  schema: { type: 'object', properties: { city: { type: 'string' } }, required: ['city'], additionalProperties: false },
};

export const tools = [
  {
    id: 'tools.openai.parallel-strict',
    category: 'tools',
    title: 'Parallel strict tool calls come back with IDs and arguments',
    format: 'openai.chat',
    body: ({ model }) => ({
      model,
      tool_choice: 'required',
      parallel_tool_calls: true,
      tools: [{ type: 'function', function: { name: weather.name, description: weather.description, parameters: weather.schema, strict: true } }],
      messages: [{ role: 'user', content: 'Get the weather in Paris and in Tokyo.' }],
    }),
  },
  {
    id: 'tools.anthropic.tool-use',
    category: 'tools',
    title: 'tool_use block comes back with id, name and input',
    format: 'anthropic.messages',
    body: ({ model }) => ({
      model,
      max_tokens: 256,
      tool_choice: { type: 'any' },
      tools: [{ name: weather.name, description: weather.description, input_schema: weather.schema }],
      messages: [{ role: 'user', content: 'Get the weather in Paris.' }],
    }),
  },
];
