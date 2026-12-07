import { describe, expect, it } from "vitest";
import { Area, countsTowardScore, UserId } from "../index.ts";
import { Day, TodoCommand } from "../plan.ts";

describe("contract", () => {
  it("uses glossary words for areas", () => {
    expect(Area.options).toEqual(["body", "work", "mind", "spirit"]);
    expect(Area.safeParse("career").success).toBe(false);
  });

  it("never scores an agent claim", () => {
    expect(countsTowardScore("agent_says")).toBe(false);
    expect(countsTowardScore("verified")).toBe(true);
  });

  it("rejects a user id that is not a uuid", () => {
    expect(UserId.safeParse("user-1").success).toBe(false);
  });
});

describe("To-do commands", () => {
  it("needs a title and an Area to add, and a To-do to complete", () => {
    expect(TodoCommand.safeParse({ action: "add", title: "Run" }).success).toBe(false);
    expect(TodoCommand.safeParse({ action: "add", title: "Run", area: "body" }).success).toBe(true);
    expect(TodoCommand.safeParse({ action: "complete" }).success).toBe(false);
  });

  it("refuses a blank title and a day that does not exist", () => {
    expect(TodoCommand.safeParse({ action: "add", title: "   ", area: "body" }).success).toBe(
      false,
    );
    expect(Day.safeParse("2026-02-30").success).toBe(false);
  });
});
