import { randomUUID } from "node:crypto";
import { ErrorBody } from "@upbloom/contract/api";
import { Changes } from "@upbloom/contract/changes";
import { Todo, TodoList } from "@upbloom/contract/plan";
import { afterAll, describe, expect, it } from "vitest";
import { app, call, db, opId, runTwice, tokenFor } from "./harness.ts";

afterAll(() => db.destroy());

const addRun = async (token: string, op = opId()) => {
  const { status, json } = await call(token, "POST", "/v1/todos", {
    op_id: op,
    title: "Run 5k",
    area: "body",
    day: "2026-12-07",
  });
  expect(status).toBe(200);
  return Todo.parse(json);
};

describe("sign-in", () => {
  it("points a caller with no token at the sign-in metadata", async () => {
    const response = await app.request("/v1/todos");
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toContain(
      'resource_metadata="http://upbloom.test/.well-known/oauth-protected-resource"',
    );
    ErrorBody.parse(await response.json());
  });

  it.each([
    ["another audience", { audience: "someone-else" }],
    ["another issuer", { issuer: "http://evil.test/auth/v1" }],
    ["a subject that is not a user id", { sub: "admin" }],
  ])("refuses a token with %s", async (_name, options) => {
    const { status, json } = await call(await tokenFor(options), "GET", "/v1/todos");
    expect(status).toBe(401);
    expect(ErrorBody.parse(json).error.code).toBe("unauthorized");
  });

  it("names the Supabase auth server as the place to sign in", async () => {
    const response = await app.request("/.well-known/oauth-protected-resource");
    expect(await response.json()).toMatchObject({
      resource: "http://upbloom.test/mcp",
      authorization_servers: ["http://auth.test/auth/v1"],
    });
  });
});

describe("To-dos over the JSON API", () => {
  it("adds a To-do as You and lists it on its day", async () => {
    const token = await tokenFor();
    const todo = await addRun(token);
    expect(todo).toMatchObject({ added_by: "you", done: false, completions: [] });
    const { json } = await call(token, "GET", "/v1/todos?day=2026-12-07");
    expect(TodoList.parse(json).todos).toEqual([todo]);
  });

  it("defaults to today in the person's time zone", async () => {
    const token = await tokenFor();
    const { json } = await call(token, "GET", "/v1/todos");
    expect(TodoList.parse(json).day).toBe(new Date().toISOString().slice(0, 10));
  });

  it("answers a retried add with the first To-do", async () => {
    const token = await tokenFor();
    const op = opId();
    await runTwice(() => addRun(token, op));
    const { json } = await call(token, "GET", "/v1/todos?day=2026-12-07");
    expect(TodoList.parse(json).todos).toHaveLength(1);
  });

  it("records one Completion per actor, however often it is sent", async () => {
    const token = await tokenFor();
    const todo = await addRun(token);
    const complete = async () => {
      const { json } = await call(token, "POST", `/v1/todos/${todo.id}/completions`, {
        op_id: opId(),
      });
      return Todo.parse(json);
    };
    const done = await runTwice(complete);
    expect(done.done).toBe(true);
    expect(done.completions).toMatchObject([{ by: "you", actor: "you" }]);
  });

  it("keeps one person's To-dos from another", async () => {
    const todo = await addRun(await tokenFor());
    const stranger = await tokenFor();
    const { status } = await call(stranger, "POST", `/v1/todos/${todo.id}/completions`, {
      op_id: opId(),
    });
    expect(status).toBe(404);
    const { json } = await call(stranger, "GET", "/v1/todos?day=2026-12-07");
    expect(TodoList.parse(json).todos).toEqual([]);
  });

  it("rejects a To-do outside the four Areas", async () => {
    const { status, json } = await call(await tokenFor(), "POST", "/v1/todos", {
      op_id: opId(),
      title: "Ship it",
      area: "career",
    });
    expect(status).toBe(400);
    expect(ErrorBody.parse(json).error.code).toBe("invalid_request");
  });

  it("answers 404 for a To-do that does not exist", async () => {
    const { status } = await call(
      await tokenFor(),
      "POST",
      `/v1/todos/${randomUUID()}/completions`,
      {
        op_id: opId(),
      },
    );
    expect(status).toBe(404);
  });
});

describe("change feed", () => {
  it("names the views each write touched, then nothing once caught up", async () => {
    const token = await tokenFor();
    const todo = await addRun(token);
    await call(token, "POST", `/v1/todos/${todo.id}/completions`, { op_id: opId() });

    const first = Changes.parse((await call(token, "GET", "/v1/changes")).json);
    expect(first.stale).toEqual(["today", "progress"]);

    const caughtUp = Changes.parse(
      (await call(token, "GET", `/v1/changes?after=${first.cursor}`)).json,
    );
    expect(caughtUp).toEqual({ cursor: first.cursor, stale: [] });
  });

  it("shows nothing from another person's writes", async () => {
    await addRun(await tokenFor());
    const { json } = await call(await tokenFor(), "GET", "/v1/changes");
    expect(Changes.parse(json).stale).toEqual([]);
  });
});
