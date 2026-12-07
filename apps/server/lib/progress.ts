import { Area } from "@upbloom/contract";
import { Day } from "@upbloom/contract/plan";
import { Progress } from "@upbloom/contract/progress";
import { daysBefore, levelScore, windowAverage } from "@upbloom/core/progress";
import { asUser } from "@upbloom/db";
import type { Caller } from "../auth.ts";
import type { Store } from "./queue.ts";
import { today } from "./write.ts";

export const getProgress = (store: Store, caller: Caller, day: Day | undefined) =>
  asUser(store.db, caller.claims, async (tx, userId) => {
    const on = day ?? (await today(tx, userId, new Date()));
    const rows = await tx
      .selectFrom("daily_scores")
      .select(["area", "day", "score", "thin"])
      .where("day", ">=", daysBefore(on, 89))
      .where("day", "<=", on)
      .execute();
    return Progress.parse({
      day: on,
      areas: Area.options.map((area) => {
        const mine = rows.filter((r) => r.area === area);
        const scored = mine.flatMap((r) =>
          r.score === null ? [] : [{ day: Day.parse(r.day), score: r.score }],
        );
        const todays = mine.find((r) => r.day === on);
        const [days_7, days_30, days_90] = [7, 30, 90].map((n) => windowAverage(on, n, scored));
        return {
          area,
          daily_score: todays?.score ?? null,
          thin: todays?.thin ?? true,
          windows: { days_7, days_30, days_90 },
          level_score: levelScore(days_90 ?? null),
        };
      }),
    });
  });
