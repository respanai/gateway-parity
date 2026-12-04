// Multi-turn edge cases: turn 2 sends back what turn 1 returned. Most real
// gateway bugs live here (see each case's `source`).

import {
  weatherTool, TINY_PNG, CHAT_FORMATS, openaiChatTools, openaiToolTurn, anthropicToolTurn, geminiToolTurn,
} from './lib.mjs';

const ask = 'Use the tool to get the weather in Paris, then tell me in one sentence whether I need an umbrella.';
const anthropicTools = [{ name: weatherTool.name, description: weatherTool.description, input_schema: weatherTool.schema }];
const geminiTools = [{ functionDeclarations: [{ name: weatherTool.name, description: weatherTool.description, parameters: weatherTool.schema }] }];

// Tool result round trip in each OpenAI-Chat-shaped format.
const chatRoundTrips = CHAT_FORMATS.map(({ format, tag, maxKey }) => {
  const first = { role: 'user', content: ask };
  return {
    id: `tools.${tag}.tool-result-roundtrip`,
    category: 'tools',
    title: `Tool result sent back in turn 2 is accepted (${tag})`,
    format,
    source: 'https://github.com/BerriAI/litellm/issues/42765',
    steps: [
      { body: ({ model }) => ({ model, [maxKey]: 1024, tool_choice: 'required', tools: openaiChatTools(weatherTool), messages: [first] }) },
      {
        body: ({ model, prev }) => ({
          model,
          [maxKey]: 1024,
          tools: openaiChatTools(weatherTool),
          messages: [first, ...openaiToolTurn(prev[0], 'Rain, 14C')],
        }),
      },
    ],
  };
});

export const multiturn = [
  ...chatRoundTrips,

  {
    id: 'tools.anthropic.choice-specific',
    category: 'tools',
    title: 'Native tool_choice naming one tool gets the provider\'s result',
    format: 'anthropic.messages',
    source: 'https://docs.anthropic.com/en/docs/agents-and-tools/tool-use/implement-tool-use#forcing-tool-use',
    // Claude Haiku 5.5 returns get_weather here even direct (2026-11-23): a provider
    // finding. Gateways are compared against what the provider does.
    compare: { exact: ['content[0].name'] },
    body: ({ model }) => ({
      model,
      max_tokens: 512,
      tool_choice: { type: 'tool', name: 'get_time' },
      tools: [...anthropicTools, { name: 'get_time', description: 'Get the current UTC time', input_schema: { type: 'object', properties: {} } }],
      messages: [{ role: 'user', content: 'Get the weather in Paris.' }],
    }),
  },

  {
    id: 'tools.anthropic.tool-result-is-error',
    category: 'tools',
    title: 'A tool_result with is_error: true is accepted and answered',
    format: 'anthropic.messages',
    source: 'https://github.com/BerriAI/litellm/issues/49359',
    steps: [
      { body: ({ model }) => ({ model, max_tokens: 512, tool_choice: { type: 'any' }, tools: anthropicTools, messages: [{ role: 'user', content: ask }] }) },
      {
        body: ({ model, prev }) => ({
          model,
          max_tokens: 512,
          tools: anthropicTools,
          messages: [{ role: 'user', content: ask }, ...anthropicToolTurn(prev[0], () => ({ is_error: true, content: 'Weather service unavailable' }))],
        }),
      },
    ],
  },

  {
    id: 'tools.anthropic.tool-result-image',
    category: 'tools',
    title: 'A tool_result containing an image is accepted',
    format: 'anthropic.messages',
    source: 'https://docs.anthropic.com/en/docs/agents-and-tools/tool-use/implement-tool-use',
    steps: [
      { body: ({ model }) => ({ model, max_tokens: 512, tool_choice: { type: 'any' }, tools: anthropicTools, messages: [{ role: 'user', content: ask }] }) },
      {
        body: ({ model, prev }) => ({
          model,
          max_tokens: 512,
          tools: anthropicTools,
          messages: [
            { role: 'user', content: ask },
            ...anthropicToolTurn(prev[0], () => ({
              content: [
                { type: 'text', text: 'Radar image attached. Rain, 14C.' },
                { type: 'image', source: { type: 'base64', media_type: 'image/png', data: TINY_PNG } },
              ],
            })),
          ],
        }),
      },
    ],
  },

  {
    id: 'features.anthropic.thinking-tool-loop',
    category: 'features',
    title: 'Thinking blocks and signatures sent back in a tool loop are accepted',
    format: 'anthropic.messages',
    source: 'https://github.com/BerriAI/litellm/issues/37270',
    // Whether Claude thinks on a given turn varies run to run (seen in step 0,
    // 2026-11-18), so thinking fields aren't compared here. The single-turn
    // features.anthropic.thinking case catches gateways that drop thinking.
    compare: { ignore: ['content[].thinking', 'content[].signature', 'usage.output_tokens_details.thinking_tokens'] },
    steps: [
      {
        body: ({ model }) => ({
          model,
          max_tokens: 4096,
          thinking: { type: 'adaptive' },
          output_config: { effort: 'high' },
          tools: anthropicTools,
          messages: [{ role: 'user', content: `${ask} Think it through first.` }],
        }),
      },
      {
        body: ({ model, prev }) => ({
          model,
          max_tokens: 4096,
          thinking: { type: 'adaptive' },
          output_config: { effort: 'high' },
          tools: anthropicTools,
          messages: [{ role: 'user', content: `${ask} Think it through first.` }, ...anthropicToolTurn(prev[0], () => ({ content: 'Rain, 14C' }))],
        }),
      },
    ],
  },

  {
    id: 'tools.gemini.function-response-roundtrip',
    category: 'tools',
    title: 'functionResponse sent back in turn 2 is accepted (thought signatures echoed)',
    format: 'gemini.generateContent',
    source: 'https://ai.google.dev/gemini-api/docs/function-calling',
    steps: [
      {
        body: () => ({
          contents: [{ role: 'user', parts: [{ text: ask }] }],
          tools: geminiTools,
          toolConfig: { functionCallingConfig: { mode: 'ANY' } },
        }),
      },
      {
        body: ({ prev }) => ({
          contents: [{ role: 'user', parts: [{ text: ask }] }, ...geminiToolTurn(prev[0], { weather: 'Rain, 14C' })],
          tools: geminiTools,
        }),
      },
    ],
  },

  {
    id: 'features.anthropic.cache-second-turn',
    category: 'features',
    title: 'cache_control written in turn 1 is read in turn 2',
    format: 'anthropic.messages',
    source: 'https://github.com/BerriAI/litellm/issues/27950',
    compare: { checks: [{ kind: 'positive', path: 'usage.cache_read_input_tokens' }] },
    steps: [
      {
        body: ({ model }) => ({
          model,
          max_tokens: 16,
          system: [{ type: 'text', text: 'You are a terse assistant for a benchmark. '.repeat(300), cache_control: { type: 'ephemeral' } }],
          messages: [{ role: 'user', content: 'Reply with OK.' }],
        }),
      },
      {
        body: ({ model }) => ({
          model,
          max_tokens: 16,
          system: [{ type: 'text', text: 'You are a terse assistant for a benchmark. '.repeat(300), cache_control: { type: 'ephemeral' } }],
          messages: [{ role: 'user', content: 'Reply with OK again.' }],
        }),
      },
    ],
  },

  {
    id: 'features.openai.cached-tokens',
    category: 'features',
    title: 'OpenAI automatic prompt caching shows cached_tokens on a repeat',
    format: 'openai.chat',
    source: 'https://platform.openai.com/docs/guides/prompt-caching',
    compare: { checks: [{ kind: 'positive', path: 'usage.prompt_tokens_details.cached_tokens' }] },
    steps: [0, 1].map(() => ({
      body: ({ model }) => ({
        model,
        max_completion_tokens: 64,
        messages: [
          { role: 'system', content: 'You are a terse assistant for a benchmark. '.repeat(300) },
          { role: 'user', content: 'Reply with OK.' },
        ],
      }),
    })),
  },

  {
    id: 'features.openai.responses-previous-id',
    category: 'features',
    title: 'previous_response_id continues a stored Responses conversation',
    format: 'openai.responses',
    source: 'https://platform.openai.com/docs/api-reference/responses/create',
    steps: [
      { body: ({ model }) => ({ model, store: true, max_output_tokens: 256, input: 'Remember the code word "aurora". Reply with OK.' }) },
      {
        body: ({ model, prev }) => {
          const id = prev[0]?.body?.id;
          if (!id) throw new Error('previous reply has no response id');
          return { model, previous_response_id: id, max_output_tokens: 256, input: 'What was the code word? One word.' };
        },
      },
    ],
  },

  {
    id: 'errors.anthropic.prefill-rejected',
    category: 'errors',
    // Current Claude models reject prefill with a 400 (seen 2026-11-18). A gateway
    // should return that 400, not hide it or rewrite the conversation.
    title: 'A prefill (final assistant message) gets the provider\'s 400',
    format: 'anthropic.messages',
    expect: { status: 400 },
    source: 'https://docs.anthropic.com/en/docs/build-with-claude/prompt-engineering/prefill-claudes-response',
    body: ({ model }) => ({
      model,
      max_tokens: 64,
      messages: [
        { role: 'user', content: 'Give me a JSON object with a key "city" set to Paris.' },
        { role: 'assistant', content: '{' },
      ],
    }),
  },
];
