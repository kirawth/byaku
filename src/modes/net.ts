import { formatBytes, formatMs } from '../output.js';
import type { ByakuModeDefinition, ModeContext, ModeOutput } from './index.js';

const TIMEOUT_MS = 15_000;
const METHODS = new Set(['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']);

/** Reads at most `limit` bytes of a response body, then stops downloading. */
async function readLimited(response: Response, limit: number): Promise<{ data: Buffer; truncated: boolean }> {
  if (!response.body) return { data: Buffer.alloc(0), truncated: false };
  const reader = response.body.getReader();
  const chunks: Buffer[] = [];
  let size = 0;
  let truncated = false;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(Buffer.from(value));
    size += value.byteLength;
    if (size > limit) {
      truncated = true;
      await reader.cancel().catch(() => undefined);
      break;
    }
  }
  return { data: Buffer.concat(chunks).subarray(0, limit), truncated };
}

function bodyFor(type: string, data: Buffer): { text: string; lang: string } {
  if (data.subarray(0, 8000).includes(0)) return { text: `(binary body, ${formatBytes(data.length)})`, lang: 'txt' };
  const text = data.toString('utf8');
  if (/json/i.test(type) || /^\s*[[{]/.test(text)) {
    try {
      return { text: JSON.stringify(JSON.parse(text), null, 2), lang: 'json' };
    } catch {
      // Not JSON after all, or cut off by the size limit
    }
  }
  if (/html/i.test(type)) return { text, lang: 'html' };
  if (/xml/i.test(type)) return { text, lang: 'xml' };
  return { text, lang: 'txt' };
}

/** Aborts on Kill/Stop or after `ms`. AbortSignal.any needs Node 20.3; older Node only gets the timeout. */
function withTimeout(signal: AbortSignal, ms: number): AbortSignal {
  const timeout = AbortSignal.timeout(ms);
  return typeof AbortSignal.any === 'function' ? AbortSignal.any([signal, timeout]) : timeout;
}

async function curl(ctx: ModeContext): Promise<ModeOutput> {
  const url = ctx.input.trim().split(/\s+/)[0] ?? '';
  if (!url) return { output: 'Usage: curl [--method=POST] [--json] [--headers] <url> [body]', ok: false };
  let target: URL;
  try {
    target = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(url) ? url : `https://${url}`);
  } catch {
    return { output: `"${url}" is not a valid URL.`, ok: false };
  }
  if (target.protocol !== 'http:' && target.protocol !== 'https:') {
    return { output: 'curl only fetches http and https URLs.', ok: false };
  }

  const flagMethod = typeof ctx.flags.method === 'string' ? ctx.flags.method.toUpperCase() : undefined;
  const body = ctx.input.trim().slice(url.length).trim() || undefined;
  const method = flagMethod ?? (ctx.flags.head ? 'HEAD' : body ? 'POST' : 'GET');
  if (!METHODS.has(method)) return { output: `Unknown method "${method}".`, ok: false };

  const signal = withTimeout(ctx.signal, TIMEOUT_MS);
  const started = performance.now();
  const response = await fetch(target, {
    method,
    signal,
    redirect: 'follow',
    headers: {
      'user-agent': 'byaku (https://github.com/kirawth/byaku)',
      ...(ctx.flags.json || (body && /^\s*[[{]/.test(body)) ? { 'content-type': 'application/json' } : {}),
    },
    ...(body && method !== 'GET' && method !== 'HEAD' ? { body } : {}),
  });
  const type = response.headers.get('content-type') ?? '';
  const { data, truncated } =
    method === 'HEAD'
      ? { data: Buffer.alloc(0), truncated: false }
      : await readLimited(response, ctx.byaku.options.limits.curlBytes);
  const ms = performance.now() - started;

  const head = [
    `${method} ${response.url || target.href}`,
    `HTTP ${response.status} ${response.statusText}`.trim(),
    ...(ctx.flags.headers || method === 'HEAD' ? [...response.headers].map(([k, v]) => `${k}: ${v}`) : []),
  ].join('\n');
  const { text, lang } = bodyFor(type, data);
  const note = truncated ? `\n\n… body cut at ${formatBytes(ctx.byaku.options.limits.curlBytes)}` : '';
  const output = method === 'HEAD' ? head : `${head}\n\n${text}${note}`;
  return {
    output,
    lang: method === 'HEAD' ? 'http' : lang,
    ok: response.ok,
    ms,
    status: [
      `HTTP ${response.status}`,
      formatBytes(data.length),
      ...(type ? [type.split(';')[0] ?? type] : []),
      formatMs(ms),
    ],
  };
}

export const netModes: ByakuModeDefinition[] = [
  {
    name: 'curl',
    aliases: ['http', 'fetch'],
    description: 'Fetch a URL and show the status and body (JSON is formatted)',
    usage: 'curl [--method=POST] [--json] [--headers] [--head] <url> [body]',
    examples: [
      'curl https://discord.com/api/v10/gateway',
      'curl --headers example.com',
      'curl --method=POST httpbin.org/post {"a":1}',
    ],
    run: curl,
  },
];
