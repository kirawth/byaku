---
'byaku': minor
---

Support Seyfert 6 and add new modes.

- Seyfert 6 joins the peer range (`^5.2.0 || ^6.0.0`); Seyfert 5.2 keeps working. `reload` now points to Seyfert 6 when hot reload is missing.
- `cat` / `ls`: show a file, a range of its lines (`file:12-40` or `#L12-L40`) or a folder. `source`: the file a bot command was loaded from.
- `curl`: fetch a URL with its status and size, JSON formatted, with `--headers`, `--head`, `--method` and a body.
- `sql` and `redis` run through the adapters in `advanced.adapters`, with rows shown as a table. `cache` counts what the cache holds per resource (`cache clear` empties it), and `cmd` lists the loaded commands (`cmd sync [guild]` uploads them). Risky input asks first.
- With `byakuPlugin()`: `rest` lists recent Discord API calls (`live`, `--errors`), `events` watches gateway events live by name or guild, and `middlewares` shows calls, `next()`/`stop()` outcomes, errors and time per middleware through Seyfert 6's `api.middlewares.wrap()`.
