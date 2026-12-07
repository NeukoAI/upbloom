import { describe, expect, it } from "vitest";
import { staleViews } from "../changes.ts";
import { nextConnectorState } from "../ingest.ts";
import { dayIn, isDone, isHabit, nextStatus, reversalOf, roomFor } from "../plan.ts";

describe("plan", () => {
  it("is done while any Completion is live", () => {
    expect(isDone([])).toBe(false);
    expect(isDone([{ undoneAt: new Date() }])).toBe(false);
    expect(isDone([{ undoneAt: new Date() }, { undoneAt: null }])).toBe(true);
  });

  it("finds the day in the person's time zone, not UTC", () => {
    const lateEvening = new Date("2026-12-08T03:30:00Z");
    expect(dayIn("America/New_York", lateEvening)).toBe("2026-12-07");
    expect(dayIn("UTC", lateEvening)).toBe("2026-12-08");
    expect(dayIn("Asia/Tokyo", new Date("2026-12-07T16:00:00Z"))).toBe("2026-12-08");
  });
});

describe("changes", () => {
  it("names each view once, however many writes touched it", () => {
    expect(staleViews(["todo.added", "todo.completed", "todo.added"])).toEqual([
      "today",
      "progress",
    ]);
    expect(staleViews([])).toEqual([]);
  });
});

describe("Goals", () => {
  const active = (habit: boolean, n: number) =>
    Array.from({ length: n }, (_, i) => ({ id: `g${String(i)}`, habit }));

  it("counts a daily Goal of 20 minutes or less as a Habit", () => {
    expect(isHabit({ everyDay: true, minutes: 20 })).toBe(true);
    expect(isHabit({ everyDay: true, minutes: 21 })).toBe(false);
    expect(isHabit({ everyDay: false, minutes: 10 })).toBe(false);
  });

  it("holds 3 active Goals and 5 Habits, counted apart", () => {
    expect(roomFor(active(false, 2), false, undefined).ok).toBe(true);
    expect(roomFor(active(false, 3), false, undefined).ok).toBe(false);
    expect(roomFor([...active(false, 3), ...active(true, 4)], true, undefined).ok).toBe(true);
    expect(roomFor(active(true, 5), true, undefined).ok).toBe(false);
  });

  it("makes room only by replacing an active Goal of the same kind", () => {
    expect(roomFor(active(false, 3), false, "g1").ok).toBe(true);
    expect(roomFor(active(false, 3), false, "g9").ok).toBe(false);
    expect(roomFor(active(true, 5), false, "g1").ok).toBe(false);
  });

  it.each([
    ["suggested", "start", "active"],
    ["suggested", "drop", "dropped"],
    ["active", "finish", "done"],
    ["active", "defer", "deferred"],
    ["active", "drop", "dropped"],
    ["deferred", "start", "active"],
    ["deferred", "drop", "dropped"],
  ] as const)("moves a %s Goal on %s to %s", (from, action, to) => {
    expect(nextStatus(from, action)).toBe(to);
  });

  it.each([
    ["suggested", "finish"],
    ["active", "start"],
    ["deferred", "finish"],
    ["done", "start"],
    ["dropped", "start"],
  ] as const)("refuses %s then %s", (from, action) => {
    expect(nextStatus(from, action)).toBeUndefined();
  });
});

describe("undo", () => {
  it("restores a Goal only from the status its change left", () => {
    expect(reversalOf("goal.finished")).toEqual({ kind: "restore_goal", expect: "done" });
    expect(reversalOf("todo.completed").kind).toBe("withdraw_completion");
    expect(reversalOf("undone").kind).toBe("none");
  });
});

describe("Connector states", () => {
  it.each([
    ["connecting", "sync_started", "syncing"],
    ["syncing", "synced", "connected"],
    ["connected", "sync_started", "syncing"],
    ["connected", "sign_in_failed", "needs_sign_in"],
    ["needs_sign_in", "turned_off", "off"],
  ] as const)("moves %s on %s to %s", (from, step, to) => {
    expect(nextConnectorState(from, step)).toBe(to);
  });

  it.each([
    ["needs_sign_in", "sync_started"],
    ["off", "sync_started"],
    ["off", "turned_off"],
  ] as const)("stops retrying: %s ignores %s", (from, step) => {
    expect(nextConnectorState(from, step)).toBeUndefined();
  });
});
