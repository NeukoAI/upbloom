import { z } from "zod";

export const Area = z.enum(["body", "work", "mind", "spirit"]);
export type Area = z.infer<typeof Area>;

export const Provenance = z.enum(["you", "verified", "agent_says"]);
export type Provenance = z.infer<typeof Provenance>;

export const UserId = z.uuid().brand<"UserId">();
export type UserId = z.infer<typeof UserId>;

export const countsTowardScore = (provenance: Provenance): boolean => {
  switch (provenance) {
    case "you":
    case "verified":
      return true;
    case "agent_says":
      return false;
    default: {
      const unhandled: never = provenance;
      return unhandled;
    }
  }
};
