import { UserId } from "@upbloom/contract";
import { Day } from "@upbloom/contract/plan";
import { createAdminDb } from "@upbloom/db/admin";
import type { TaskList } from "graphile-worker";
import { type Calendar, jobKey, ScoreJob, SyncJob } from "../../lib/queue.ts";
import { scoreDay } from "./score.ts";
import { syncGoogleCalendar } from "./sync.ts";

export const createTasks = (databaseUrl: string, calendar: Calendar | undefined) => {
  const db = createAdminDb(databaseUrl);
  const tasks: TaskList = {
    score: async (payload) => {
      const job = ScoreJob.parse(payload);
      await scoreDay(db, UserId.parse(job.user_id), Day.parse(job.day));
    },
    sync_google_calendar: async (payload) => {
      if (calendar === undefined) return;
      const job = SyncJob.parse(payload);
      await syncGoogleCalendar(db, calendar, UserId.parse(job.user_id), new Date());
    },
    sync_all_calendars: async (_payload, helpers) => {
      const connected = await db
        .selectFrom("connectors")
        .select("user_id")
        .where("state", "=", "connected")
        .execute();
      for (const { user_id } of connected) {
        await helpers.addJob("sync_google_calendar", SyncJob.parse({ user_id }), {
          jobKey: jobKey("sync", user_id, "google_calendar"),
        });
      }
    },
  };
  return { tasks, close: () => db.destroy() };
};

export const crontab = "0 9 * * * sync_all_calendars";
