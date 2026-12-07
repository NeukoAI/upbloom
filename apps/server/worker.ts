import { run, runMigrations } from "graphile-worker";
import { loadWorkerConfig } from "./config.ts";
import { createTasks } from "./jobs.ts";

const { DATABASE_URL } = loadWorkerConfig();
await runMigrations({ connectionString: DATABASE_URL });
const { tasks } = createTasks(DATABASE_URL);
await run({ connectionString: DATABASE_URL, taskList: tasks, concurrency: 4 });
