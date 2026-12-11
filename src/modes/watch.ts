import { formatMs, table, truncate } from '../output.js';
import type { ByakuPluginBridge, RestRecord } from '../plugin.js';
import type { ByakuModeDefinition, ModeContext, ModeOutput } from './index.js';

const NEEDS_PLUGIN: ModeOutput = {
  output: [
    'This mode reads Seyfert’s REST, gateway and middleware hooks, which only the plugin can reach.',
    'Start Byaku with byakuPlugin() instead of new Byaku(...).install():',
    '',
    "  import { byakuPlugin } from 'byaku/plugin';",
    '  const client = new Client({ plugins: definePlugins(byakuPlugin({ owners: [...] })) });',
  ].join('\n'),
  ok: false,
};

/** Resolves once the live view is stopped, killed, times out or its session ends. */
function untilStopped(signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) resolve();
    else signal.addEventListener('abort', () => resolve(), { once: true });
  });
}

function clock(at: number): string {
  return new Date(at).toISOString().slice(11, 23);
}

function ago(at: number, now = Date.now()): string {
  const seconds = Math.max(0, Math.round((now - at) / 1000));
  return seconds < 60
    ? `${seconds}s`
    : seconds < 3600
      ? `${Math.round(seconds / 60)}m`
      : `${Math.round(seconds / 3600)}h`;
}

const failed = (record: RestRecord) => record.ratelimited === true || (record.status ?? 0) >= 400;

function restTable(records: RestRecord[], now = Date.now()): string {
  if (!records.length) return '(no REST calls yet)';
  return table(
    ['ago', 'method', 'route', 'status', 'time'],
    records.map((r) => [
      ago(r.at, now),
      r.method,
      truncate(r.route, 48),
      r.ratelimited ? '429 ⚠️' : String(r.status ?? 'failed'),
      r.ms === undefined ? '-' : formatMs(r.ms),
    ]),
  );
}

function restSummary(bridge: ByakuPluginBridge): string {
  const calls = bridge.rest;
  const errors = calls.filter(failed).length;
  const timed = calls.filter((r) => r.ms !== undefined);
  const avg = timed.length ? timed.reduce((sum, r) => sum + (r.ms ?? 0), 0) / timed.length : undefined;
  return `${calls.length} recent calls · ${errors} failed or rate limited · ${avg === undefined ? '-' : formatMs(avg)} avg`;
}

async function rest(ctx: ModeContext, bridge: ByakuPluginBridge): Promise<ModeOutput> {
  const errorsOnly = ctx.flags.errors === true;
  const pick = () => bridge.rest.filter((r) => !errorsOnly || failed(r)).slice(-20);
  if (ctx.input.trim() !== 'live') {
    return { output: `${restTable(pick())}\n\n${restSummary(bridge)}`, status: [`${bridge.rest.length} calls`] };
  }

  const live = await ctx.live({ kind: 'rest', render: () => `${restTable(pick())}\n\n${restSummary(bridge)}` });
  const stop = bridge.onRest(() => live.update());
  try {
    await untilStopped(live.signal);
  } finally {
    stop();
  }
  return { output: `${restTable(pick())}\n\n${restSummary(bridge)}`, status: ['stopped'] };
}

/** The ids that say what a gateway event is about. */
function describeDispatch(data: unknown): string {
  if (!data || typeof data !== 'object') return '';
  const d = data as Record<string, unknown>;
  const author = (d.author as { id?: string } | undefined)?.id;
  const user =
    (d.user as { id?: string } | undefined)?.id ?? (d.member as { user?: { id?: string } } | undefined)?.user?.id;
  const parts = [
    typeof d.guild_id === 'string' ? `guild ${d.guild_id}` : '',
    typeof d.channel_id === 'string' ? `channel ${d.channel_id}` : '',
    author ? `author ${author}` : user ? `user ${user}` : '',
    typeof d.id === 'string' ? `id ${d.id}` : '',
  ];
  return parts.filter(Boolean).join(' · ');
}

async function events(ctx: ModeContext, bridge: ByakuPluginBridge): Promise<ModeOutput> {
  const names = new Set(
    ctx.input
      .split(/[\s,]+/)
      .filter(Boolean)
      .map((name) => name.toUpperCase()),
  );
  const guild = typeof ctx.flags.guild === 'string' ? ctx.flags.guild : undefined;
  const lines: string[] = [];
  const counts = new Map<string, number>();
  const header = () =>
    `Watching ${names.size ? [...names].join(', ') : 'every event'}${guild ? ` in guild ${guild}` : ''} · ${lines.length ? '' : 'waiting…'}`;
  const render = () => [header(), '', ...lines.slice(-25)].join('\n');

  const live = await ctx.live({ kind: 'events', render });
  const stop = bridge.onDispatch((packet) => {
    if (packet.client !== ctx.client || live.paused) return;
    if (names.size && !names.has(packet.t)) return;
    const data = packet.d as { guild_id?: string } | undefined;
    if (guild && data?.guild_id !== guild) return;
    counts.set(packet.t, (counts.get(packet.t) ?? 0) + 1);
    lines.push(`${clock(Date.now())} #${packet.shardId} ${packet.t}  ${describeDispatch(packet.d)}`.trimEnd());
    if (lines.length > 200) lines.splice(0, lines.length - 200);
    live.update();
  });
  try {
    await untilStopped(live.signal);
  } finally {
    stop();
  }
  const top = [...counts].sort((a, b) => b[1] - a[1]);
  return {
    output: top.length ? table(['event', 'count'], top) : 'No matching events arrived.',
    status: [`${top.reduce((sum, [, n]) => sum + n, 0)} events`],
  };
}

function middlewares(ctx: ModeContext, bridge: ByakuPluginBridge): ModeOutput {
  if (!bridge.middlewaresTracked) {
    return { output: 'Middleware statistics need Seyfert 6 or newer (api.middlewares.wrap).', ok: false };
  }
  if (ctx.input.trim() === 'reset') {
    bridge.middlewares.clear();
    return { output: 'Cleared the middleware statistics.' };
  }
  const stats = [...bridge.middlewares.values()].sort((a, b) => b.totalMs - a.totalMs);
  if (!stats.length) return { output: 'No middleware has run since the bot started (or since the last reset).' };
  return {
    output: table(
      ['middleware', 'stage', 'calls', 'next', 'stop', 'other', 'errors', 'avg', 'max'],
      stats.map((s) => [
        s.name,
        s.stage,
        s.calls,
        s.next,
        s.stopped,
        s.other,
        s.errors,
        formatMs(s.totalMs / s.calls),
        formatMs(s.maxMs),
      ]),
    ),
    status: [`${stats.length} middlewares`],
  };
}

function withPlugin(run: (ctx: ModeContext, bridge: ByakuPluginBridge) => ModeOutput | Promise<ModeOutput>) {
  return (ctx: ModeContext) => (ctx.byaku.plugin ? run(ctx, ctx.byaku.plugin) : NEEDS_PLUGIN);
}

export const watchModes: ByakuModeDefinition[] = [
  {
    name: 'rest',
    description: 'Recent Discord API calls with status and time, or a live view (plugin)',
    usage: 'rest [live] [--errors]',
    examples: ['rest', 'rest live', 'rest --errors'],
    run: withPlugin(rest),
  },
  {
    name: 'events',
    aliases: ['tail'],
    description: 'Watch gateway events live, optionally by name or guild (plugin)',
    usage: 'events [EVENT_NAME …] [--guild=id]',
    examples: ['events', 'events MESSAGE_CREATE MESSAGE_DELETE', 'events --guild=123456789012345678'],
    rerunnable: false,
    run: withPlugin(events),
  },
  {
    name: 'middlewares',
    aliases: ['mw'],
    description: 'Calls, outcomes and time per middleware (plugin, Seyfert 6)',
    usage: 'middlewares [reset]',
    examples: ['middlewares', 'mw reset'],
    run: withPlugin(middlewares),
  },
];
