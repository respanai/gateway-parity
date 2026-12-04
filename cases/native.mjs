// Native provider features beyond the basics, streaming details, and response headers.

const doc = 'The Aurora Bridge opened in 1932. It is 2,945 feet long. It carries State Route 99 over the west end of Lake Union.';
const hard = 'Is 1000003 a prime number? Check carefully, then answer yes or no.';
const weatherAnthropic = [{ name: 'get_weather', description: 'Get the current weather for a city', input_schema: { type: 'object', properties: { city: { type: 'string' } }, required: ['city'] } }];
const weatherGemini = [{ functionDeclarations: [{ name: 'get_weather', description: 'Get the current weather for a city', parameters: { type: 'object', properties: { city: { type: 'string' } }, required: ['city'] } }] }];
const nonce = () => Math.random().toString(36).slice(2);

export const native = [
  // --- Anthropic ---
  {
    id: 'features.anthropic.citations',
    category: 'features',
    title: 'Citations on a document come back on the text blocks',
    format: 'anthropic.messages',
    source: 'https://docs.anthropic.com/en/docs/build-with-claude/citations',
    body: ({ model }) => ({
      model,
      max_tokens: 256,
      messages: [{
        role: 'user',
        content: [
          { type: 'document', source: { type: 'text', media_type: 'text/plain', data: doc }, title: 'Aurora Bridge', citations: { enabled: true } },
          { type: 'text', text: 'When did the bridge open, and how long is it? Cite the document.' },
        ],
      }],
    }),
  },
  {
    id: 'features.anthropic.cache-1h',
    category: 'features',
    title: 'A 1-hour cache breakpoint is written as a 1-hour cache, not the 5-minute default',
    format: 'anthropic.messages',
    source: 'https://docs.anthropic.com/en/docs/build-with-claude/prompt-caching',
    compare: { checks: [{ kind: 'positive', path: 'usage.cache_creation.ephemeral_1h_input_tokens' }] },
    // A fresh nonce each time keeps the cache cold, so every run is a cache write.
    body: ({ model }) => ({
      model,
      max_tokens: 16,
      system: [{ type: 'text', text: `Session ${nonce()}. ${'You are a terse assistant for a benchmark. '.repeat(300)}`, cache_control: { type: 'ephemeral', ttl: '1h' } }],
      messages: [{ role: 'user', content: 'Reply with OK.' }],
    }),
  },
  {
    id: 'features.anthropic.count-tokens',
    category: 'features',
    title: 'The token-counting endpoint returns the same count',
    format: 'anthropic.count_tokens',
    source: 'https://docs.anthropic.com/en/docs/build-with-claude/token-counting',
    compare: { exact: ['input_tokens'] },
    body: ({ model }) => ({ model, system: 'You are a terse assistant.', messages: [{ role: 'user', content: 'Reply with OK.' }] }),
  },
  {
    id: 'features.anthropic.stop-sequence',
    category: 'features',
    title: 'stop_sequences stops the output and reports which sequence hit',
    format: 'anthropic.messages',
    compare: { exact: ['stop_reason', 'stop_sequence'] },
    body: ({ model }) => ({
      model,
      max_tokens: 128,
      stop_sequences: ['6'],
      messages: [{ role: 'user', content: 'Count from 1 to 10 as digits separated by commas. Output only the numbers.' }],
    }),
  },
  {
    id: 'streaming.anthropic.thinking',
    category: 'streaming',
    title: 'Thinking and signature deltas arrive in the stream',
    format: 'anthropic.messages',
    stream: true,
    body: ({ model }) => ({ model, max_tokens: 4096, stream: true, thinking: { type: 'adaptive' }, output_config: { effort: 'high' }, messages: [{ role: 'user', content: hard }] }),
  },
  {
    id: 'streaming.anthropic.tool-use',
    category: 'streaming',
    title: 'Tool input arrives as input_json_delta events',
    format: 'anthropic.messages',
    stream: true,
    body: ({ model }) => ({ model, max_tokens: 512, stream: true, tool_choice: { type: 'any' }, tools: weatherAnthropic, messages: [{ role: 'user', content: 'Get the weather in Paris.' }] }),
  },
  {
    id: 'features.anthropic.ratelimit-headers',
    category: 'features',
    title: 'Rate-limit headers come back (anthropic-ratelimit-*)',
    // Recorded, not scored: a hosted gateway calls the provider on its own account, so the
    // provider's limits aren't the caller's. Only a bring-your-own-key gateway should relay them.
    scored: false,
    format: 'anthropic.messages',
    compare: { checks: [{ kind: 'header', prefix: 'anthropic-ratelimit-' }] },
    body: ({ model }) => ({ model, max_tokens: 16, messages: [{ role: 'user', content: 'Reply with OK.' }] }),
  },

  // --- OpenAI ---
  {
    id: 'features.openai.reasoning-tokens',
    category: 'features',
    title: 'reasoning_effort is honored and reasoning tokens are reported',
    format: 'openai.chat',
    compare: { checks: [{ kind: 'positive', path: 'usage.completion_tokens_details.reasoning_tokens' }] },
    body: ({ model }) => ({ model, reasoning_effort: 'high', max_completion_tokens: 4096, messages: [{ role: 'user', content: hard }] }),
  },
  {
    id: 'features.openai.responses-reasoning',
    category: 'features',
    title: 'Responses API returns a reasoning item with a summary',
    format: 'openai.responses',
    source: 'https://github.com/BerriAI/litellm/issues/45552',
    timeoutMs: 300_000,
    body: ({ model }) => ({ model, reasoning: { effort: 'medium', summary: 'auto' }, max_output_tokens: 4096, input: 'What is 17 * 23? Answer with the number.' }),
  },
  {
    id: 'streaming.openai.responses',
    category: 'streaming',
    title: 'Responses API stream delivers its event types in order',
    format: 'openai.responses',
    stream: true,
    body: ({ model }) => ({ model, stream: true, max_output_tokens: 256, input: 'Count from 1 to 5.' }),
  },
  {
    id: 'tools.openai.responses-roundtrip',
    category: 'tools',
    title: 'Responses API function call and its output round-trip without stored state',
    format: 'openai.responses',
    source: 'https://github.com/BerriAI/litellm/issues/42765',
    steps: [
      {
        body: ({ model }) => ({
          model,
          store: false,
          tool_choice: 'required',
          tools: [{ type: 'function', name: 'get_weather', description: 'Get the current weather for a city', parameters: { type: 'object', properties: { city: { type: 'string' } }, required: ['city'], additionalProperties: false }, strict: true }],
          input: [{ role: 'user', content: 'Get the weather in Paris, then say in one sentence if I need an umbrella.' }],
        }),
      },
      {
        body: ({ model, prev }) => {
          const output = prev[0]?.body?.output ?? [];
          const call = output.find((o) => o.type === 'function_call');
          if (!call) throw new Error('previous reply has no function_call item');
          return {
            model,
            store: false,
            tools: [{ type: 'function', name: 'get_weather', description: 'Get the current weather for a city', parameters: { type: 'object', properties: { city: { type: 'string' } }, required: ['city'], additionalProperties: false }, strict: true }],
            input: [
              { role: 'user', content: 'Get the weather in Paris, then say in one sentence if I need an umbrella.' },
              ...output,
              { type: 'function_call_output', call_id: call.call_id, output: 'Rain, 14C' },
            ],
          };
        },
      },
    ],
  },
  {
    id: 'streaming.openai.finish-length',
    category: 'streaming',
    title: 'A stream cut by the token limit ends with finish_reason "length"',
    format: 'openai.chat',
    stream: true,
    compare: { exact: ['choices[0].finish_reason'] },
    body: ({ model }) => ({ model, stream: true, max_completion_tokens: 16, reasoning_effort: 'low', messages: [{ role: 'user', content: 'Write a 300-word story about a lighthouse.' }] }),
  },
  {
    id: 'features.openai.ratelimit-headers',
    category: 'features',
    title: 'Rate-limit headers come back (x-ratelimit-*)',
    // Recorded, not scored: a hosted gateway calls the provider on its own account, so the
    // provider's limits aren't the caller's. Only a bring-your-own-key gateway should relay them.
    scored: false,
    format: 'openai.chat',
    compare: { checks: [{ kind: 'header', prefix: 'x-ratelimit-' }] },
    body: ({ model }) => ({ model, max_completion_tokens: 16, messages: [{ role: 'user', content: 'Reply with OK.' }] }),
  },

  // --- Gemini ---
  {
    id: 'features.gemini.system-and-json-schema',
    category: 'features',
    title: 'systemInstruction and responseSchema return valid JSON',
    format: 'gemini.generateContent',
    compare: { checks: [{ kind: 'json', path: 'candidates[0].content.parts[0].text' }] },
    body: () => ({
      systemInstruction: { parts: [{ text: 'You answer only in JSON.' }] },
      contents: [{ role: 'user', parts: [{ text: 'Describe Paris.' }] }],
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema: { type: 'OBJECT', properties: { city: { type: 'STRING' }, country: { type: 'STRING' } }, required: ['city', 'country'] },
      },
    }),
  },
  {
    id: 'features.gemini.thinking-config',
    category: 'features',
    title: 'thinkingConfig with includeThoughts returns thought parts, or the provider\'s error',
    format: 'gemini.generateContent',
    expect: { anyStatus: true },
    body: () => ({ contents: [{ role: 'user', parts: [{ text: hard }] }], generationConfig: { thinkingConfig: { includeThoughts: true } } }),
  },
  {
    id: 'features.gemini.code-execution',
    category: 'features',
    title: 'The code execution tool runs and returns its result parts, or the provider\'s error',
    format: 'gemini.generateContent',
    expect: { anyStatus: true },
    body: () => ({ contents: [{ role: 'user', parts: [{ text: 'Use code to compute the sum of the first 50 prime numbers.' }] }], tools: [{ codeExecution: {} }] }),
  },
  {
    id: 'features.gemini.count-tokens',
    category: 'features',
    title: 'countTokens returns the same count',
    format: 'gemini.countTokens',
    compare: { exact: ['totalTokens'] },
    body: () => ({ contents: [{ role: 'user', parts: [{ text: 'Reply with OK.' }] }] }),
  },
  {
    id: 'streaming.gemini.function-call',
    category: 'streaming',
    title: 'A function call arrives in a stream',
    format: 'gemini.generateContent',
    stream: true,
    body: () => ({ contents: [{ role: 'user', parts: [{ text: 'Get the weather in Paris.' }] }], tools: weatherGemini, toolConfig: { functionCallingConfig: { mode: 'ANY' } } }),
  },
];
