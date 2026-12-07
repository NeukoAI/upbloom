# System diagram

A rendered version lives at https://claude.ai/artifact/MtuWedDeNtdFaxiYaNZ5qt.

```mermaid
flowchart LR
  subgraph clients[Clients]
    ios["iPhone app (SwiftUI)<br/>reads Apple Health, calendars, Reminders<br/>voice transcribed on device"]
    ai["Your AI apps<br/>Claude, ChatGPT, Cursor, Claude Code plugin"]
    coach["Upbloom coach<br/>private repo, paid"]
  end

  subgraph server["Upbloom server (TypeScript, AGPL)"]
    api[JSON API]
    mcp["MCP endpoint<br/>tools plus in-chat widgets"]
    hooks[Webhook receivers]
    worker["Worker<br/>sync, nightly scores, 30-day delete"]
    ingest["One ingest path<br/>tags verified or agent says"]
  end

  db[("Supabase<br/>Postgres with RLS, Auth, Vault")]
  google["Google<br/>Calendar, Gmail"]
  vendors["Vendor MCP servers<br/>Granola, Notion, Linear<br/>we sign in as an MCP client"]
  llm["Inference provider<br/>open model, zero retention"]

  ios <-->|JSON over HTTPS| api
  ai <-->|MCP, pushes are agent says| mcp
  coach <-->|same MCP tools| mcp
  coach -->|prompts| llm
  google -->|push: something changed| hooks
  worker -->|fetch changes| google
  worker -->|read on a schedule: verified| vendors
  server <-->|reads and writes| db
```

## Rules the diagram shows

- Phones and AI apps never talk to the database. Only the server does.
- Health data leaves the phone only to the server. The coach sends it only to a zero-retention provider.
- The paid coach uses the same MCP tools as any user's AI. It has no other access.
- Every source writes through one ingest path. Reads we make are verified. Pushes from AI apps are agent says.
- Where a vendor has an official MCP server, we connect through it.
- Connectors belong to the account, so one Google connection covers the phone and every AI app.
