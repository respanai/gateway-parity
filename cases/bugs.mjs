// Edge cases taken from real bug reports on gateway and SDK issue trackers
// (Bifrost, Portkey, Vercel AI SDK, OpenRouter's AI SDK provider, OpenAI's SDK).
// Each `source` is the report the case reproduces. Request bodies are our own
// minimal versions of what the reports describe.

import { openaiToolTurn } from './lib.mjs';

const any = { anyStatus: true };
const weatherFn = { type: 'function', function: { name: 'get_weather', description: 'Get the current weather for a city', parameters: { type: 'object', properties: { city: { type: 'string' } }, required: ['city'] } } };
const weatherAnthropic = { name: 'get_weather', description: 'Get the current weather for a city', input_schema: { type: 'object', properties: { city: { type: 'string' } }, required: ['city'] } };
const filler = 'This is fixed reference text for a caching test. '.repeat(600); // well over 2,048 tokens
const count = 'Count from 1 to 10 as digits separated by commas. Output only the numbers.';

export const bugs = [
  // --- stop sequences ---
  {
    id: 'features.anthropic-compat.stop-as-string',
    category: 'features',
    title: '`stop` given as a plain string works the same as an array (Claude via OpenAI Chat)',
    format: 'anthropic.openai-compat',
    source: 'https://github.com/maximhq/bifrost/issues/7219',
    compare: { checks: [{ kind: 'notContains', path: 'choices[0].message.content', text: '6', why: 'stop is "6"' }] },
    body: ({ model }) => ({ model, max_tokens: 128, stop: '6', messages: [{ role: 'user', content: count }] }),
  },
  {
    id: 'features.gemini-compat.stop-as-string',
    category: 'features',
    title: '`stop` given as a plain string works the same as an array (Gemini via OpenAI Chat)',
    format: 'gemini.openai-compat',
    source: 'https://github.com/maximhq/bifrost/issues/7219',
    compare: { checks: [{ kind: 'notContains', path: 'choices[0].message.content', text: '6', why: 'stop is "6"' }] },
    body: ({ model }) => ({ model, max_tokens: 128, stop: '6', messages: [{ role: 'user', content: count }] }),
  },
  {
    id: 'features.anthropic-compat.stop-empty-string',
    category: 'features',
    title: 'An empty-string `stop` gets the provider\'s answer',
    format: 'anthropic.openai-compat',
    source: 'https://github.com/maximhq/bifrost/issues/7219',
    expect: any,
    body: ({ model }) => ({ model, max_tokens: 32, stop: '', messages: [{ role: 'user', content: 'Reply with OK.' }] }),
  },
  {
    id: 'streaming.anthropic.stop-sequence',
    category: 'streaming',
    title: 'A matched stop sequence is reported in the stream as stop_sequence, with the matched string',
    format: 'anthropic.messages',
    stream: true,
    source: 'https://github.com/maximhq/bifrost/issues/7920',
    compare: { exact: ['delta.stop_reason', 'delta.stop_sequence'] },
    body: ({ model }) => ({ model, max_tokens: 128, stream: true, stop_sequences: ['6'], messages: [{ role: 'user', content: count }] }),
  },

  // --- empty and null values ---
  {
    id: 'formats.gemini-compat.empty-assistant-message',
    category: 'formats',
    title: 'An empty assistant message in the history doesn\'t break a Gemini request',
    format: 'gemini.openai-compat',
    source: 'https://github.com/maximhq/bifrost/issues/7924',
    expect: any,
    body: ({ model }) => ({ model, max_tokens: 32, messages: [{ role: 'user', content: 'hi' }, { role: 'assistant', content: '' }, { role: 'user', content: 'Reply with OK.' }] }),
  },
  {
    id: 'tools.openai.empty-tool-result',
    category: 'tools',
    title: 'A tool result with empty content is accepted',
    format: 'openai.chat',
    source: 'https://github.com/maximhq/bifrost/issues/8568',
    expect: any,
    body: ({ model }) => ({
      model,
      max_completion_tokens: 256,
      tools: [{ type: 'function', function: { name: 'run', description: 'Run the job', parameters: { type: 'object', properties: {} } } }],
      messages: [
        { role: 'user', content: 'Run it, then say done.' },
        { role: 'assistant', content: null, tool_calls: [{ id: 'call_1', type: 'function', function: { name: 'run', arguments: '{}' } }] },
        { role: 'tool', tool_call_id: 'call_1', content: '' },
      ],
    }),
  },
  {
    id: 'tools.openai.responses-empty-tool-output',
    category: 'tools',
    title: 'A function_call_output with an empty string is accepted (Responses)',
    format: 'openai.responses',
    source: 'https://github.com/maximhq/bifrost/issues/8568',
    expect: any,
    body: ({ model }) => ({
      model,
      store: false,
      max_output_tokens: 256,
      tools: [{ type: 'function', name: 'run', description: 'Run the job', parameters: { type: 'object', properties: {} } }],
      input: [
        { role: 'user', content: 'Run it, then say done.' },
        { type: 'function_call', call_id: 'call_1', name: 'run', arguments: '{}' },
        { type: 'function_call_output', call_id: 'call_1', output: '' },
      ],
    }),
  },

  // --- structured output schemas ---
  {
    id: 'features.openai.responses-schema-key-order',
    category: 'features',
    title: 'Structured output keeps the schema\'s key order (zebra before apple)',
    format: 'openai.responses',
    source: 'https://github.com/maximhq/bifrost/issues/5148',
    compare: { checks: [{ kind: 'before', first: '"zebra"', second: '"apple"' }] },
    body: ({ model }) => ({
      model,
      max_output_tokens: 512,
      input: 'Fill both fields with the word x.',
      text: { format: { type: 'json_schema', name: 'o', strict: true, schema: { type: 'object', properties: { zebra: { type: 'string' }, apple: { type: 'string' } }, required: ['zebra', 'apple'], additionalProperties: false } } },
    }),
  },
  {
    id: 'features.openai.schema-key-order',
    category: 'features',
    title: 'Structured output keeps the schema\'s key order (Chat Completions)',
    format: 'openai.chat',
    source: 'https://github.com/maximhq/bifrost/issues/5148',
    compare: { checks: [{ kind: 'before', first: '"zebra"', second: '"apple"' }] },
    body: ({ model }) => ({
      model,
      max_completion_tokens: 512,
      messages: [{ role: 'user', content: 'Fill both fields with the word x.' }],
      response_format: { type: 'json_schema', json_schema: { name: 'o', strict: true, schema: { type: 'object', properties: { zebra: { type: 'string' }, apple: { type: 'string' } }, required: ['zebra', 'apple'], additionalProperties: false } } },
    }),
  },
  {
    id: 'features.gemini-compat.schema-numeric-enum',
    category: 'features',
    title: 'A numeric enum in a structured-output schema works for Gemini',
    format: 'gemini.openai-compat',
    source: 'https://github.com/vercel/ai/issues/25501',
    expect: any,
    compare: { checks: [{ kind: 'json', path: 'choices[0].message.content' }, { kind: 'contains', text: '2' }] },
    body: ({ model }) => ({
      model,
      max_tokens: 64,
      messages: [{ role: 'user', content: 'Pick level 2.' }],
      response_format: { type: 'json_schema', json_schema: { name: 'o', strict: true, schema: { type: 'object', properties: { level: { type: 'integer', enum: [1, 2, 3] } }, required: ['level'], additionalProperties: false } } },
    }),
  },
  {
    id: 'features.anthropic-compat.schema-nullable-array',
    category: 'features',
    title: 'A nullable array in a structured-output schema isn\'t rewritten into an invalid one',
    format: 'anthropic.openai-compat',
    source: 'https://github.com/maximhq/bifrost/issues/9712',
    expect: any,
    compare: { checks: [{ kind: 'json', path: 'choices[0].message.content' }] },
    body: ({ model }) => ({
      model,
      max_tokens: 256,
      messages: [{ role: 'user', content: 'Return tags a and b.' }],
      response_format: { type: 'json_schema', json_schema: { name: 'o', strict: true, schema: { type: 'object', properties: { tags: { type: ['array', 'null'], items: { type: 'string' } } }, required: ['tags'], additionalProperties: false } } },
    }),
  },

  // --- token limits ---
  {
    id: 'features.openai.responses-max-output-tokens',
    category: 'features',
    title: 'max_output_tokens is enforced on the Responses API and reported as incomplete',
    format: 'openai.responses',
    source: 'https://github.com/maximhq/bifrost/issues/4354',
    compare: { exact: ['status', 'incomplete_details.reason'] },
    body: ({ model }) => ({ model, max_output_tokens: 16, reasoning: { effort: 'low' }, input: 'Write a 500 word story about a lighthouse.' }),
  },
  {
    id: 'limits.anthropic.max-tokens-32000',
    category: 'limits',
    title: 'A non-streaming Claude request with max_tokens 32000 is accepted',
    format: 'anthropic.messages',
    source: 'https://github.com/vercel/ai/issues/20649',
    expect: any,
    body: ({ model }) => ({ model, max_tokens: 32000, messages: [{ role: 'user', content: 'Reply with OK.' }] }),
  },
  {
    id: 'features.anthropic.thinking-truncated',
    category: 'features',
    title: 'A reply cut off by max_tokens while thinking still returns its content blocks',
    format: 'anthropic.messages',
    source: 'https://github.com/maximhq/bifrost/issues/9888',
    compare: { exact: ['stop_reason'], checks: [{ kind: 'present', path: 'content' }], ignore: ['content[].text'] },
    body: ({ model }) => ({
      model,
      max_tokens: 200,
      thinking: { type: 'adaptive' },
      output_config: { effort: 'high' },
      messages: [{ role: 'user', content: 'Prove that the square root of 2 is irrational, then prove there are infinitely many primes, in full detail.' }],
    }),
  },
  {
    id: 'tools.anthropic.tool-use-truncated',
    category: 'tools',
    title: 'A tool call cut off by max_tokens is reported the same way (stop_reason max_tokens)',
    format: 'anthropic.messages',
    source: 'https://github.com/vercel/ai/issues/25736',
    compare: { exact: ['stop_reason'] },
    body: ({ model }) => ({
      model,
      max_tokens: 12,
      tool_choice: { type: 'any' },
      tools: [{ name: 'final_result', description: 'Return the essay', input_schema: { type: 'object', properties: { essay: { type: 'string' } }, required: ['essay'] } }],
      messages: [{ role: 'user', content: 'Write a long essay about rivers.' }],
    }),
  },
  {
    id: 'streaming.anthropic.tool-use-truncated',
    category: 'streaming',
    title: 'A streamed tool call cut off by max_tokens ends the same way',
    format: 'anthropic.messages',
    stream: true,
    source: 'https://github.com/vercel/ai/issues/25736',
    compare: { exact: ['delta.stop_reason'] },
    body: ({ model }) => ({
      model,
      max_tokens: 12,
      stream: true,
      tool_choice: { type: 'any' },
      tools: [{ name: 'final_result', description: 'Return the essay', input_schema: { type: 'object', properties: { essay: { type: 'string' } }, required: ['essay'] } }],
      messages: [{ role: 'user', content: 'Write a long essay about rivers.' }],
    }),
  },

  // --- roles and system prompts ---
  {
    id: 'formats.gemini-compat.system-not-first',
    category: 'formats',
    title: 'A system message that isn\'t first still reaches Gemini',
    format: 'gemini.openai-compat',
    source: 'https://github.com/Portkey-AI/gateway/issues/1838',
    expect: any,
    compare: { checks: [{ kind: 'contains', text: 'PINEAPPLE' }] },
    body: ({ model }) => ({
      model,
      max_tokens: 32,
      messages: [{ role: 'user', content: 'hi' }, { role: 'system', content: 'From now on reply with only the word PINEAPPLE.' }, { role: 'user', content: 'hello' }],
    }),
  },
  {
    id: 'formats.anthropic-compat.system-not-first',
    category: 'formats',
    title: 'A system message that isn\'t first still reaches Claude',
    format: 'anthropic.openai-compat',
    source: 'https://github.com/Portkey-AI/gateway/issues/1838',
    expect: any,
    compare: { checks: [{ kind: 'contains', text: 'PINEAPPLE' }] },
    body: ({ model }) => ({
      model,
      max_tokens: 32,
      messages: [{ role: 'user', content: 'hi' }, { role: 'system', content: 'From now on reply with only the word PINEAPPLE.' }, { role: 'user', content: 'hello' }],
    }),
  },
  {
    id: 'formats.anthropic-compat.developer-after-assistant',
    category: 'formats',
    title: 'A developer message after an assistant turn is accepted for Claude',
    format: 'anthropic.openai-compat',
    source: 'https://github.com/vercel/ai/issues/21885',
    expect: any,
    compare: { checks: [{ kind: 'contains', text: 'MANGO' }] },
    body: ({ model }) => ({
      model,
      max_tokens: 32,
      messages: [{ role: 'user', content: 'hi' }, { role: 'assistant', content: 'Hello.' }, { role: 'developer', content: 'Reply with only the word MANGO.' }, { role: 'user', content: 'continue' }],
    }),
  },
  {
    id: 'formats.openai.developer-role',
    category: 'formats',
    title: 'A developer message is followed (OpenAI Chat)',
    format: 'openai.chat',
    source: 'https://github.com/maximhq/bifrost/issues/1708',
    expect: any,
    compare: { checks: [{ kind: 'contains', text: 'MANGO' }] },
    body: ({ model }) => ({ model, max_completion_tokens: 256, messages: [{ role: 'developer', content: 'Reply with only the word MANGO.' }, { role: 'user', content: 'hello' }] }),
  },
  {
    id: 'tools.gemini-compat.assistant-text-with-tool-call',
    category: 'tools',
    title: 'Assistant text sent in the same message as a tool call is kept in the history',
    format: 'gemini.openai-compat',
    source: 'https://github.com/Portkey-AI/gateway/issues/1838',
    expect: any,
    compare: { checks: [{ kind: 'contains', text: 'MANGO-42' }] },
    body: ({ model }) => ({
      model,
      max_tokens: 64,
      tools: [{ type: 'function', function: { name: 'lookup', description: 'Look something up', parameters: { type: 'object', properties: { q: { type: 'string' } } } } }],
      messages: [
        { role: 'user', content: 'Look up x.' },
        { role: 'assistant', content: 'The secret code is MANGO-42. Looking it up now.', tool_calls: [{ id: 'call_1', type: 'function', function: { name: 'lookup', arguments: '{"q":"x"}' } }] },
        { role: 'tool', tool_call_id: 'call_1', content: 'found' },
        { role: 'user', content: 'What secret code did you mention before the lookup? Answer with the code only.' },
      ],
    }),
  },
  {
    id: 'tools.anthropic-compat.assistant-text-with-tool-call',
    category: 'tools',
    title: 'Assistant text sent in the same message as a tool call is kept in the history (Claude)',
    format: 'anthropic.openai-compat',
    source: 'https://github.com/Portkey-AI/gateway/issues/1838',
    expect: any,
    compare: { checks: [{ kind: 'contains', text: 'MANGO-42' }] },
    body: ({ model }) => ({
      model,
      max_tokens: 64,
      tools: [{ type: 'function', function: { name: 'lookup', description: 'Look something up', parameters: { type: 'object', properties: { q: { type: 'string' } } } } }],
      messages: [
        { role: 'user', content: 'Look up x.' },
        { role: 'assistant', content: 'The secret code is MANGO-42. Looking it up now.', tool_calls: [{ id: 'call_1', type: 'function', function: { name: 'lookup', arguments: '{"q":"x"}' } }] },
        { role: 'tool', tool_call_id: 'call_1', content: 'found' },
        { role: 'user', content: 'What secret code did you mention before the lookup? Answer with the code only.' },
      ],
    }),
  },
  {
    id: 'formats.openai.responses-assistant-without-id',
    category: 'formats',
    title: 'A client-written assistant turn with no id is accepted in Responses input',
    format: 'openai.responses',
    source: 'https://github.com/openai/openai-python/issues/3544',
    expect: any,
    compare: { checks: [{ kind: 'contains', text: '6' }] },
    body: ({ model }) => ({ model, max_output_tokens: 256, input: [{ role: 'user', content: '2+3=?' }, { role: 'assistant', content: '5' }, { role: 'user', content: 'Add 1. Answer with the number only.' }] }),
  },

  // --- reasoning and thought signatures across turns ---
  {
    id: 'features.openai.responses-encrypted-reasoning-replay',
    category: 'features',
    title: 'Stateless reasoning replay works with store: false and encrypted_content',
    format: 'openai.responses',
    source: 'https://github.com/maximhq/bifrost/issues/5410',
    steps: [
      { body: ({ model }) => ({ model, store: false, include: ['reasoning.encrypted_content'], reasoning: { effort: 'low' }, max_output_tokens: 1024, input: [{ role: 'user', content: 'What is 17*23? Answer with the number only.' }] }) },
      {
        body: ({ model, prev }) => {
          const output = prev[0]?.body?.output;
          if (!Array.isArray(output) || !output.some((o) => o.type === 'reasoning' && o.encrypted_content)) throw new Error('previous reply has no reasoning item with encrypted_content');
          return {
            model,
            store: false,
            include: ['reasoning.encrypted_content'],
            reasoning: { effort: 'low' },
            max_output_tokens: 1024,
            input: [{ role: 'user', content: 'What is 17*23? Answer with the number only.' }, ...output, { role: 'user', content: 'Add 1. Answer with the number only.' }],
          };
        },
      },
    ],
    compare: { checks: [{ kind: 'contains', text: '392' }] },
  },
  {
    id: 'tools.gemini-compat.parallel-calls-replay',
    category: 'tools',
    title: 'Gemini parallel function calls can be sent back with their thought signatures',
    format: 'gemini.openai-compat',
    source: 'https://github.com/vercel/ai/issues/20008',
    steps: [
      { body: ({ model }) => ({ model, max_tokens: 512, tool_choice: 'required', tools: [weatherFn], messages: [{ role: 'user', content: 'Get the weather in Paris and in Tokyo. Call the tool for both in parallel.' }] }) },
      {
        body: ({ model, prev }) => ({
          model,
          max_tokens: 512,
          tools: [weatherFn],
          messages: [{ role: 'user', content: 'Get the weather in Paris and in Tokyo. Call the tool for both in parallel.' }, ...openaiToolTurn(prev[0], 'Rain, 14C')],
        }),
      },
    ],
  },
  {
    id: 'streaming.gemini-compat.parallel-tool-calls',
    category: 'streaming',
    title: 'Streamed Gemini parallel function calls arrive as separate calls with valid arguments',
    format: 'gemini.openai-compat',
    stream: true,
    source: 'https://github.com/Portkey-AI/gateway/issues/1869',
    compare: { checks: [{ kind: 'streamToolArgs' }], exact: ['choices[0].finish_reason'] },
    body: ({ model }) => ({ model, max_tokens: 512, stream: true, tool_choice: 'required', tools: [weatherFn], messages: [{ role: 'user', content: 'Get the weather in Paris and in Tokyo. Call the tool for both in parallel.' }] }),
  },
  {
    id: 'streaming.anthropic.parallel-tool-use',
    category: 'streaming',
    title: 'Parallel tool_use blocks stream one after another, not interleaved',
    format: 'anthropic.messages',
    stream: true,
    source: 'https://github.com/maximhq/bifrost/issues/9736',
    compare: { checks: [{ kind: 'blocksSequential' }], exact: ['delta.stop_reason'] },
    body: ({ model }) => ({ model, max_tokens: 512, stream: true, tools: [weatherAnthropic], messages: [{ role: 'user', content: 'Get the weather for Paris, Tokyo and Lima. Call the tool for all three in parallel.' }] }),
  },

  // --- caching and usage across formats ---
  {
    id: 'usage.anthropic-compat.cached-tokens',
    category: 'usage',
    title: 'A Claude cache read shows up in OpenAI-format usage, and cached tokens don\'t exceed prompt tokens',
    format: 'anthropic.openai-compat',
    source: 'https://github.com/Portkey-AI/gateway/issues/1834',
    compare: { checks: [{ kind: 'positive', path: 'usage.prompt_tokens_details.cached_tokens' }], exact: ['usage.prompt_tokens'] },
    steps: [0, 1].map(() => ({
      body: ({ model }) => ({
        model,
        max_tokens: 8,
        messages: [{ role: 'system', content: [{ type: 'text', text: filler, cache_control: { type: 'ephemeral' } }] }, { role: 'user', content: 'Reply with OK.' }],
      }),
    })),
  },
  {
    id: 'features.anthropic.cache-on-assistant-block',
    category: 'features',
    title: 'cache_control on an assistant text block is honored',
    format: 'anthropic.messages',
    source: 'https://github.com/OpenRouterTeam/ai-sdk-provider/issues/498',
    compare: { checks: [{ kind: 'positive', path: 'usage.cache_read_input_tokens' }] },
    steps: [0, 1].map(() => ({
      body: ({ model }) => ({
        model,
        max_tokens: 8,
        messages: [
          { role: 'user', content: 'Summarise.' },
          { role: 'assistant', content: [{ type: 'text', text: filler, cache_control: { type: 'ephemeral' } }] },
          { role: 'user', content: 'Reply with OK.' },
        ],
      }),
    })),
  },
  {
    id: 'features.anthropic.service-tier',
    category: 'features',
    title: 'service_tier on a Claude request is passed through, not renamed',
    format: 'anthropic.messages',
    source: 'https://github.com/Portkey-AI/gateway/issues/1645',
    expect: any,
    body: ({ model }) => ({ model, max_tokens: 16, service_tier: 'standard_only', messages: [{ role: 'user', content: 'Reply with OK.' }] }),
  },
];
