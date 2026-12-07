import { randomUUID } from "node:crypto";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { ActivityList, AgentGrant, AgentList, Undone } from "@upbloom/contract/activity";
import { Goal, GoalList, Todo, TodoList } from "@upbloom/contract/plan";
import { Progress } from "@upbloom/contract/progress";
import { afterAll, describe, expect, it } from "vitest";
import { app, call, close, opId, runJobs, runTwice, tokenFor } from "./harness.ts";

afterAll(close);

const day = "2026-12-07";

const person = async () => {
  const sub = randomUUID();
  return { you: await tokenFor({ sub }), agent: await tokenFor({ sub, clientId: "claude" }) };
};

const addTodo = async (token: string, op = opId()) => {
  const { status, json } = await call(token, "POST", "/v1/todos", {
    op_id: op,
    title: "Journal",
    area: "spirit",
    day,
  });
  return { status, todo: Todo.safeParse(json).data };
};

const latestGroup = async (token: string) => {
  const { json } = await call(token, "GET", "/v1/activity");
  return ActivityList.parse(json).entries.find((e) => e.actor !== "upbloom")?.group_id;
};

const undo = (token: string, groupId: string | undefined, op = opId()) =>
  call(token, "POST", "/v1/undo", { op_id: op, group_id: groupId });

const todosOn = async (token: string) =>
  TodoList.parse((await call(token, "GET", `/v1/todos?day=${day}`)).json).todos;

describe("undo", () => {
  it("removes an added To-do, once however often it is sent", async () => {
    const { you } = await person();
    await addTodo(you);
    const group = await latestGroup(you);
    const op = opId();
    const first = await runTwice(async () => Undone.parse((await undo(you, group, op)).json));
    expect(first.undone).toBe(1);
    expect(await todosOn(you)).toEqual([]);
    expect(Undone.parse((await undo(you, group)).json).undone).toBe(0);
  });

  it("withdraws one Completion and keeps the others", async () => {
    const { you, agent } = await person();
    const { todo } = await addTodo(you);
    const complete = (token: string) =>
      call(token, "POST", `/v1/todos/${todo?.id ?? ""}/completions`, { op_id: opId() });
    await complete(agent);
    await complete(you);
    await undo(you, await latestGroup(you));
    const [after] = await todosOn(you);
    expect(after).toMatchObject({ done: true, completions: [{ by: "agent_says" }] });
  });

  it("lowers the score again when a finished To-do is undone", async () => {
    const { you } = await person();
    const { todo } = await addTodo(you);
    await call(you, "POST", `/v1/todos/${todo?.id ?? ""}/completions`, { op_id: opId() });
    await runJobs();
    await undo(you, await latestGroup(you));
    await runJobs();
    const progress = Progress.parse((await call(you, "GET", `/v1/progress?day=${day}`)).json);
    expect(progress.areas.find((a) => a.area === "spirit")?.daily_score).toBeNull();
  });

  it("puts back the Goal a swap deferred", async () => {
    const { you } = await person();
    const add = async (extra: object = {}) =>
      Goal.parse(
        (
          await call(you, "POST", "/v1/goals", {
            op_id: opId(),
            title: "Write",
            area: "work",
            every_day: false,
            minutes: 60,
            ...extra,
          })
        ).json,
      );
    const first = await add();
    await add();
    await add();
    await add({ replace_goal_id: first.id });
    expect(Undone.parse((await undo(you, await latestGroup(you))).json).undone).toBe(2);
    const goals = GoalList.parse((await call(you, "GET", "/v1/goals")).json).goals;
    expect(goals.map((g) => g.status)).toEqual(["active", "active", "active"]);
    expect(goals[0]?.id).toBe(first.id);
  });

  it("lets an Agent undo only its own changes", async () => {
    const { you, agent } = await person();
    await addTodo(you);
    const yours = await latestGroup(you);
    const { status } = await undo(agent, yours);
    expect(status).toBe(403);

    await addTodo(agent);
    expect(Undone.parse((await undo(you, await latestGroup(you))).json).undone).toBe(1);
    expect(await todosOn(you)).toHaveLength(1);
  });

  it("keeps the log append-only and marks what was undone", async () => {
    const { you } = await person();
    await addTodo(you);
    const group = await latestGroup(you);
    await undo(you, group);
    const { entries } = ActivityList.parse((await call(you, "GET", "/v1/activity")).json);
    expect(entries.map((e) => [e.action, e.undone])).toEqual([
      ["undone", false],
      ["todo.added", true],
    ]);
  });

  it("finds nothing in another person's groups", async () => {
    const { you } = await person();
    await addTodo(you);
    const { status } = await undo(await tokenFor(), await latestGroup(you));
    expect(status).toBe(404);
  });

  it("lets an Agent reverse its own MCP call by its key", async () => {
    const { you, agent } = await person();
    const client = new Client({ name: "test-agent", version: "1" });
    await client.connect(
      new StreamableHTTPClientTransport(new URL("http://upbloom.test/mcp"), {
        fetch: async (url, init) => app.request(url, init),
        requestInit: { headers: { authorization: `Bearer ${agent}` } },
      }),
    );
    const key = opId();
    await client.callTool({
      name: "manage_todo",
      arguments: { action: "add", idempotency_key: key, title: "Walk", area: "body", day },
    });
    const result = await client.callTool({
      name: "undo",
      arguments: { idempotency_key: opId(), undo_key: key },
    });
    expect(Undone.parse(result.structuredContent).undone).toBe(1);
    expect(await todosOn(you)).toEqual([]);
  });
});

describe("Agent access", () => {
  it("lists Agents that wrote, with access on by default", async () => {
    const { you, agent } = await person();
    await addTodo(agent);
    const { json } = await call(you, "GET", "/v1/agents");
    expect(AgentList.parse(json).agents).toEqual([
      { agent: "claude", add_todos: true, add_signals: true },
    ]);
  });

  it("refuses an Agent's writes once the person turns them off", async () => {
    const { you, agent } = await person();
    const grant = await call(you, "POST", "/v1/agents/claude/grants", {
      op_id: opId(),
      add_todos: false,
    });
    expect(AgentGrant.parse(grant.json)).toEqual({
      agent: "claude",
      add_todos: false,
      add_signals: true,
    });
    expect((await addTodo(agent)).status).toBe(403);
    const signals = await call(agent, "POST", "/v1/signals", {
      op_id: opId(),
      signals: [{ kind: "reading_pages", value: 10, day, external_id: "r1" }],
    });
    expect(signals.status).toBe(200);
  });

  it("keeps an Agent from changing its own access", async () => {
    const { agent } = await person();
    const { status } = await call(agent, "POST", "/v1/agents/claude/grants", {
      op_id: opId(),
      add_todos: true,
    });
    expect(status).toBe(403);
  });
});
