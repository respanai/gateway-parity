// Send one request and record what came back: status, a few headers, the JSON
// body, or the list of server-sent events for a streamed response.

const KEPT_HEADERS = ['content-type', 'retry-after', 'x-request-id', 'request-id'];
// Rate-limit headers are kept by prefix (x-ratelimit-*, anthropic-ratelimit-*).
const KEPT_PREFIXES = ['x-ratelimit-', 'anthropic-ratelimit-'];

export async function send(req) {
  if (req.transport === 'websocket') return sendWs(req);
  if (req.transport !== 'http') {
    return { skipped: `transport ${req.transport} not implemented yet` };
  }
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), req.timeoutMs);
  try {
    const res = await fetch(req.url, {
      method: req.method,
      headers: req.headers,
      body: req.rawBody ?? (req.body === undefined ? undefined : JSON.stringify(req.body)),
      signal: controller.signal,
    });
    const headers = {};
    for (const h of KEPT_HEADERS) if (res.headers.has(h)) headers[h] = res.headers.get(h);
    for (const [h, v] of res.headers) if (KEPT_PREFIXES.some((p) => h.startsWith(p))) headers[h] = v;
    const text = await res.text();
    const isSse = (res.headers.get('content-type') ?? '').includes('text/event-stream');
    const out = { status: res.status, headers, durationMs: Date.now() - started };
    if (isSse) out.events = parseSse(text);
    else out.body = parseBody(text);
    return out;
  } catch (err) {
    return {
      status: 0,
      transportError: err.name === 'AbortError' ? 'timeout' : String(err.message ?? err),
      durationMs: Date.now() - started,
    };
  } finally {
    clearTimeout(timer);
  }
}

export function parseSse(text) {
  const events = [];
  for (const block of text.split(/\r?\n\r?\n/)) {
    if (!block.trim()) continue;
    let event;
    const data = [];
    for (const line of block.split(/\r?\n/)) {
      if (line.startsWith(':')) continue;
      if (line.startsWith('event:')) event = line.slice(6).trim();
      else if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''));
    }
    if (event === undefined && data.length === 0) continue;
    events.push({ event, data: data.join('\n') });
  }
  return events;
}

function parseBody(text) {
  try {
    return JSON.parse(text);
  } catch {
    return { _text: text.slice(0, 2000) };
  }
}

// ---- WebSocket sessions (OpenAI Realtime, Gemini Live) ----------------------
// req.ws = { script: [{ send: obj } | { wait: label }], doneOn: [labels], label: (event) => string }
// A finished session is recorded as status 200 with the events received, in the
// same shape as a streamed HTTP response. A refused handshake is recorded with
// the HTTP status the same URL gives to a plain request.

export async function sendWs(req) {
  const started = Date.now();
  const url = req.url.replace(/^http/, 'ws');
  const { script, doneOn, label } = req.ws;
  const headers = { ...req.headers };
  delete headers['content-type'];
  const events = [];
  const seen = new Set();
  let step = 0;
  let opened = false;

  const outcome = await new Promise((resolve) => {
    let ws;
    try {
      ws = new WebSocket(url, { headers });
    } catch (err) {
      resolve({ error: String(err.message ?? err) });
      return;
    }
    ws.binaryType = 'arraybuffer';
    const timer = setTimeout(() => finish({ error: 'timeout' }), req.timeoutMs);
    const finish = (result) => {
      clearTimeout(timer);
      try {
        ws.close();
      } catch {}
      resolve(result);
    };
    const advance = () => {
      while (step < script.length) {
        const item = script[step];
        if (item.wait && !seen.has(item.wait)) return;
        if (item.send) ws.send(JSON.stringify(item.send));
        step++;
      }
    };
    ws.addEventListener('open', () => {
      opened = true;
      advance();
    });
    ws.addEventListener('message', (m) => {
      const data = typeof m.data === 'string' ? m.data : new TextDecoder().decode(m.data);
      const event = { data };
      events.push(event);
      const name = label(event);
      seen.add(name);
      if (doneOn.includes(name)) finish({ done: true });
      else advance();
    });
    ws.addEventListener('close', (c) => finish({ closed: true, code: c.code, reason: c.reason }));
    ws.addEventListener('error', () => finish({ error: opened ? 'socket error' : 'handshake refused' }));
  });

  const durationMs = Date.now() - started;
  const slim = events.map((e) => ({ data: shortenBlobs(e.data) }));
  if (outcome.done) return { status: 200, events: slim, durationMs };
  if (!opened) {
    // Ask the same URL over plain HTTP to learn why the upgrade was refused.
    try {
      const res = await fetch(req.url, { headers, signal: AbortSignal.timeout(20_000) });
      const text = await res.text();
      const status = res.status >= 200 && res.status < 300 ? 426 : res.status;
      return { status, body: parseBody(text), wsError: outcome.error ?? 'closed before open', durationMs };
    } catch (err) {
      return { status: 0, transportError: `websocket: ${outcome.error ?? 'failed'}; http: ${String(err.message ?? err)}`, durationMs };
    }
  }
  // Opened but never reached the end of the turn.
  return {
    status: 502,
    body: { error: { message: `session ended early: ${outcome.error ?? `closed ${outcome.code} ${outcome.reason ?? ''}`.trim()}` } },
    events: slim,
    durationMs,
  };
}

// Audio arrives as long base64 strings; keep their length, not their bytes.
function shortenBlobs(text) {
  try {
    return JSON.stringify(JSON.parse(text), (_k, v) => (typeof v === 'string' && v.length > 2000 ? `[${v.length} chars]` : v));
  } catch {
    return text.length > 4000 ? `${text.slice(0, 4000)}…` : text;
  }
}
