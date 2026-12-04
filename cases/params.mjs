// Parameter-mapping edge cases: values that mean different things, or are
// allowed in different ranges, from one provider to the next.

import { CHAT_FORMATS } from './lib.mjs';

const schema = {
  type: 'object',
  properties: { city: { type: 'string' }, country: { type: 'string' }, population_millions: { type: 'number' } },
  required: ['city', 'country', 'population_millions'],
  additionalProperties: false,
};

const perChatFormat = CHAT_FORMATS.flatMap(({ format, tag, maxKey }) => [
  // gpt-5.4-mini rejects `stop` outright; features.openai.stop-unsupported covers that.
  ...(tag === 'openai' ? [] : [{
    id: `features.${tag}.stop-honored`,
    category: 'features',
    title: `A stop sequence actually stops the output (${tag})`,
    format,
    source: 'https://platform.openai.com/docs/api-reference/chat/create#chat-create-stop',
    compare: { checks: [{ kind: 'notContains', path: 'choices[0].message.content', text: '6', why: 'stop is ["6"]' }] },
    body: ({ model }) => ({
      model,
      [maxKey]: 256,
      stop: ['6'],
      messages: [{ role: 'user', content: 'Count from 1 to 10 as digits separated by commas. Output only the numbers.' }],
    }),
  }]),
  {
    id: `features.${tag}.finish-length`,
    category: 'features',
    title: `finish_reason is "length" when the token limit cuts the answer (${tag})`,
    format,
    source: 'https://platform.openai.com/docs/api-reference/chat/object',
    compare: { exact: ['choices[0].finish_reason'] },
    body: ({ model }) => ({ model, [maxKey]: 16, messages: [{ role: 'user', content: 'Write a 300-word story about a lighthouse.' }] }),
  },
  {
    id: `features.${tag}.json-schema-strict`,
    category: 'features',
    title: `response_format json_schema (strict) returns valid JSON (${tag})`,
    format,
    source: 'https://platform.openai.com/docs/guides/structured-outputs',
    compare: { checks: [{ kind: 'json', path: 'choices[0].message.content' }] },
    body: ({ model }) => ({
      model,
      [maxKey]: 1024,
      response_format: { type: 'json_schema', json_schema: { name: 'city', strict: true, schema } },
      messages: [{ role: 'user', content: 'Describe Paris.' }],
    }),
  },
  {
    id: `features.${tag}.unknown-field`,
    category: 'features',
    title: `An unknown request field gets the provider's answer, accepted or rejected (${tag})`,
    format,
    expect: { anyStatus: true },
    // OpenAI rejects unknown fields; Anthropic's OpenAI-compatible endpoint accepts
    // them (seen 2026-11-18). The spec doesn't say what a gateway in between should
    // do, so cross-format runs are recorded but not scored.
    scored: format === 'openai.chat',
    body: ({ model }) => ({ model, [maxKey]: 64, x_bench_unknown_field: true, messages: [{ role: 'user', content: 'Reply with OK.' }] }),
  },
]);

export const params = [
  ...perChatFormat,

  {
    id: 'features.anthropic-compat.temperature-1_5',
    category: 'features',
    title: 'temperature 1.5 (valid for OpenAI, above Claude\'s 1.0) gets the provider\'s answer',
    format: 'anthropic.openai-compat',
    expect: { anyStatus: true },
    // Valid per the OpenAI spec, out of range for Claude. Anthropic's own endpoint
    // accepts it silently; whether a gateway should clamp, pass or reject is a
    // judgment call, so this is recorded, not scored.
    scored: false,
    body: ({ model }) => ({ model, max_tokens: 32, temperature: 1.5, messages: [{ role: 'user', content: 'Reply with OK.' }] }),
  },
  {
    id: 'features.anthropic.stop-reason-max-tokens',
    category: 'features',
    title: 'stop_reason is "max_tokens" when the limit cuts the answer',
    format: 'anthropic.messages',
    compare: { exact: ['stop_reason'] },
    body: ({ model }) => ({ model, max_tokens: 16, messages: [{ role: 'user', content: 'Write a 300-word story about a lighthouse.' }] }),
  },
  {
    id: 'features.gemini.finish-max-tokens',
    category: 'features',
    title: 'finishReason is MAX_TOKENS when the limit cuts the answer',
    format: 'gemini.generateContent',
    compare: { exact: ['candidates[0].finishReason'] },
    body: () => ({
      contents: [{ role: 'user', parts: [{ text: 'Write a 300-word story about a lighthouse.' }] }],
      generationConfig: { maxOutputTokens: 16 },
    }),
  },
  {
    id: 'features.openai.stop-unsupported',
    category: 'features',
    // gpt-5.4-mini answers 400 "'stop' is not supported with this model" (2026-11-23).
    title: 'A stop sequence on a model that rejects `stop` gets the provider\'s 400, not unstopped output',
    format: 'openai.chat',
    expect: { anyStatus: true },
    body: ({ model }) => ({
      model,
      max_completion_tokens: 64,
      stop: ['6'],
      messages: [{ role: 'user', content: 'Count from 1 to 10 as digits separated by commas. Output only the numbers.' }],
    }),
  },
  {
    id: 'features.openai.n-2',
    category: 'features',
    title: 'n: 2 returns two choices, or the provider\'s error',
    format: 'openai.chat',
    expect: { anyStatus: true },
    compare: { exact: ['choices.length'] },
    body: ({ model }) => ({ model, n: 2, max_completion_tokens: 64, messages: [{ role: 'user', content: 'Reply with OK.' }] }),
  },
  {
    id: 'features.anthropic.unknown-field',
    category: 'features',
    title: 'An unknown request field gets the provider\'s answer, accepted or rejected (anthropic)',
    format: 'anthropic.messages',
    expect: { anyStatus: true },
    body: ({ model }) => ({ model, max_tokens: 32, x_bench_unknown_field: true, messages: [{ role: 'user', content: 'Reply with OK.' }] }),
  },
];
