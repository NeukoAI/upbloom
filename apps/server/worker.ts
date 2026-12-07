import { run, runMigrations } from "graphile-worker";
import { loadWorkerConfig } from "./config.ts";
import { createCalendar, createTasks, crontab } from "./jobs.ts";

const { DATABASE_URL, PUBLIC_URL, google } = loadWorkerConfig();
await runMigrations({ connectionString: DATABASE_URL });
const calendar =
  google === undefined ? undefined : createCalendar({ ...google, fetch }, PUBLIC_URL);
const { tasks } = createTasks(DATABASE_URL, calendar);
await run({ connectionString: DATABASE_URL, taskList: tasks, crontab, concurrency: 4 });
