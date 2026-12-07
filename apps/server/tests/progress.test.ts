import { randomUUID } from "node:crypto";
import { Changes } from "@upbloom/contract/changes";
import { Goal, Todo } from "@upbloom/contract/plan";
import { Progress } from "@upbloom/contract/progress";
import { afterAll, describe, expect, it } from "vitest";
import { call, close, opId, runJobs, tokenFor } from "./harness.ts";

afterAll(close);

const day = "2026-12-07";

const send = async (token: string, signals: object[]) => {
  const { status } = await call(token, "POST", "/v1/signals", { op_id: opId(), signals });
  expect(status).toBe(200);
};

const signal = (kind: string, value: number, on = day) => ({
  kind,
  value,
  day: on,
  external_id: `${kind}-${on}`,
});

const progressOn = async (token: string, on = day) => {
  const { json } = await call(token, "GET", `/v1/progress?day=${on}`);
  const progress = Progress.parse(json);
  const area = (name: string) => progress.areas.find((a) => a.area === name);
  return { progress, area };
};

describe("Daily scores", () => {
  it("scores an Area from the person's Signals once the job runs", async () => {
    const token = await tokenFor();
    await send(token, [signal("sleep_minutes", 450), signal("active_minutes", 30)]);
    expect((await progressOn(token)).area("body")?.daily_score).toBeNull();

    await runJobs();
    const { area } = await progressOn(token);
    expect(area("body")).toMatchObject({ daily_score: 100, thin: false });
    expect(area("mind")).toMatchObject({ daily_score: null, thin: true });
  });

  it("spreads a missing Signal's weight across the ones that came in", async () => {
    const token = await tokenFor();
    await send(token, [signal("sleep_minutes", 225)]);
    await runJobs();
    expect((await progressOn(token)).area("body")).toMatchObject({ daily_score: 50, thin: true });
  });

  it("ignores what an Agent says", async () => {
    const sub = randomUUID();
    const agent = await tokenFor({ sub, clientId: "claude" });
    await send(agent, [signal("reading_pages", 40), signal("deep_work_minutes", 120)]);
    await runJobs();
    expect((await progressOn(await tokenFor({ sub }))).area("mind")?.daily_score).toBeNull();
  });

  it("adds 5 for a To-do the person finished", async () => {
    const token = await tokenFor();
    const { json } = await call(token, "POST", "/v1/todos", {
      op_id: opId(),
      title: "Journal",
      area: "spirit",
      day,
    });
    await call(token, "POST", `/v1/todos/${Todo.parse(json).id}/completions`, { op_id: opId() });
    await runJobs();
    expect((await progressOn(token)).area("spirit")?.daily_score).toBe(5);
  });

  it("adds 10 for a Goal finished today", async () => {
    const token = await tokenFor();
    const { json } = await call(token, "POST", "/v1/goals", {
      op_id: opId(),
      title: "Ship the beta",
      area: "work",
      every_day: false,
      minutes: 120,
    });
    await call(token, "POST", `/v1/goals/${Goal.parse(json).id}/actions`, {
      op_id: opId(),
      action: "finish",
    });
    await runJobs();
    const { progress, area } = await progressOn(token, new Date().toISOString().slice(0, 10));
    expect(progress.day).toBe(new Date().toISOString().slice(0, 10));
    expect(area("work")?.daily_score).toBe(10);
  });

  it("gives the same scores when the job runs again", async () => {
    const token = await tokenFor();
    const signals = [signal("sleep_minutes", 400), signal("craft_minutes", 90)];
    await send(token, signals);
    await runJobs();
    const first = await progressOn(token);
    const { cursor } = Changes.parse((await call(token, "GET", "/v1/changes")).json);

    await send(token, signals);
    await runJobs();
    expect((await progressOn(token)).progress).toEqual(first.progress);
    const later = (await call(token, "GET", `/v1/changes?after=${cursor}`)).json;
    expect(Changes.parse(later).stale).toEqual(["progress"]);
  });
});

describe("Windows", () => {
  it("averages the scored days in each Window and turns 90 days into a level score", async () => {
    const token = await tokenFor();
    await send(token, [
      signal("sleep_minutes", 225, "2026-12-01"),
      signal("sleep_minutes", 450, "2026-12-07"),
      signal("sleep_minutes", 0, "2026-10-01"),
    ]);
    await runJobs();
    const body = (await progressOn(token)).area("body");
    expect(body?.windows).toEqual({ days_7: 75, days_30: 75, days_90: 50 });
    expect(body?.level_score).toBe(2.5);
  });

  it("shows another person nothing", async () => {
    const token = await tokenFor();
    await send(token, [signal("sleep_minutes", 450)]);
    await runJobs();
    const { area } = await progressOn(await tokenFor());
    expect(area("body")).toMatchObject({ daily_score: null, level_score: null });
  });
});
