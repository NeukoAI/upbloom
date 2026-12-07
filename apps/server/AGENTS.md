# apps/server

The JSON API and the MCP server, two adapters over the same module code.

- `app.ts`: `createApp(deps)`. Tests build the app with a local key set and call `app.request`.
- `auth.ts`: turns a Supabase token into a `Caller`. Provenance comes from the token: a `client_id` claim means an Agent, so `agent_says`. Never read it from a payload.
- `main.ts`: the process entry. `config.ts` is the only place that reads the environment.
- `lib/write.ts`: `once()`, which every write goes through. It keys the write by actor and op key and writes its `activity_log` entries, one group, in the same transaction. Also the refusals (`NotFound`, `Conflict`, `Forbidden`) that both adapters turn into errors.
- `lib/plan.ts`: To-dos and Completions. `lib/goals.ts`: Goals and Habits, the cap, and swaps.
- `lib/http.ts` and `lib/mcp.ts`: routes and tools. Shapes come from `@upbloom/contract/api`. Add a route or tool there first.
- Each MCP request gets a fresh `McpServer` bound to its caller. No session state.
