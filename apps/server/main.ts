import { serve } from "@hono/node-server";
import { createDb } from "@upbloom/db";
import { createApp } from "./app.ts";
import { authServerOf, supabaseVerifier } from "./auth.ts";
import { loadConfig } from "./config.ts";

const config = loadConfig();

serve({
  port: config.PORT,
  fetch: createApp({
    db: createDb(config.DATABASE_URL),
    verify: supabaseVerifier(config.SUPABASE_URL),
    publicUrl: config.PUBLIC_URL,
    authServer: authServerOf(config.SUPABASE_URL),
  }).fetch,
});
