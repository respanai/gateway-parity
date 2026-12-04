// Request-size sweep. Each case sends one valid PNG of random noise, so the
// request is large but cheap (an image costs about a thousand tokens whatever
// its file size). The direct call shows what the provider accepts at that size;
// a gateway must give the same answer.

import { deflateSync, crc32 } from 'node:zlib';
import { randomFillSync } from 'node:crypto';

const cache = new Map();

// A valid RGB PNG whose file is about `mb` megabytes (noise, stored uncompressed).
export function noisePngBase64(mb) {
  if (cache.has(mb)) return cache.get(mb);
  const side = Math.floor(Math.sqrt((mb * 1024 * 1024) / 3));
  const row = side * 3 + 1;
  const raw = Buffer.alloc(row * side);
  randomFillSync(raw);
  for (let y = 0; y < side; y++) raw[y * row] = 0; // filter byte: none
  const chunk = (type, data) => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(data.length, 0);
    head.write(type, 4, 'ascii');
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])) >>> 0, 0);
    return Buffer.concat([head, data, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(side, 0);
  ihdr.writeUInt32BE(side, 4);
  ihdr.set([8, 2, 0, 0, 0], 8); // 8-bit RGB
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 0 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
  const b64 = png.toString('base64');
  cache.clear(); // keep one size in memory at a time
  cache.set(mb, b64);
  return b64;
}

const SIZES_MB = [1, 4, 10, 20, 40];
const ask = 'Reply with the word OK.';

const shapes = {
  openai: {
    format: 'openai.chat',
    body: (mb) => ({ model }) => ({
      model,
      max_completion_tokens: 16,
      messages: [{ role: 'user', content: [{ type: 'text', text: ask }, { type: 'image_url', image_url: { url: `data:image/png;base64,${noisePngBase64(mb)}`, detail: 'low' } }] }],
    }),
  },
  anthropic: {
    format: 'anthropic.messages',
    body: (mb) => ({ model }) => ({
      model,
      max_tokens: 16,
      messages: [{ role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: noisePngBase64(mb) } }, { type: 'text', text: ask }] }],
    }),
  },
  gemini: {
    format: 'gemini.generateContent',
    body: (mb) => () => ({
      contents: [{ role: 'user', parts: [{ inlineData: { mimeType: 'image/png', data: noisePngBase64(mb) } }, { text: ask }] }],
    }),
  },
};

// Beyond 40 MB only where the provider still accepts it (Claude stops at 10 MB per image).
const BIG_MB = { openai: [75, 150], gemini: [75] };

export const sizes = Object.entries(shapes).flatMap(([provider, shape]) =>
  [...SIZES_MB, ...(BIG_MB[provider] ?? [])].map((mb) => ({
    id: `limits.${provider}.image-${mb}mb`,
    category: 'limits',
    title: `A ${mb} MB image (${Math.round(mb * 1.34)} MB request) gets the provider's answer (${provider})`,
    format: shape.format,
    // Past the provider's own limit the right answer is the provider's error.
    expect: { anyStatus: true },
    sweep: true,
    timeoutMs: mb > 40 ? 900_000 : 300_000,
    body: shape.body(mb),
  })),
);
