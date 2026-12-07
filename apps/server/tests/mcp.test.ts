import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { tools } from "@upbloom/contract/api";
import { Goal, GoalList, Todo, TodoList } from "@upbloom/contract/plan";
import { afterAll, describe, expect, it } from "vitest";
import { app, call, db, opId, runTwice, tokenFor } from "./harness.ts";

afterAll(() => db.destroy());

const connect = async (token: string) => {
  const client = new Client({ name: "test-agent", version: "1" });
  await client.connect(
    new StreamableHTTPClientTransport(new URL("http://upbloom.test/mcp"), {
      fetch: async (url, init) => app.request(url, init),
      requestInit: { headers: { authorization: `Bearer ${token}` } },
    }),
  );
  return client;
};

const asAgent = async () => {
  const sub = crypto.randomUUID();
  return {
    you: await tokenFor({ sub }),
    agent: await connect(await tokenFor({ sub, clientId: "claude" })),
  };
};

const manage = async (agent: Client, args: Record<string, unknown>) => {
  const result = await agent.callTool({ name: "manage_todo", arguments: args });
  return { isError: result.isError === true, todo: Todo.safeParse(result.structuredContent) };
};

describe("MCP server", () => {
  it("offers exactly the tools in the contract", async () => {
    const { agent } = await asAgent();
    const listed = await agent.listTools();
    expect(listed.tools.map((tool) => tool.name).sort()).toEqual(Object.keys(tools).sort());
    for (const tool of listed.tools) expect(tool.outputSchema).toBeDefined();
  });

  it("marks an Agent's To-do and Completion as Agent says", async () => {
    const { you, agent } = await asAgent();
    const added = await manage(agent, {
      action: "add",
      idempotency_key: opId(),
      title: "Read 20 pages",
      area: "mind",
      day: "2026-12-07",
    });
    expect(added.todo.data).toMatchObject({ added_by: "agent_says", done: false });

    const done = await manage(agent, {
      action: "complete",
      idempotency_key: opId(),
      todo_id: added.todo.data?.id,
    });
    expect(done.todo.data?.completions).toMatchObject([
      { by: "agent_says", actor: "agent:claude" },
    ]);

    const { json } = await call(you, "GET", "/v1/todos?day=2026-12-07");
    expect(TodoList.parse(json).todos).toEqual([done.todo.data]);
  });

  it("answers a retried call with the first To-do", async () => {
    const { agent } = await asAgent();
    const key = opId();
    const add = () =>
      manage(agent, { action: "add", idempotency_key: key, title: "Call Mom", area: "spirit" });
    const first = await runTwice(add);
    const { structuredContent } = await agent.callTool({ name: "list_todos", arguments: {} });
    expect(TodoList.parse(structuredContent).todos).toEqual([first.todo.data]);
  });

  it("keeps an Agent's keys apart from the person's", async () => {
    const { you, agent } = await asAgent();
    const key = opId();
    const { status } = await call(you, "POST", "/v1/todos", {
      op_id: key,
      title: "Stretch",
      area: "body",
    });
    expect(status).toBe(200);
    const added = await manage(agent, {
      action: "add",
      idempotency_key: key,
      title: "Walk",
      area: "body",
    });
    expect(added.todo.data?.title).toBe("Walk");
  });

  it("tells the Agent what is missing instead of guessing", async () => {
    const { agent } = await asAgent();
    expect(await manage(agent, { action: "complete", idempotency_key: opId() })).toMatchObject({
      isError: true,
    });
    expect(
      await manage(agent, {
        action: "complete",
        idempotency_key: opId(),
        todo_id: crypto.randomUUID(),
      }),
    ).toMatchObject({ isError: true });
  });

  it("turns an Agent's Goal into a Suggestion and refuses its changes", async () => {
    const { agent } = await asAgent();
    const added = await agent.callTool({
      name: "manage_goal",
      arguments: {
        action: "add",
        idempotency_key: opId(),
        title: "Meditate",
        area: "spirit",
        every_day: true,
        minutes: 10,
      },
    });
    const goal = Goal.parse(added.structuredContent);
    expect(goal).toMatchObject({ status: "suggested", habit: true, added_by: "agent_says" });
    const started = await agent.callTool({
      name: "manage_goal",
      arguments: { action: "start", idempotency_key: opId(), goal_id: goal.id },
    });
    expect(started.isError).toBe(true);
    const listed = await agent.callTool({ name: "list_goals", arguments: {} });
    expect(GoalList.parse(listed.structuredContent).goals).toEqual([goal]);
  });

  it("refuses an MCP call with no token", async () => {
    const response = await app.request("/mcp", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    });
    expect(response.status).toBe(401);
  });
});
