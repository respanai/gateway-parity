// Gemini in its native generateContent format, beyond the basic and safety cases.

export const gemini = [
  {
    id: 'tools.gemini.function-call',
    category: 'tools',
    title: 'functionCall part comes back with name and args',
    format: 'gemini.generateContent',
    body: () => ({
      contents: [{ role: 'user', parts: [{ text: 'Get the weather in Paris.' }] }],
      tools: [
        {
          functionDeclarations: [
            {
              name: 'get_weather',
              description: 'Get the weather for a city',
              parameters: { type: 'OBJECT', properties: { city: { type: 'STRING' } }, required: ['city'] },
            },
          ],
        },
      ],
      toolConfig: { functionCallingConfig: { mode: 'ANY' } },
    }),
  },
  {
    id: 'streaming.gemini.chunks',
    category: 'streaming',
    title: 'streamGenerateContent chunks arrive to the finish, with usageMetadata',
    format: 'gemini.generateContent',
    stream: true,
    body: () => ({ contents: [{ role: 'user', parts: [{ text: 'Count from 1 to 5.' }] }] }),
  },
  {
    id: 'usage.gemini.prompt-tokens',
    category: 'usage',
    title: 'promptTokenCount matches the direct call exactly',
    format: 'gemini.generateContent',
    compare: { exact: ['usageMetadata.promptTokenCount'] },
    body: () => ({ contents: [{ role: 'user', parts: [{ text: 'Reply with OK.' }] }], generationConfig: { maxOutputTokens: 8 } }),
  },
];
