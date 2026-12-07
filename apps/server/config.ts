import { z } from "zod";

const Config = z.object({
  DATABASE_URL: z.string().min(1),
  SUPABASE_URL: z.url(),
  PUBLIC_URL: z.url(),
  PORT: z.coerce.number().int().positive(),
});
export type Config = z.infer<typeof Config>;

export const loadConfig = (): Config => Config.parse(process.env);

const WorkerConfig = Config.pick({ DATABASE_URL: true });

export const loadWorkerConfig = () => WorkerConfig.parse(process.env);
