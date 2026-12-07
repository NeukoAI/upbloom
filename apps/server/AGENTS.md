# apps/server

The JSON API and the MCP server, two adapters over the same module code.

- `app.ts`: `createApp(deps)`. Tests build the app with a local key set and call `app.request`.
- `auth.ts`: turns a Supabase token into a `Caller`. Provenance comes from the token: a `client_id` claim means an Agent, so `agent_says`. Never read it from a payload.
- `main.ts`: the process entry. `config.ts` is the only place that reads the environment.
- `lib/write.ts`: `once()`, which every write goes through. It keys the write by actor and op key and writes its `activity_log` entries, one group, in the same transaction. Also the refusals (`NotFound`, `Conflict`, `Forbidden`) that both adapters turn into errors.
- `lib/plan.ts`: To-dos and Completions. `lib/goals.ts`: Goals and Habits, the cap, and swaps.
- `lib/ingest.ts`: the one ingest path for Signals. Source and provenance come from the caller.
- `lib/progress.ts`: reads Daily scores and works out the Windows. `lib/queue.ts`: the `Store` every module takes, and the job queue. Writes that move a score return `scoreDays`, and `once()` queues `score:<user>:<day>` after the commit.
- `lib/undo.ts`: the activity list and undo. Undo reverses a whole group with new `undone` entries that point at what they reverse, and `reversalOf` in core says how. `lib/grants.ts`: what each Agent may write. `requireGrant` runs inside every Agent write.
- `worker.ts`: the worker process. `src/worker/` holds its jobs, the only code allowed the admin client. `jobs.ts` is their entry point for `main.ts` and tests.
- `lib/http.ts` and `lib/mcp.ts`: routes and tools. Shapes come from `@upbloom/contract/api`. Add a route or tool there first.
- Each MCP request gets a fresh `McpServer` bound to its caller. No session state.
