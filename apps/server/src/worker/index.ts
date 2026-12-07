import { UserId } from "@upbloom/contract";
import { Day } from "@upbloom/contract/plan";
import { createAdminDb } from "@upbloom/db/admin";
import type { TaskList } from "graphile-worker";
import { ScoreJob } from "../../lib/queue.ts";
import { scoreDay } from "./score.ts";

export const createTasks = (databaseUrl: string) => {
  const db = createAdminDb(databaseUrl);
  const tasks: TaskList = {
    score: async (payload) => {
      const job = ScoreJob.parse(payload);
      await scoreDay(db, UserId.parse(job.user_id), Day.parse(job.day));
    },
  };
  return { tasks, close: () => db.destroy() };
};
