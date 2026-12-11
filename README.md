<div align="center">

# 👁️ Byaku

**An owner-only developer console for [Seyfert](https://seyfert.dev) Discord bots.**<br>
Run code, explore objects and stream a shell from Discord, in plain messages with buttons.

[![npm](https://img.shields.io/npm/v/byaku?color=cb3837&logo=npm)](https://www.npmjs.com/package/byaku)
[![CI](https://github.com/kirawth/byaku/actions/workflows/ci.yml/badge.svg)](https://github.com/kirawth/byaku/actions/workflows/ci.yml)
[![Node](https://img.shields.io/node/v/byaku?color=339933&logo=node.js&logoColor=white)](https://nodejs.org)
[![Seyfert](https://img.shields.io/badge/seyfert-5.2%2B-5865f2)](https://seyfert.dev)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

[Quick start](#quick-start) · [Modes](#modes) · [Buttons](#buttons) · [Options](#options) ·
[Custom modes](#custom-modes) · [Safety](#safety) · [FAQ](#faq)

</div>

> _Byaku_ (白) comes from the Byakugan (白眼) in _Naruto_, the eye that sees through walls and chakra in every
> direction, which is what a console into a running bot should do. It follows the idea of
> [jishaku](https://github.com/scarletcafe/jishaku) and [Dokdo](https://github.com/wonderlandpark/dokdo), written from
> scratch for Seyfert. It's a fan reference, not affiliated with the series.

## ✨ Why Byaku

|                           |                                                                                                   |
| ------------------------- | ------------------------------------------------------------------------------------------------- |
| 🔎 **Object explorer**    | Pick a key from a menu to walk into any result (`client › cache › guilds`), then go back or home. |
| 🧠 **It remembers**       | Your `const`, functions and classes stay between runs, with `_` and `$1…$10` for earlier results. |
| 🖥️ **A real live shell**  | Output streams into the message. ⏹️ Kill stops the command and everything it started.             |
| 🎛️ **Buttons everywhere** | Pages, re-run, edit and run, diff with the last run, send as file, keep, delete.                  |
| 🛡️ **Safe by default**    | Owners only, secrets hidden in every encoding, a confirm step for risky input, an audit log hook. |
| 🧩 **Made for Seyfert**   | `Client` or `WorkerManager`, yunaforseyfert, the plugin system, or file loaders. Your choice.     |

<a id="quick-start"></a>

## 🚀 Quick start

**1. Install**

```bash
npm i byaku
```

**2. Add two lines to your bot**

```ts
import { Byaku } from 'byaku';

await new Byaku(client, { owners: ['YOUR_USER_ID'] }).install();
```

When using file-loaded commands, call `install()` after `client.start()` so loading doesn't replace `/byaku`.
The plugin setup shown below installs Byaku automatically during startup.

The application owner (or every member of the owning team) is allowed automatically; `owners` adds more accounts.

To reserve triggers against your bot's own `by`/`byaku` commands or a loaded `ByakuCommand`, also add the
[explicit command-router hook](#prefix-routing). `install()` leaves your prefix function and command handler
untouched; it no longer installs that routing guard automatically.

**3. Type in Discord** (with your bot's prefix, here `?`)

| You type                          | You get                                                       |
| --------------------------------- | ------------------------------------------------------------- |
| `?by`                             | 📊 A summary: versions, memory, shards, cache, event-loop lag |
| `?by 1 + 1`                       | `2`, with buttons to re-run, edit and explore                 |
| `?by client.cache.guilds.count()` | Any JavaScript, with top-level `await`                        |
| `?by sh git status`               | 🖥️ Live shell output with a Kill button                       |
| `?by help`                        | Every mode                                                    |

`?byaku` works too, and so does a mention: `@YourBot by 1 + 1`.

> [!TIP]
> A complete bot (about 20 lines) is in [`examples/basic-bot`](examples/basic-bot).

Requires Node.js 20+ and Seyfert 5.2+ (6 recommended: `reload` and `mw` need it). For the `ts` mode, also install `sucrase`.

<a id="modes"></a>

## 📚 Modes

Type `<trigger> <mode> <code or arguments>`. Text without a known mode runs as JavaScript.

#### 🟨 Eval

| Mode                | What it does                                               | Example                               |
| ------------------- | ---------------------------------------------------------- | ------------------------------------- |
| `js` · `eval` · `e` | JavaScript: an expression or statements, `await`, `return` | `?by e await client.guilds.fetch(id)` |
| `ts`                | TypeScript (needs `sucrase`); `--emit` shows the output    | `?by ts const n: number = 2; n * 2`   |
| `jsi`               | Type, class, size, prototype chain and keys of a value     | `?by jsi client.gateway`              |
| `retain` · `reset`  | Keep your variables between runs (on/off), or forget them  | `?by retain off`                      |

Inside eval you have `client`, `ctx`, `message`, `cache`, `rest`, `byaku`, `require`, `_`, `$1…$10` and anything you
pass in `scope`.

#### 🖥️ Shell

| Mode                         | What it does                                           | Example                    |
| ---------------------------- | ------------------------------------------------------ | -------------------------- |
| `sh` · `exec` · `bash` · `$` | Live shell with Kill and input (PowerShell on Windows) | `?by $ npm ls --depth=0`   |
| `git`                        | Shortcut for `sh git …`                                | `?by git log --oneline -5` |

#### 📁 Files and the web

| Mode                      | What it does                                                       | Example                                |
| ------------------------- | ------------------------------------------------------------------ | -------------------------------------- |
| `cat` · `ls`              | A file (or `:from-to` lines, or `#L12-L40`), or a folder           | `?by cat src/index.ts:1-40`            |
| `source` · `src`          | The file a bot command was loaded from                             | `?by source config set`                |
| `curl` · `http` · `fetch` | Fetch a URL: status, JSON formatted; `--headers`, `--head`, a body | `?by curl discord.com/api/v10/gateway` |

#### 🗄️ Data

| Mode    | What it does                                                    | Example                        |
| ------- | --------------------------------------------------------------- | ------------------------------ |
| `sql`   | A query through your SQL adapter; rows as a table               | `?by sql select * from users`  |
| `redis` | A command through your Redis adapter                            | `?by redis get guild:1:prefix` |
| `cache` | What the cache holds per resource; `cache clear` empties it     | `?by cache`                    |
| `cmd`   | The loaded commands; `cmd sync [guild]` uploads them to Discord | `?by cmd sync`                 |

`sql` and `redis` use the adapters in `advanced.adapters` (see [Advanced options](#options)). Risky input asks
first: `DROP`/`TRUNCATE`, `DELETE` or `UPDATE` without `WHERE`, `FLUSHALL`, `cache clear` and `cmd sync`.

#### 🌐 Bot and workers

| Mode     | What it does                                                   | Example                                      |
| -------- | -------------------------------------------------------------- | -------------------------------------------- |
| _(none)_ | Versions, uptime, memory, shards, cache, event-loop lag        | `?by`                                        |
| `shards` | Workers or shards with ping and memory                         | `?by shards`                                 |
| `shard`  | JavaScript on one worker                                       | `?by shard 1 js client.cache.guilds.count()` |
| `all`    | JavaScript on every worker, merged (10 s limit per worker)     | `?by all js process.memoryUsage().rss`       |
| `reload` | Load all bot code again without going offline ([how](#reload)) | `?by reload`                                 |
| `help`   | Every mode, or one in detail                                   | `?by help sh`                                |

#### 📡 Live views (with `byakuPlugin()`)

| Mode                 | What it does                                                                  | Example                     |
| -------------------- | ----------------------------------------------------------------------------- | --------------------------- |
| `rest`               | Recent Discord API calls with status and time; `live`, `--errors`             | `?by rest live`             |
| `events` · `tail`    | Gateway events as they arrive, by name or `--guild=id`; counts at the end     | `?by events MESSAGE_CREATE` |
| `middlewares` · `mw` | Calls, `next()`/`stop()` outcomes, errors and time per middleware (Seyfert 6) | `?by mw`                    |

These read Seyfert's REST, gateway and middleware hooks, which only the plugin can reach. Live views have ⏸️ Pause
and ⏹️ Stop.

#### 🚩 Flags

Flags go **before** the code, so flags inside your code are never touched.

| Flag        | Effect                                                                         |
| ----------- | ------------------------------------------------------------------------------ |
| `--depth=N` | Inspect depth 0–6 for the result (you can also change it with the menu)        |
| `--yes`     | Skip the confirm step for risky input                                          |
| `--unsafe`  | Show `client.token` or `process.env` instead of a placeholder (still redacted) |
| `--emit`    | `ts` only: show the compiled JavaScript instead of running it                  |

> [!NOTE]
> Coming next: `logs`, `ping`, `su`, `in`, `sudo`, `debug`, `repeat`, `perms`, `tasks`, `watch`, `top`, `heap`,
> `prof`, `bench`, `history`, `snippets`.

<a id="buttons"></a>

## 🎛️ Buttons and menus

Every result comes with controls. Only the owner who ran it can use them; anyone else gets a private "no".

| Control             | What it does                                                             |
| ------------------- | ------------------------------------------------------------------------ |
| ⏮️ ◀️ `2 / 9` ▶️ ⏭️ | Turn pages; the counter opens "Go to page"                               |
| 🔁                  | Run the same input again in the same message                             |
| ✏️                  | Edit the code in a form and run it                                       |
| 🔀 Diff             | What changed since the previous run                                      |
| 📄 · 📋             | Send the output as a file · as raw text you can copy                     |
| 📌                  | Keep the session (it won't expire after 15 minutes)                      |
| ⏹️ · 🗑️             | Remove the controls · delete the reply and your message                  |
| 🔎 menu             | Object explorer: open a key; ⬅️ goes back, 🏠 goes to the top            |
| Depth menu          | Depth 0–6, and 👁️ show hidden keys and getters                           |
| ⏹️ Kill · 📝        | Live shell: stop the command and its children · send a line to its input |
| ✅ · ✖️             | Confirm or cancel risky input                                            |

**Edit your message** within 5 minutes and Byaku re-runs it into the same reply. **Delete your message** and the
reply goes with it.

<a id="options"></a>

## ⚙️ Options

```ts
new Byaku(client, {
  owners: ['123456789012345678'],
  prefixes: ['?dev'],
  secrets: [process.env.DATABASE_URL],
  scope: { db, redis },
  audit: (entry) => logger.info(entry),
  modes: [uptime],
  slash: true,
});
```

| Option     | Type                               | Default | What it does                                                                   |
| ---------- | ---------------------------------- | ------- | ------------------------------------------------------------------------------ |
| `owners`   | `string[]`                         | `[]`    | User IDs allowed besides the application owner and team                        |
| `prefixes` | `string[]`                         | `[]`    | Extra triggers; `<bot prefix>byaku`, `<bot prefix>by` and mentions always work |
| `secrets`  | `(string \| undefined)[]`          | `[]`    | Values never shown; the bot token is always hidden                             |
| `scope`    | `Record<string, unknown>`          | `{}`    | Extra variables for eval                                                       |
| `audit`    | `(entry: AuditEntry) => unknown`   | —       | Called for every run, button press and refusal                                 |
| `modes`    | `ByakuMode[]`                      | `[]`    | Your own modes (see below)                                                     |
| `slash`    | `boolean \| { guilds?: string[] }` | `false` | Adds the owner-only `/byaku` command with a code form and file upload          |

<details>
<summary><b>Audit entries</b></summary>

<br>

`audit` gets one `AuditEntry` per run, button press and refusal: who, where, which mode, the outcome and how long
it took, never the code itself. Some runs add `details` about what they did. A reload, for example:

```ts
{
  at: 1763560000000,
  action: 'run',
  mode: 'reload',
  userId: '123456789012345678',
  channelId: '987654321098765432',
  sessionId: 'f3k9a2b7c1',
  outcome: 'error', // a worker failed
  durationMs: 41200,
  codeLength: 0,
  details: { kind: 'hot', workers: 3, reloaded: 2, failed: 1, skipped: 0, docker: false },
}
```

`reload files` adds `{ kind: 'files', files, failed, skipped }`. Your own modes can return `details` too
(`{ output, details: { rows: 12 } }`); string values are redacted like the rest of the entry.

</details>

<details>
<summary><b>Advanced options</b> (rarely needed)</summary>

<br>

```ts
new Byaku(client, {
  advanced: {
    enabled: process.env.BYAKU !== 'off', // default true
    includeAppOwners: true, // allow the application owner / team members
    prefixGuard: true, // reserve triggers through your command-router hook (see FAQ)
    timeouts: { session: '15m', shell: '5m', editRerun: '5m' },
    limits: { pageSize: 1850, catBytes: 1_048_576, curlBytes: 2_097_152 },
    shell: { command: 'pwsh', cwd: '/srv/bot', env: { NODE_ENV: 'production' } },
    store: mySessionStore, // keep sessions somewhere other than memory
    adapters: { sql, redis }, // for the sql and redis modes
    transpile: (code) => code, // replace sucrase for the ts mode
    confirm: [{ pattern: /deploy/, reason: 'deploys the bot' }], // more input that asks first
  },
});
```

A wrong or unknown option throws one `ByakuError` (`code: 'INVALID_OPTION'`) that names it, for example
`Unknown option "advanced.enable". Known options here: enabled, includeAppOwners, …`.

</details>

<details>
<summary><b>Other ways to set it up</b>: plugin, file loaders, your own message router</summary>

<br>

**As a Seyfert plugin**, with `client.byaku` typed:

```ts
import { Client, definePlugins } from 'seyfert';
import { byakuPlugin } from 'byaku/plugin';

const plugins = definePlugins(byakuPlugin({ owners: ['123456789012345678'] }));
declare module 'seyfert' {
  interface SeyfertRegistry {
    plugins: typeof plugins;
  }
}
const client = new Client({ plugins });
```

The plugin contributes buttons and modals through Seyfert's lifecycle: `client.close()` removes them, and
`client.start()` restores them. Calling `client.byaku.uninstall()` stops its work and deactivates its handlers;
`install()` reactivates them without adding duplicates.

Manual installation uses Seyfert 5.2.0's public collector `stop` callback. If no packet has reached the collector
before `uninstall()`, it removes itself on the next packet without handling it. Manually registered component
and slash handlers stay attached but inactive, because 5.2.0 has no public removal API for them. Reuse the same
Byaku instance when reinstalling; use the plugin when framework-owned removal is needed. Each instance handles
its own session controls. Keep a single `/byaku` command source per client.

**With Seyfert's file loaders**, export one class per file. All files must share the same `byaku` instance
from a module outside your loader directories:

```ts
// src/byaku.ts (client.ts exports your shared client without starting it)
import { Byaku, createByakuClasses } from 'byaku';
import { client } from './client';

export const byaku = new Byaku(client, { owners: ['123456789012345678'] });
export const classes = createByakuClasses(byaku);
```

```ts
// src/components/byaku-buttons.ts
import { classes } from '../byaku';
export default classes.ByakuButtons;
```

```ts
// src/components/byaku-selects.ts
import { classes } from '../byaku';
export default classes.ByakuSelects;
```

```ts
// src/components/byaku-modal.ts
import { classes } from '../byaku';
export default classes.ByakuModal;
```

Optionally add the command in your commands directory:

```ts
// src/commands/byaku.ts
import { classes } from '../byaku';
export default classes.ByakuCommand;
```

Configure Seyfert's component and command locations to load these files. After `await client.start()`, call
`await byaku.install()` to enable message triggers and sessions; upload commands separately if using `/byaku`.
Keep startup in a separate entry module so importing the shared client or Byaku instance does not start the bot.

`ByakuComponents` and `ByakuModals` remain arrays of constructors for direct
`client.components.set([...classes.ByakuComponents, ...classes.ByakuModals])` registration. Do not default-export
these arrays from loader files: Seyfert 5.2.0 expects a single class per component file and silently ignores arrays.

**If you route messages yourself**, call `await byaku.handleMessage(message)`; it resolves to `true` when the
message was for Byaku.

</details>

<a id="prefix-routing"></a>

### Explicit prefix routing (Seyfert 5.2.0)

**Migration:** installing Byaku previously replaced `client.options.commands.prefix` to reserve its triggers.
It now leaves that function and `client.handleCommand` unchanged. Bots with a colliding command or a loaded
`ByakuCommand` must add this hook to retain the previous single-execution behavior. Bots without such commands
can continue using `install()` alone.

Before:

```ts
const byaku = new Byaku(client, { owners: ['YOUR_USER_ID'] });
await byaku.install(); // also reserved triggers automatically
```

After, for the default Seyfert command handler:

```ts
import { Client } from 'seyfert';
import { HandleCommand } from 'seyfert/lib/commands/handle.js';
import { Byaku } from 'byaku';

const client = new Client({ commands: { prefix: () => ['?'] } });
const byaku = new Byaku(client, { owners: ['YOUR_USER_ID'] });

class BotCommands extends HandleCommand {
  override async message(raw: Parameters<HandleCommand['message']>[0], shardId: number) {
    if (await byaku.shouldSkipMessageCommand(raw)) return;
    return super.message(raw, shardId);
  }
}

client.setServices({ handleCommand: BotCommands }); // explicit bot configuration, before startup
await client.start();
await byaku.install();
```

For `byakuPlugin()`, use `client.byaku.shouldSkipMessageCommand(raw)` in that same method, configure the
service before `client.start()`, and let the plugin install Byaku. Do not add a second Byaku instance.

**If you already have a custom handler, add the conditional inside its existing `message()` method, before
its parser or `super.message()` call.** Keep its existing bookkeeping before/after that conditional. Do not
replace the service with the default example. For example, a handler that counts incoming and finished packets
retains both operations:

```ts
override async message(raw: Parameters<HandleCommand['message']>[0], shardId: number) {
  this.received++;
  try {
    if (await byaku.shouldSkipMessageCommand(raw)) return;
    return await super.message(raw, shardId);
  } finally {
    this.completed++;
  }
}
```

The hook only returns a routing decision; Byaku's installed gateway listener runs the original code, including
quotes and flags. It returns `false` for disabled/uninstalled instances and when `advanced.prefixGuard` is
`false`. Normal commands continue through your handler. No raw or message events, cache updates or collectors
are cancelled, and long evaluations do not block gateway dispatch. With yunaforseyfert, configure the handler
before startup so Yuna can attach its parser/resolver to that same instance.

Seyfert 5.2.0 has no public command-only interception hook. A gateway veto also drops events and collectors;
command observers cannot cancel execution. Context scopes can stop execution only after argument parsing,
which may already fetch users/channels/roles or fail in a custom parser. This is why an explicit integration
before parsing is required. A custom handler that cannot accept this conditional needs a framework extension;
Byaku cannot provide automatic collision isolation for it without changing its service or prefix function.

When the guard is explicitly disabled and a `ByakuCommand` is loaded, the collector yields only messages that
the current prefix and command resolver route to that handler, avoiding a second execution. That path still
uses the bot's argument parser; keep the guard enabled and integrate the hook to bypass it for raw code.

<a id="custom-modes"></a>

## 🧩 Custom modes

```ts
import { defineMode } from 'byaku';

export const uptime = defineMode({
  name: 'uptime',
  aliases: ['up'],
  description: 'How long the bot has been running',
  run: () => `${process.uptime().toFixed(0)} s`,
});

new Byaku(client, { owners, modes: [uptime] }); // then: ?by uptime
```

`run(ctx)` gets the input, flags, client, session, an eval `scope()`, `redact()` and `live()` for streaming output.
Return a string or an object:

| Return             | Shown as                                     |
| ------------------ | -------------------------------------------- |
| `'text'`           | A code block, with pages and all the buttons |
| `{ output, lang }` | A code block in that language                |
| `{ text }`         | A plain message (like the summary)           |
| `{ value }`        | An inspected value with the object explorer  |
| `{ ok: false }`    | ❌ instead of ✅ in the status line          |

<a id="safety"></a>

## 🛡️ Safety

- 👤 **Owners only.** User IDs from `owners`, plus the application owner or team. Server roles and Administrator
  never count. Everyone else gets no reply at all, and a `denied` audit entry.
- 🙈 **Secrets never leave.** The bot token and your `secrets` are hidden in output, files, errors, live streams and
  audit entries, including URL-encoded, base64, hex and JSON-escaped forms, the parts of a Discord token, and a
  secret split across two chunks of shell output. Environment variables named like `TOKEN`, `SECRET` or `PASSWORD`
  are hidden too.
- ⚠️ **Risky input asks first:** `rm -rf`, `process.exit`, `client.close`, `DROP TABLE` and more show ✅ Confirm /
  ✖️ Cancel. `--yes` skips it.
- 📝 **Plain messages.** Every reply is sent with `flags: 0`, no embeds and no mentions, so helpers that turn a
  bot's replies into embeds or Components V2 leave Byaku alone.
- 🧯 **Never crashes the bot.** Errors are caught, redacted and shown in the reply.

To report a vulnerability, see [SECURITY.md](SECURITY.md).

<a id="faq"></a>

## ❓ FAQ

<details>
<summary><b>The bot doesn't reply to <code>?by</code></b></summary>

<br>

- Turn on the **Message Content** intent in the Developer Portal and in your intents; without it the bot can't read
  the message. A mention (`@YourBot by 1 + 1`) and `/byaku` work without it.
- Check that you're an owner: your ID is in `owners`, or you own the application (or are on its team).
- Byaku stays silent for everyone else on purpose. Pass `audit` to see `denied` entries.

</details>

<details>
<summary><b>My bot has its own <code>by</code> command</b></summary>

<br>

`advanced.prefixGuard` still defaults to `true`, but now controls the explicit
[`shouldSkipMessageCommand()` hook](#prefix-routing). Call it before your command handler parses the message.
It reserves Byaku triggers while leaving your prefix function, other commands and gateway events intact.
Setting it to `false` lets a bot's own command run alongside Byaku, as before.

</details>

<details>
<summary><b>The buttons don't respond</b></summary>

<br>

Seyfert runs a bot's global middlewares for every component, Byaku's included. If one of them stops the request (a
blacklist, a guild-only check), let custom ids that start with `by1:` through.

</details>

<details>
<summary><b>The <code>ts</code> mode says it needs sucrase</b></summary>

<br>

Install it next to Byaku: `npm i sucrase`. It is loaded only the first time you use `ts`.

</details>

<details>
<summary><b>TypeScript errors inside <code>node_modules/seyfert</code></b></summary>

<br>

Seyfert's own type declarations have a few errors on TypeScript 5.x. Set `"skipLibCheck": true`; Byaku's types
are fine with TypeScript 5.4 and later.

</details>

<details>
<summary><b>Does it work with <code>WorkerManager</code>?</b></summary>

<br>

Yes. Each worker runs its own Byaku, and a button press arrives on the same worker as the message that created it.
`shards`, `shard <id> js …` and `all js …` reach the other workers. Pass `advanced.store` to keep sessions outside
memory. Replies from `/byaku` are private and can be edited for 15 minutes, the lifetime of a Discord interaction.

</details>

<details>
<summary><b>Can I reload the bot without restarting it?</b></summary>

<br>

<a id="reload"></a>

Yes, when the bot runs on Seyfert 6 or newer with the `WorkerManager`. `?by reload` replaces the workers one at a time: each new worker
starts in a fresh process, so it loads **every file again** (commands, events, services, helpers), connects its
shards and fills its cache while the old worker keeps answering. Then they switch, and the old worker finishes its
running work and exits. The bot never goes offline.

| You type                  | What happens                                                          |
| ------------------------- | --------------------------------------------------------------------- |
| `?by reload`              | Every worker, the one you typed in last                               |
| `?by reload 0 2`          | Only workers 0 and 2                                                  |
| `?by reload --continue`   | Keep going after a worker fails (it stops at the first one otherwise) |
| `?by reload --timeout=2m` | Give each new worker more time to get ready (Seyfert's default: 60 s) |
| `?by reload --drain=30s`  | Let the old worker finish its work for longer (default 10 s)          |
| `?by reload files`        | Only load Seyfert's command, component, event and lang files again    |

If a new worker fails to start (a syntax error, a crash, not ready in time), it is stopped and the old one keeps
running, so a broken update can't take the bot down. A few events right at the switch may arrive twice or not at
all. Seyfert's `resumeSession` option avoids that for one-shard workers with a shared cache: call
`manager.hotReload({ resumeSession: true })` from your manager file for it.

Not reloaded: the manager file itself, and anything kept in a worker's memory (cooldowns, collectors, eval
variables).

The worker you typed `?by reload` in is replaced too (last, by default). It normally gets the result before it
drains and finishes the message itself. With a shared session store (`advanced.store`, for example Redis), its
replacement also watches for that reload: if the old worker didn't get to finish the message, the new one edits it
with "✅ Reload finished · worker N took over" once it takes over.

**With Docker**, a hot reload loads the code that is already in the container's image, so it helps when files
change inside the running container (a mounted volume, or a build run in it). To deploy a new version, rebuild the
image and recreate the container (`docker compose up -d --build`). Byaku notices when it runs in a container and
adjusts its hints: after updating Seyfert, it asks you to rebuild and recreate instead of restarting the bot.

`?by reload` checks the setup first. If the installed Seyfert is too old, it shows the version it found and the
update command for your package manager (`pnpm add seyfert@latest`, `npm install seyfert@latest`, …); after updating,
restart the bot once so the manager process runs the new Seyfert too. If the bot runs on a single `Client`, it says
that hot reload needs the `WorkerManager`. If the manager never answers (it still runs an old Seyfert), the reload
stops after 15 seconds and says so. `?by reload files` works on any setup.

`?by reload files` lists every file it could not load again, with the error; those files keep their previous
version. That report needs Seyfert 6 or newer. Seyfert 5 reloads without your handler's
`onFile`, which drops files that export several classes, so on those Byaku skips a handler with a custom `onFile`
(`--force` runs it anyway) and reports any file the reload dropped.

</details>

## 🆚 jishaku and Dokdo

|                                  | jishaku | Dokdo |            Byaku             |
| -------------------------------- | :-----: | :---: | :--------------------------: |
| Eval with an inspector           |   ✅    |  ✅   |              ✅              |
| Variables kept between runs      |   ✅    |  ➖   |         ✅ per owner         |
| Object explorer with a menu      |   ➖    |  ➖   |              ✅              |
| TypeScript eval                  |   ➖    |  ➖   |              ✅              |
| Live shell output                |   ✅    |  ➖   |              ✅              |
| Kill stops child processes too   |   ➖    |  ➖   |              ✅              |
| Shell input from Discord         |   ➖    |  ➖   |              ✅              |
| Run code on every shard / worker |   ➖    |  ✅   | ✅ with a timeout per worker |
| Re-run by editing your message   |   ✅    |  ➖   |        ✅ with a diff        |
| Secrets hidden in every encoding |   ➖    |  ➖   |              ✅              |
| Confirm step for risky input     |   ➖    |  ➖   |              ✅              |
| Audit log hook                   |   ➖    |  ➖   |              ✅              |
| Slash command with a code form   |   ➖    |  ➖   |              ✅              |
| `cat`, `curl`, `source`          |   ✅    | some  |              ✅              |
| Live REST and gateway views      |   ➖    |  ➖   |              ✅              |
| Per-middleware statistics        |   ➖    |  ➖   |              ✅              |
| `debug`, `su`, `in`, …           |   ✅    | some  |         coming next          |

## 🤝 Contributing

Bug reports and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) for the setup and the project
layout, and please follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## 📄 License

[MIT](LICENSE) © Hasibur Rahman ([@kirawth](https://github.com/kirawth) · [h4sib.pro](https://h4sib.pro))
