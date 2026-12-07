import { Day } from "@upbloom/contract/plan";

export const isDone = (completions: readonly { undoneAt: Date | null }[]): boolean =>
  completions.some((completion) => completion.undoneAt === null);

export const dayIn = (timeZone: string, at: Date): Day =>
  Day.parse(new Intl.DateTimeFormat("en-CA", { timeZone }).format(at));
