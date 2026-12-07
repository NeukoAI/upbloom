import { describe, expect, it } from "vitest";
import { Area, countsTowardScore, UserId } from "../index.ts";

describe("contract", () => {
  it("uses glossary words for areas", () => {
    expect(Area.options).toEqual(["body", "work", "mind", "spirit"]);
    expect(Area.safeParse("vocation").success).toBe(false);
  });

  it("never scores an agent claim", () => {
    expect(countsTowardScore("agent_says")).toBe(false);
    expect(countsTowardScore("verified")).toBe(true);
  });

  it("rejects a user id that is not a uuid", () => {
    expect(UserId.safeParse("user-1").success).toBe(false);
  });
});
