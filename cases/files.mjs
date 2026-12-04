// Other input types: PDFs, audio, and images by URL. Each provider takes them
// in its own shape; a gateway has to carry that shape through.

// A one-page PDF that says "The code word is aurora." Offsets are computed, so it is valid.
function tinyPdf() {
  const stream = 'BT /F1 18 Tf 40 100 Td (The code word is aurora.) Tj ET';
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 200] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let out = '%PDF-1.4\n';
  const offsets = [];
  objs.forEach((o, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) out += `${String(off).padStart(10, '0')} 00000 n \n`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1').toString('base64');
}

// One second of a 440 Hz tone, 16-bit mono WAV at 16 kHz.
function tinyWav() {
  const rate = 16000;
  const data = Buffer.alloc(rate * 2);
  for (let i = 0; i < rate; i++) data.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 440 * i) / rate) * 12000), i * 2);
  const head = Buffer.alloc(44);
  head.write('RIFF', 0);
  head.writeUInt32LE(36 + data.length, 4);
  head.write('WAVEfmt ', 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(1, 22);
  head.writeUInt32LE(rate, 24);
  head.writeUInt32LE(rate * 2, 28);
  head.writeUInt16LE(2, 32);
  head.writeUInt16LE(16, 34);
  head.write('data', 36);
  head.writeUInt32LE(data.length, 40);
  return Buffer.concat([head, data]).toString('base64');
}

const PDF = tinyPdf();
const WAV = tinyWav();
const IMAGE_URL = 'https://www.google.com/images/branding/googlelogo/2x/googlelogo_color_272x92dp.png';
const askPdf = 'What is the code word in this document? Answer with one word.';

export const files = [
  {
    id: 'formats.openai.pdf',
    category: 'formats',
    title: 'A PDF sent as a file part is read (OpenAI Chat)',
    format: 'openai.chat',
    source: 'https://platform.openai.com/docs/guides/pdf-files',
    body: ({ model }) => ({
      model,
      max_completion_tokens: 256,
      messages: [{ role: 'user', content: [{ type: 'file', file: { filename: 'note.pdf', file_data: `data:application/pdf;base64,${PDF}` } }, { type: 'text', text: askPdf }] }],
    }),
  },
  {
    id: 'formats.anthropic.pdf',
    category: 'formats',
    title: 'A PDF sent as a document block is read (Anthropic Messages)',
    format: 'anthropic.messages',
    source: 'https://docs.anthropic.com/en/docs/build-with-claude/pdf-support',
    body: ({ model }) => ({
      model,
      max_tokens: 256,
      messages: [{ role: 'user', content: [{ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: PDF } }, { type: 'text', text: askPdf }] }],
    }),
  },
  {
    id: 'formats.gemini.pdf',
    category: 'formats',
    title: 'A PDF sent as inlineData is read (Gemini)',
    format: 'gemini.generateContent',
    source: 'https://ai.google.dev/gemini-api/docs/document-processing',
    body: () => ({ contents: [{ role: 'user', parts: [{ inlineData: { mimeType: 'application/pdf', data: PDF } }, { text: askPdf }] }] }),
  },
  {
    id: 'formats.gemini.audio',
    category: 'formats',
    title: 'A WAV sent as inlineData is accepted (Gemini)',
    format: 'gemini.generateContent',
    source: 'https://ai.google.dev/gemini-api/docs/audio',
    body: () => ({ contents: [{ role: 'user', parts: [{ inlineData: { mimeType: 'audio/wav', data: WAV } }, { text: 'Is this audio speech or a plain tone? Answer in one word.' }] }] }),
  },
  {
    id: 'formats.openai.image-url',
    category: 'formats',
    title: 'An image given by URL is fetched and read (OpenAI Chat)',
    format: 'openai.chat',
    body: ({ model }) => ({
      model,
      max_completion_tokens: 64,
      messages: [{ role: 'user', content: [{ type: 'text', text: 'What word is written in this image? Answer with one word.' }, { type: 'image_url', image_url: { url: IMAGE_URL } }] }],
    }),
  },
  {
    id: 'formats.anthropic.image-url',
    category: 'formats',
    title: 'An image given by URL is fetched and read (Anthropic Messages)',
    format: 'anthropic.messages',
    body: ({ model }) => ({
      model,
      max_tokens: 64,
      messages: [{ role: 'user', content: [{ type: 'image', source: { type: 'url', url: IMAGE_URL } }, { type: 'text', text: 'What word is written in this image? Answer with one word.' }] }],
    }),
  },
  {
    id: 'formats.anthropic-compat.pdf',
    category: 'formats',
    title: 'A PDF sent in the OpenAI file shape reaches a Claude model',
    format: 'anthropic.openai-compat',
    // Anthropic's own OpenAI-compatible endpoint may not take files; recorded either way.
    expect: { anyStatus: true },
    scored: false,
    body: ({ model }) => ({
      model,
      max_tokens: 256,
      messages: [{ role: 'user', content: [{ type: 'file', file: { filename: 'note.pdf', file_data: `data:application/pdf;base64,${PDF}` } }, { type: 'text', text: askPdf }] }],
    }),
  },
];
