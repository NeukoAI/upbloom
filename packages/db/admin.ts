import { createDb, type Db } from "./index.ts";

/** Skips asUser, so RLS does not apply. Only worker jobs use it, and every query names the job's one user. */
export const createAdminDb = (url: string): Db => createDb(url);
