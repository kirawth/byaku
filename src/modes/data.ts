import { table, truncate } from '../output.js';
import { tokenize } from '../parse.js';
import type { ByakuModeDefinition, ModeContext, ModeOutput } from './index.js';

const MAX_ROWS = 50;
const MAX_COLUMNS = 12;

function cell(value: unknown): string {
  if (value === null || value === undefined) return 'NULL';
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'object') return truncate(JSON.stringify(value) ?? String(value), 40);
  return truncate(String(value).replace(/\s+/g, ' '), 40);
}

/** Rows of plain objects as a table; anything else goes to the object explorer. */
function rowsOutput(result: unknown): ModeOutput {
  const rows = Array.isArray(result)
    ? result
    : result && typeof result === 'object' && Array.isArray((result as { rows?: unknown }).rows)
      ? (result as { rows: unknown[] }).rows
      : undefined;
  const plain = rows?.every((row) => row && typeof row === 'object' && !Array.isArray(row));
  if (!rows || !plain) return { value: result, hasValue: true };
  if (!rows.length) return { output: '(no rows)', status: ['0 rows'] };

  const columns = [...new Set(rows.flatMap((row) => Object.keys(row as object)))];
  if (columns.length > MAX_COLUMNS) return { value: result, hasValue: true, status: [`${rows.length} rows`] };
  const shownRows = rows.slice(0, MAX_ROWS) as Record<string, unknown>[];
  const more = rows.length > MAX_ROWS ? `\n… and ${rows.length - MAX_ROWS} more rows` : '';
  return {
    output: `${table(
      columns,
      shownRows.map((row) => columns.map((column) => cell(row[column]))),
    )}${more}`,
    status: [`${rows.length} row${rows.length === 1 ? '' : 's'}`],
  };
}

function missingAdapter(name: 'sql' | 'redis', example: string): ModeOutput {
  return {
    output: [
      `No ${name} adapter is set up. Pass one in Byaku's options:`,
      '',
      `  new Byaku(client, { advanced: { adapters: { ${name}: ${example} } } })`,
    ].join('\n'),
    ok: false,
  };
}

type Resource = { count?: (guild?: string) => unknown };

/** Seyfert's cache resources; the guild-based ones count across all guilds with '*'. */
const RESOURCES: [name: string, guildBased: boolean][] = [
  ['guilds', false],
  ['users', false],
  ['channels', true],
  ['members', true],
  ['roles', true],
  ['emojis', true],
  ['stickers', true],
  ['voiceStates', true],
  ['presences', true],
  ['stageInstances', true],
  ['overwrites', true],
  ['messages', true],
  ['bans', true],
];

async function cacheStats(ctx: ModeContext): Promise<ModeOutput> {
  const cache = ctx.client.cache as unknown as Record<string, Resource | undefined> & {
    adapter?: { constructor?: { name?: string } };
  };
  const rows: (string | number)[][] = [];
  for (const [name, guildBased] of RESOURCES) {
    const resource = cache[name];
    if (typeof resource?.count !== 'function') continue;
    try {
      const count = await resource.count(guildBased ? '*' : undefined);
      rows.push([name, typeof count === 'number' ? count.toLocaleString('en-US') : '-']);
    } catch {
      rows.push([name, 'error']);
    }
  }
  const adapter = cache.adapter?.constructor?.name ?? 'unknown';
  return {
    output: rows.length ? `${table(['resource', 'cached'], rows)}\n\nAdapter: ${adapter}` : 'The cache is disabled.',
    status: [adapter],
  };
}

interface CommandLike {
  name: string;
  type?: number;
  guildId?: string[];
  __filePath?: string;
}

const TYPES: Record<number, string> = { 1: 'slash', 2: 'user', 3: 'message', 4: 'entry' };

function listCommands(ctx: ModeContext): ModeOutput {
  const values = (ctx.client.commands?.values ?? []) as CommandLike[];
  if (!values.length) return { output: 'No commands are loaded.' };
  const base = process.cwd();
  const rows = values
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((command) => [
      command.name,
      TYPES[command.type ?? 1] ?? String(command.type),
      command.guildId?.length ? `${command.guildId.length} guild${command.guildId.length === 1 ? '' : 's'}` : 'global',
      command.__filePath ? command.__filePath.replace(base, '.').replaceAll('\\', '/') : '-',
    ]);
  return {
    output: table(['name', 'type', 'scope', 'file'], rows),
    status: [`${values.length} command${values.length === 1 ? '' : 's'}`],
  };
}

async function syncCommands(ctx: ModeContext, guildId: string | undefined): Promise<ModeOutput> {
  const upload = (ctx.client as unknown as { uploadCommands?: (options?: object) => Promise<unknown> }).uploadCommands;
  if (typeof upload !== 'function') return { output: 'This client cannot upload commands.', ok: false };
  await upload.call(ctx.client, guildId ? { guildId } : {});
  return { output: guildId ? `Uploaded the commands to guild ${guildId}.` : 'Uploaded the commands to Discord.' };
}

export const dataModes: ByakuModeDefinition[] = [
  {
    name: 'sql',
    description: 'Run a query through your SQL adapter (risky statements ask first)',
    usage: 'sql <query>',
    examples: ['sql select id, name from guilds limit 5'],
    async run(ctx) {
      const adapter = ctx.byaku.options.adapters.sql;
      if (!adapter) return missingAdapter('sql', '{ query: (text) => pool.query(text).then((r) => r.rows) }');
      if (!ctx.input.trim()) return { output: 'Usage: sql <query>', ok: false };
      return rowsOutput(await adapter.query(ctx.input));
    },
  },
  {
    name: 'redis',
    description: 'Run a Redis command through your Redis adapter',
    usage: 'redis <command> [args…]',
    examples: ['redis get guild:123:prefix', 'redis keys session:*'],
    async run(ctx) {
      const adapter = ctx.byaku.options.adapters.redis;
      if (!adapter) return missingAdapter('redis', '{ command: (args) => redis.call(...args) }');
      const args = tokenize(ctx.input);
      if (!args.length) return { output: 'Usage: redis <command> [args…]', ok: false };
      return { value: await adapter.command(args), hasValue: true, status: [args[0]?.toUpperCase() ?? ''] };
    },
  },
  {
    name: 'cache',
    description: 'What the cache holds per resource, or clear it',
    usage: 'cache [clear]',
    examples: ['cache', 'cache clear'],
    rerunnable: true,
    async run(ctx) {
      if (ctx.input.trim() === 'clear') {
        await ctx.client.cache.flush();
        return { output: 'Cleared the cache. It fills again from new gateway events.' };
      }
      return cacheStats(ctx);
    },
  },
  {
    name: 'cmd',
    aliases: ['commands'],
    description: 'List the loaded commands, or upload them to Discord',
    usage: 'cmd [sync [guild id]]',
    examples: ['cmd', 'cmd sync', 'cmd sync 123456789012345678'],
    run(ctx) {
      const [word, guildId] = ctx.input.trim().split(/\s+/);
      if (word === 'sync') return syncCommands(ctx, guildId);
      return listCommands(ctx);
    },
  },
];
