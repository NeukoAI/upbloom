import { randomUUID } from "node:crypto";
import { ErrorBody } from "@upbloom/contract/api";
import { Changes } from "@upbloom/contract/changes";
import { Goal, GoalList } from "@upbloom/contract/plan";
import { afterAll, describe, expect, it } from "vitest";
import { call, db, opId, runTwice, tokenFor } from "./harness.ts";

afterAll(() => db.destroy());

const goal = { title: "Run a 10k", area: "body", every_day: false, minutes: 45 };
const habit = { title: "Stretch", area: "body", every_day: true, minutes: 10 };

const add = async (token: string, body: object = goal, op = opId()) => {
  const { status, json } = await call(token, "POST", "/v1/goals", { op_id: op, ...body });
  return { status, json, goal: Goal.safeParse(json).data };
};

const act = (token: string, id: string, action: string, extra: object = {}) =>
  call(token, "POST", `/v1/goals/${id}/actions`, { op_id: opId(), action, ...extra });

const addMany = async (token: string, body: object, n: number) => {
  const added: Goal[] = [];
  for (let i = 0; i < n; i++) {
    const { goal: g } = await add(token, body);
    if (g === undefined) throw new Error("add failed");
    added.push(g);
  }
  return added;
};

describe("Goals over the JSON API", () => {
  it("adds an active Goal as You and lists it", async () => {
    const token = await tokenFor();
    const { goal: added } = await add(token);
    expect(added).toMatchObject({ status: "active", habit: false, added_by: "you" });
    const { json } = await call(token, "GET", "/v1/goals");
    expect(GoalList.parse(json).goals).toEqual([added]);
  });

  it("decides what is a Habit from how often and how long", async () => {
    const { goal: added } = await add(await tokenFor(), habit);
    expect(added?.habit).toBe(true);
  });

  it("answers a retried add with the first Goal", async () => {
    const token = await tokenFor();
    const op = opId();
    await runTwice(() => add(token, goal, op));
    const { json } = await call(token, "GET", "/v1/goals");
    expect(GoalList.parse(json).goals).toHaveLength(1);
  });

  it("refuses a fourth active Goal until one is named to defer", async () => {
    const token = await tokenFor();
    const [first] = await addMany(token, goal, 3);
    const full = await add(token);
    expect(full.status).toBe(409);
    expect(ErrorBody.parse(full.json).error.message).toContain("replace_goal_id");

    const swapped = await add(token, { ...goal, replace_goal_id: first?.id });
    expect(swapped.goal?.status).toBe("active");
    const { json } = await call(token, "GET", "/v1/goals?status=deferred");
    expect(GoalList.parse(json).goals.map((g) => g.id)).toEqual([first?.id]);
  });

  it("keeps Habits off the Goal cap, up to 5", async () => {
    const token = await tokenFor();
    await addMany(token, goal, 3);
    await addMany(token, habit, 5);
    expect((await add(token, habit)).status).toBe(409);
  });

  it("finishes, defers and brings back a Goal", async () => {
    const token = await tokenFor();
    const [a, b] = await addMany(token, goal, 2);
    if (a === undefined || b === undefined) throw new Error("add failed");
    expect(Goal.parse((await act(token, a.id, "finish")).json).status).toBe("done");
    expect(Goal.parse((await act(token, b.id, "defer")).json).status).toBe("deferred");
    expect(Goal.parse((await act(token, b.id, "start")).json).status).toBe("active");
    const { status, json } = await act(token, a.id, "start");
    expect(status).toBe(409);
    expect(ErrorBody.parse(json).error.message).toBe("A done Goal cannot start.");
  });

  it("names the Goal views in the change feed", async () => {
    const token = await tokenFor();
    const { goal: added } = await add(token);
    await act(token, added?.id ?? "", "finish");
    const { json } = await call(token, "GET", "/v1/changes");
    expect(Changes.parse(json).stale).toEqual(["today", "progress"]);
  });

  it("keeps one person's Goals from another", async () => {
    const { goal: added } = await add(await tokenFor());
    const stranger = await tokenFor();
    expect((await act(stranger, added?.id ?? "", "finish")).status).toBe(404);
    expect(GoalList.parse((await call(stranger, "GET", "/v1/goals")).json).goals).toEqual([]);
    expect((await act(stranger, randomUUID(), "finish")).status).toBe(404);
  });
});

describe("Goals from an Agent", () => {
  it("arrives as a Suggestion that the person starts, even at the cap", async () => {
    const sub = randomUUID();
    const you = await tokenFor({ sub });
    const agent = await tokenFor({ sub, clientId: "claude" });
    const [first] = await addMany(you, goal, 3);
    const { goal: suggested } = await add(agent, { ...goal, title: "Learn to swim" });
    expect(suggested).toMatchObject({ status: "suggested", added_by: "agent_says" });

    const started = await act(you, suggested?.id ?? "", "start", { replace_goal_id: first?.id });
    expect(Goal.parse(started.json).status).toBe("active");
  });

  it("cannot change a Goal the person has", async () => {
    const sub = randomUUID();
    const { goal: mine } = await add(await tokenFor({ sub }));
    const agent = await tokenFor({ sub, clientId: "claude" });
    const { status, json } = await act(agent, mine?.id ?? "", "drop");
    expect(status).toBe(403);
    expect(ErrorBody.parse(json).error.message).toContain("Only the person");
  });
});
