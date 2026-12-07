import type { UserId } from "@upbloom/contract";
import type { Day } from "@upbloom/contract/plan";
import type { Db } from "@upbloom/db";
import type { WorkerUtils } from "graphile-worker";
import { z } from "zod";
import type { GoogleCalendar } from "./google.ts";
import type { Sealer } from "./seal.ts";

export const ScoreJob = z.object({ user_id: z.uuid(), day: z.iso.date() });
export const SyncJob = z.object({ user_id: z.uuid() });

/** One key per job and its target, so writes that land before it runs share one run. */
export const jobKey = (task: string, ...parts: readonly string[]): string =>
  [task, ...parts].join(":");

export interface Queue {
  readonly score: (userId: UserId, days: readonly Day[]) => Promise<void>;
  readonly syncCalendar: (userId: UserId) => Promise<void>;
}

export interface Calendar {
  readonly google: GoogleCalendar;
  readonly sealer: Sealer;
  readonly webhookUrl: string;
}

export interface Store {
  readonly db: Db;
  readonly queue: Queue;
  readonly calendar: Calendar | undefined;
}

export const graphileQueue = (utils: WorkerUtils): Queue => ({
  score: async (userId, days) => {
    for (const day of new Set(days)) {
      await utils.addJob("score", ScoreJob.parse({ user_id: userId, day }), {
        jobKey: jobKey("score", userId, day),
      });
    }
  },
  syncCalendar: async (userId) => {
    await utils.addJob("sync_google_calendar", SyncJob.parse({ user_id: userId }), {
      jobKey: jobKey("sync", userId, "google_calendar"),
    });
  },
});
