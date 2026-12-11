import { open, readdir, stat } from 'node:fs/promises';
import { extname, isAbsolute, join, relative, resolve } from 'node:path';

import { formatBytes, table } from '../output.js';
import type { ByakuModeDefinition, ModeContext, ModeOutput } from './index.js';

/** Code block languages by file extension; anything else is plain text. */
const LANGS: Record<string, string> = {
  '.js': 'js',
  '.mjs': 'js',
  '.cjs': 'js',
  '.ts': 'ts',
  '.mts': 'ts',
  '.cts': 'ts',
  '.tsx': 'tsx',
  '.jsx': 'jsx',
  '.json': 'json',
  '.md': 'md',
  '.yml': 'yaml',
  '.yaml': 'yaml',
  '.toml': 'toml',
  '.sh': 'sh',
  '.ps1': 'ps1',
  '.py': 'py',
  '.rs': 'rs',
  '.go': 'go',
  '.sql': 'sql',
  '.html': 'html',
  '.css': 'css',
  '.env': 'ini',
  '.ini': 'ini',
  '.xml': 'xml',
  '.diff': 'diff',
};

function langOf(path: string): string {
  return LANGS[extname(path).toLowerCase()] ?? 'txt';
}

/** `path`, `path:12` or `path:12-40` (also `path#L12-L40`, as GitHub links write it). */
export function parseFileRef(input: string): { path: string; from?: number; to?: number } {
  const text = input.trim();
  const match = /^(.+?)(?::|#L)(\d+)(?:-L?(\d+))?$/.exec(text);
  if (!match?.[1] || !match[2]) return { path: text };
  const from = Number(match[2]);
  const to = match[3] ? Number(match[3]) : from;
  return { path: match[1], from: Math.min(from, to), to: Math.max(from, to) };
}

/** Where relative paths start: the configured shell folder, or the bot's working directory. */
function baseDir(ctx: ModeContext): string {
  return ctx.byaku.options.shell.cwd ?? process.cwd();
}

function shown(ctx: ModeContext, path: string): string {
  const rel = relative(baseDir(ctx), path);
  return rel && !rel.startsWith('..') && !isAbsolute(rel) ? rel : path;
}

/** Reads at most `limit` bytes; says whether the file had more. */
async function readHead(path: string, limit: number): Promise<{ data: Buffer; truncated: boolean; size: number }> {
  const file = await open(path, 'r');
  try {
    const { size } = await file.stat();
    const length = Math.min(size, limit);
    const data = Buffer.alloc(length);
    let read = 0;
    while (read < length) {
      const { bytesRead } = await file.read(data, read, length - read, read);
      if (!bytesRead) break;
      read += bytesRead;
    }
    return { data: data.subarray(0, read), truncated: size > read, size };
  } finally {
    await file.close();
  }
}

async function listFolder(ctx: ModeContext, path: string): Promise<ModeOutput> {
  const entries = await readdir(path, { withFileTypes: true });
  const rows = await Promise.all(
    entries
      .sort((a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name))
      .slice(0, 200)
      .map(async (entry) => {
        if (entry.isDirectory()) return [`${entry.name}/`, '-'];
        const size = await stat(join(path, entry.name)).then(
          (s) => formatBytes(s.size),
          () => '?',
        );
        return [entry.name, size];
      }),
  );
  const more = entries.length > rows.length ? `\n… and ${entries.length - rows.length} more` : '';
  return {
    output: `${shown(ctx, path)}/ · ${entries.length} entries\n\n${table(['name', 'size'], rows)}${more}`,
    status: [`${entries.length} entries`],
  };
}

/** Shows a file (or a range of its lines), or lists a folder. */
async function catFile(ctx: ModeContext, input: string): Promise<ModeOutput> {
  if (!input.trim()) return { output: 'Usage: cat <path>[:from-to]', ok: false };
  const ref = parseFileRef(input);
  const path = resolve(baseDir(ctx), ref.path);
  const info = await stat(path);
  if (info.isDirectory()) return listFolder(ctx, path);

  const limit = ctx.byaku.options.limits.catBytes;
  const { data, truncated, size } = await readHead(path, limit);
  if (data.subarray(0, 8000).includes(0)) {
    return { output: `${shown(ctx, path)} is a binary file (${formatBytes(size)}).`, status: [formatBytes(size)] };
  }

  let text = data.toString('utf8');
  let range = '';
  if (ref.from !== undefined && ref.to !== undefined) {
    const lines = text.split('\n');
    const from = Math.max(1, ref.from);
    const to = Math.min(lines.length, ref.to);
    if (from > lines.length) return { output: `${shown(ctx, path)} has only ${lines.length} lines.`, ok: false };
    text = lines.slice(from - 1, to).join('\n');
    range = from === to ? ` · line ${from}` : ` · lines ${from}-${to}`;
  }
  const note = truncated ? `\n\n… showing the first ${formatBytes(limit)} of ${formatBytes(size)}` : '';
  return {
    output: `${text}${note}`,
    lang: langOf(path),
    status: [`${shown(ctx, path)}${range}`, formatBytes(size)],
  };
}

interface LoadedCommand {
  name: string;
  __filePath?: string;
  options?: unknown[];
}

/** A loaded command or subcommand by its name or full path, such as `config set`. */
function findCommand(ctx: ModeContext, words: string[]): LoadedCommand | undefined {
  const values = (ctx.client.commands?.values ?? []) as LoadedCommand[];
  let current = values.find((c) => c.name === words[0]);
  for (const word of words.slice(1)) {
    const children = (current?.options ?? []) as LoadedCommand[];
    const child = children.find((o) => o && typeof o === 'object' && o.name === word);
    if (!child) break;
    current = child.__filePath || !current?.__filePath ? child : { ...child, __filePath: current.__filePath };
  }
  return current;
}

export const fileModes: ByakuModeDefinition[] = [
  {
    name: 'cat',
    aliases: ['ls'],
    description: 'Show a file, a range of its lines, or a folder',
    usage: 'cat <path>[:from-to]',
    examples: ['cat package.json', 'cat src/index.ts:1-40', 'ls src/commands'],
    run: (ctx) => catFile(ctx, ctx.input || '.'),
  },
  {
    name: 'source',
    aliases: ['src'],
    description: 'Show the file a bot command was loaded from',
    usage: 'source <command> [subcommand]',
    examples: ['source ping', 'source config set'],
    async run(ctx) {
      const words = ctx.input.trim().split(/\s+/).filter(Boolean);
      if (!words.length) return { output: 'Usage: source <command> [subcommand]', ok: false };
      const command = findCommand(ctx, words);
      if (!command) return { output: `No command named "${words.join(' ')}".`, ok: false };
      if (command.__filePath) return catFile(ctx, command.__filePath);
      const source = Function.prototype.toString.call(command.constructor);
      return {
        output: source,
        lang: 'js',
        status: [`${command.name} (not loaded from a file; showing its class)`],
      };
    },
  },
];
