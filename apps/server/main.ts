import { serve } from "@hono/node-server";
import { createDb } from "@upbloom/db";
import { makeWorkerUtils } from "graphile-worker";
import { createApp } from "./app.ts";
import { authServerOf, supabaseVerifier } from "./auth.ts";
import { loadConfig } from "./config.ts";
import { createCalendar, graphileQueue } from "./jobs.ts";

const config = loadConfig();
const utils = await makeWorkerUtils({ connectionString: config.DATABASE_URL });
await utils.migrate();

serve({
  port: config.PORT,
  fetch: createApp({
    db: createDb(config.DATABASE_URL),
    queue: graphileQueue(utils),
    calendar:
      config.google === undefined
        ? undefined
        : createCalendar({ ...config.google, fetch }, config.PUBLIC_URL),
    verify: supabaseVerifier(config.SUPABASE_URL),
    publicUrl: config.PUBLIC_URL,
    authServer: authServerOf(config.SUPABASE_URL),
  }).fetch,
});
