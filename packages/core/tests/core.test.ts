import { describe, expect, it } from "vitest";
import { staleViews } from "../changes.ts";
import { dayIn, isDone } from "../plan.ts";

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
