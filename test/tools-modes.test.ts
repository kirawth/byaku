import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { Byaku } from '../src/byaku.js';
import { parseFileRef } from '../src/modes/files.js';
import type { ByakuOptions } from '../src/options.js';
import { ByakuPluginBridge } from '../src/plugin.js';
import { CHANNEL_ID, FakeBot, OWNER_ID } from './helpers.js';

async function setup(options: Omit<ByakuOptions, 'advanced'> & { advanced?: ByakuOptions['advanced'] } = {}) {
  const bot = await FakeBot.create();
  const byaku = new Byaku(bot.client, {
    ...options,
    advanced: { includeAppOwners: false, ...options.advanced },
  });
  await byaku.install();
  return { bot, byaku };
}

/** Runs a Byaku command and returns the reply's content. */
async function run(bot: FakeBot, byaku: Byaku, text: string): Promise<string> {
  await byaku.run({ ownerId: OWNER_ID, channelId: CHANNEL_ID, text, delivery: { kind: 'reply' } });
  return [...bot.messages.values()].at(-1)?.content ?? '';
}

const dir = mkdtempSync(join(tmpdir(), 'byaku-files-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('cat and source', () => {
  beforeAll(() => {
    writeFileSync(join(dir, 'config.json'), '{\n  "a": 1,\n  "b": 2,\n  "c": 3\n}\n');
    writeFileSync(join(dir, 'image.bin'), Buffer.from([0x89, 0x50, 0x00, 0x01]));
    writeFileSync(join(dir, 'big.txt'), 'x'.repeat(5000));
    writeFileSync(join(dir, 'ping.js'), 'export default class Ping {}\n');
  });

  it('reads file references with line ranges', () => {
    expect(parseFileRef('src/a.ts')).toEqual({ path: 'src/a.ts' });
    expect(parseFileRef('src/a.ts:12')).toEqual({ path: 'src/a.ts', from: 12, to: 12 });
    expect(parseFileRef('src/a.ts:40-12')).toEqual({ path: 'src/a.ts', from: 12, to: 40 });
    expect(parseFileRef('src/a.ts#L3-L9')).toEqual({ path: 'src/a.ts', from: 3, to: 9 });
    expect(parseFileRef('C:\\bot\\a.ts:2')).toEqual({ path: 'C:\\bot\\a.ts', from: 2, to: 2 });
  });

  it('shows a file with its language, a range of lines, and a folder', async () => {
    const { bot, byaku } = await setup();
    const whole = await run(bot, byaku, `cat ${join(dir, 'config.json')}`);
    expect(whole).toContain('```json');
    expect(whole).toContain('"c": 3');

    const range = await run(bot, byaku, `cat ${join(dir, 'config.json')}:2-3`);
    expect(range).toContain('"a": 1');
    expect(range).toContain('"b": 2');
    expect(range).not.toContain('"c": 3');
    expect(range).toContain('lines 2-3');

    const folder = await run(bot, byaku, `ls ${dir}`);
    expect(folder).toMatch(/config\.json\s+\d/);
    expect(folder).toContain('entries');
  });

  it('describes binary files, cuts large ones and reports missing ones', async () => {
    const { bot, byaku } = await setup({ advanced: { limits: { catBytes: 1000 } } });
    expect(await run(bot, byaku, `cat ${join(dir, 'image.bin')}`)).toContain('is a binary file');
    expect(await run(bot, byaku, `cat ${join(dir, 'big.txt')}`)).toContain('showing the first 1000 B of 4.9 KB');
    expect(await run(bot, byaku, `cat ${join(dir, 'missing.txt')}`)).toContain('ENOENT');
  });

  it('source shows the file a command came from, or its class', async () => {
    const { bot, byaku } = await setup();
    class Loaded {
      name = 'ping';
      __filePath = join(dir, 'ping.js');
    }
    class Inline {
      name = 'about';
    }
    Object.defineProperty(bot.client.commands, 'values', { value: [new Loaded(), new Inline()], configurable: true });

    expect(await run(bot, byaku, 'source ping')).toContain('export default class Ping');
    const inline = await run(bot, byaku, 'source about');
    expect(inline).toContain('class Inline');
    expect(inline).toContain('not loaded from a file');
    expect(await run(bot, byaku, 'source nope')).toContain('No command named "nope"');
  });
});

describe('curl', () => {
  let server: Server;
  let base = '';
  beforeAll(async () => {
    server = createServer((req, res) => {
      if (req.url === '/json') {
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify({ ok: true, method: req.method }));
      } else if (req.url === '/echo') {
        let body = '';
        req.on('data', (chunk: Buffer) => (body += chunk.toString()));
        req.on('end', () => res.end(`${req.method} ${req.headers['content-type'] ?? ''} ${body}`));
      } else if (req.url === '/big') {
        res.end('y'.repeat(10_000));
      } else {
        res.statusCode = 404;
        res.end('not here');
      }
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

  it('formats JSON, sends bodies, shows errors and cuts large bodies', async () => {
    const { bot, byaku } = await setup({ advanced: { limits: { curlBytes: 1000 } } });
    const json = await run(bot, byaku, `curl ${base}/json`);
    expect(json).toContain('HTTP 200 OK');
    expect(json).toContain('"ok": true');
    expect(json).toContain('```json');

    const echo = await run(bot, byaku, `curl ${base}/echo {"a":1}`);
    expect(echo).toContain('POST application/json {"a":1}');

    const missing = await run(bot, byaku, `curl ${base}/nope`);
    expect(missing).toContain('HTTP 404 Not Found');
    expect(missing).toContain('❌');

    expect(await run(bot, byaku, `curl ${base}/big`)).toContain('body cut at 1000 B');
    expect(await run(bot, byaku, `curl --head ${base}/json`)).toMatch(/content-type: application\/json/);
    expect(await run(bot, byaku, 'curl ftp://example.com')).toContain('only fetches http and https');
  });
});

describe('sql, redis, cache and cmd', () => {
  it('explains how to set up a missing adapter', async () => {
    const { bot, byaku } = await setup();
    expect(await run(bot, byaku, 'sql select 1')).toContain('No sql adapter is set up');
    expect(await run(bot, byaku, 'redis ping')).toContain('No redis adapter is set up');
  });

  it('shows SQL rows as a table and asks before a destructive statement', async () => {
    const query = vi.fn(async (text: string) =>
      text.startsWith('select')
        ? [
            { id: 1, name: 'alpha' },
            { id: 2, name: null },
          ]
        : { changed: 0 },
    );
    const { bot, byaku } = await setup({ advanced: { adapters: { sql: { query } } } });
    const rows = await run(bot, byaku, 'sql select id, name from guilds');
    expect(rows).toMatch(/id\s+name/);
    expect(rows).toContain('alpha');
    expect(rows).toContain('NULL');
    expect(rows).toContain('2 rows');

    const drop = await run(bot, byaku, 'sql drop table guilds');
    expect(drop).toContain('drops or empties data');
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('runs Redis commands with quoted arguments', async () => {
    const command = vi.fn(async (args: string[]) => args.length);
    const { bot, byaku } = await setup({ advanced: { adapters: { redis: { command } } } });
    await run(bot, byaku, 'redis set greeting "hello world"');
    expect(command).toHaveBeenCalledWith(['set', 'greeting', 'hello world']);
  });

  it('counts what the cache holds and lists commands', async () => {
    const { bot, byaku } = await setup();
    const stats = await run(bot, byaku, 'cache');
    expect(stats).toMatch(/guilds\s+\d/);
    expect(stats).toContain('Adapter:');

    Object.defineProperty(bot.client.commands, 'values', {
      value: [
        { name: 'ping', type: 1, __filePath: join(process.cwd(), 'src/commands/ping.ts') },
        { name: 'Report', type: 3, guildId: ['1'] },
      ],
      configurable: true,
    });
    const list = await run(bot, byaku, 'cmd');
    expect(list).toMatch(/ping\s+slash\s+global\s+\.\/src\/commands\/ping\.ts/);
    expect(list).toMatch(/Report\s+message\s+1 guild/);
  });

  it('cmd sync uploads the commands after confirming', async () => {
    const { bot, byaku } = await setup();
    const upload = vi.spyOn(bot.client, 'uploadCommands').mockResolvedValue(undefined as never);
    expect(await run(bot, byaku, 'cmd sync')).toContain('uploads application commands');
    expect(upload).not.toHaveBeenCalled();
    expect(await run(bot, byaku, 'cmd --yes sync 123')).toContain('Uploaded the commands to guild 123');
    expect(upload).toHaveBeenCalledWith({ guildId: '123' });
  });
});

describe('rest, events and middlewares', () => {
  async function withPlugin() {
    const { bot, byaku } = await setup();
    const bridge = new ByakuPluginBridge();
    byaku.plugin = bridge;
    return { bot, byaku, bridge };
  }

  /** Starts a live mode, waits for its first message, then stops it like the Stop button. */
  async function runLive(bot: FakeBot, byaku: Byaku, text: string, during: () => void): Promise<string[]> {
    const done = byaku.run({ ownerId: OWNER_ID, channelId: CHANNEL_ID, text, delivery: { kind: 'reply' } });
    await vi.waitFor(async () => expect((await byaku.sessions.store.list()).some((s) => s.live)).toBe(true));
    during();
    const session = (await byaku.sessions.store.list()).find((s) => s.live);
    await vi.waitFor(() => expect(bot.calls.some((c) => c.method === 'PATCH')).toBe(true), { timeout: 3000 });
    byaku.sessions.live(session!.id).abort.abort(new Error('stopped'));
    await done;
    return [...bot.messages.values()].map((m) => m.content);
  }

  it('explain that they need the plugin', async () => {
    const { bot, byaku } = await setup();
    for (const mode of ['rest', 'events', 'middlewares']) {
      expect(await run(bot, byaku, mode)).toContain('byakuPlugin()');
    }
  });

  it('rest lists recent calls, and only failures with --errors', async () => {
    const { bot, byaku, bridge } = await withPlugin();
    bridge.recordRest({ at: Date.now(), method: 'GET', route: '/users/@me', status: 200, ms: 40 });
    bridge.recordRest({
      at: Date.now(),
      method: 'POST',
      route: '/channels/1/messages',
      status: 429,
      ratelimited: true,
    });
    const all = await run(bot, byaku, 'rest');
    expect(all).toMatch(/GET\s+\/users\/@me\s+200/);
    expect(all).toContain('429 ⚠️');
    expect(all).toContain('2 recent calls · 1 failed or rate limited');

    const errors = await run(bot, byaku, 'rest --errors');
    expect(errors).not.toContain('/users/@me');
    expect(errors).toContain('/channels/1/messages');
  });

  it('rest live updates as calls arrive', async () => {
    const { bot, byaku, bridge } = await withPlugin();
    const contents = await runLive(bot, byaku, 'rest live', () =>
      bridge.recordRest({ at: Date.now(), method: 'PATCH', route: '/guilds/9', status: 200, ms: 12 }),
    );
    expect(contents.at(-1)).toContain('/guilds/9');
  });

  it('events shows matching gateway events live and counts them at the end', async () => {
    const { bot, byaku, bridge } = await withPlugin();
    const dispatch = (t: string, d: object) =>
      bridge.emitDispatch({ t, d, client: bot.client, shardId: 0, op: 0, s: 1 } as never);
    const contents = await runLive(bot, byaku, 'events MESSAGE_CREATE', () => {
      dispatch('MESSAGE_CREATE', { id: '5', channel_id: '7', guild_id: '9', author: { id: '11' } });
      dispatch('TYPING_START', { channel_id: '7' });
      dispatch('MESSAGE_CREATE', { id: '6', channel_id: '7' });
    });
    expect(contents.at(-1)).toMatch(/MESSAGE_CREATE\s+2/);
    expect(contents.at(-1)).not.toContain('TYPING_START');
  });

  it('middlewares reports calls and outcomes, and can be reset', async () => {
    const { bot, byaku, bridge } = await withPlugin();
    expect(await run(bot, byaku, 'middlewares')).toContain('need Seyfert 6');

    bridge.middlewaresTracked = true;
    bridge.recordMiddleware('cooldown', 'beforePermissions', 'next', 2);
    bridge.recordMiddleware('cooldown', 'beforePermissions', 'stop', 8);
    bridge.recordMiddleware('log', 'afterOptions', 'error', 1);
    const table = await run(bot, byaku, 'mw');
    expect(table).toMatch(/cooldown\s+beforePermissions\s+2\s+1\s+1\s+0\s+0/);
    expect(table).toMatch(/log\s+afterOptions\s+1\s+0\s+0\s+0\s+1/);

    expect(await run(bot, byaku, 'mw reset')).toContain('Cleared');
    expect(await run(bot, byaku, 'mw')).toContain('No middleware has run');
  });
});
