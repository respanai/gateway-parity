// Cross-format cases: Anthropic and Gemini models called in the OpenAI Chat shape.
// This is how most people use a gateway. The baseline is each provider's own
// OpenAI-compatible endpoint; gateways are reached through their Chat route.

const weather = {
  name: 'get_weather',
  description: 'Get the weather for a city',
  parameters: { type: 'object', properties: { city: { type: 'string' } }, required: ['city'] },
};

function casesFor(provider, label) {
  const format = `${provider}.openai-compat`;
  return [
    {
      id: `formats.${provider}-compat.basic`,
      category: 'formats',
      title: `${label} model through the OpenAI Chat shape, basic request`,
      format,
      body: ({ model }) => ({ model, max_tokens: 32, messages: [{ role: 'user', content: 'Reply with the word OK.' }] }),
    },
    {
      id: `tools.${provider}-compat.tool-call`,
      category: 'tools',
      title: `${label} model returns an OpenAI-shaped tool call`,
      format,
      body: ({ model }) => ({
        model,
        max_tokens: 256,
        tool_choice: 'required',
        tools: [{ type: 'function', function: weather }],
        messages: [{ role: 'user', content: 'Get the weather in Paris.' }],
      }),
    },
    {
      id: `streaming.${provider}-compat.chunks`,
      category: 'streaming',
      title: `${label} model streams OpenAI-shaped chunks to the end`,
      format,
      stream: true,
      body: ({ model }) => ({ model, max_tokens: 64, stream: true, messages: [{ role: 'user', content: 'Count from 1 to 5.' }] }),
    },
    {
      id: `usage.${provider}-compat.prompt-tokens`,
      category: 'usage',
      title: `${label} model: prompt_tokens matches the provider's own count`,
      format,
      compare: { exact: ['usage.prompt_tokens'] },
      body: ({ model }) => ({ model, max_tokens: 8, messages: [{ role: 'user', content: 'Reply with OK.' }] }),
    },
  ];
}

export const compat = [...casesFor('anthropic', 'Claude'), ...casesFor('gemini', 'Gemini')];
