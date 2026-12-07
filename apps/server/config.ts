import { z } from "zod";

const Google = z
  .object({
    GOOGLE_CLIENT_ID: z.string().min(1).optional(),
    GOOGLE_CLIENT_SECRET: z.string().min(1).optional(),
    SEAL_KEY: z
      .base64()
      .refine((key) => Buffer.from(key, "base64").length === 32, "SEAL_KEY must be 32 bytes")
      .optional(),
  })
  .transform(({ GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, SEAL_KEY }) =>
    GOOGLE_CLIENT_ID === undefined || GOOGLE_CLIENT_SECRET === undefined || SEAL_KEY === undefined
      ? undefined
      : {
          clientId: GOOGLE_CLIENT_ID,
          clientSecret: GOOGLE_CLIENT_SECRET,
          sealKey: Buffer.from(SEAL_KEY, "base64"),
        },
  );
export type GoogleConfig = NonNullable<z.infer<typeof Google>>;

const Config = z.object({
  DATABASE_URL: z.string().min(1),
  SUPABASE_URL: z.url(),
  PUBLIC_URL: z.url(),
  PORT: z.coerce.number().int().positive(),
});
export type Config = z.infer<typeof Config>;

export const loadConfig = () => ({
  ...Config.parse(process.env),
  google: Google.parse(process.env),
});

const WorkerConfig = Config.pick({ DATABASE_URL: true, PUBLIC_URL: true });

export const loadWorkerConfig = () => ({
  ...WorkerConfig.parse(process.env),
  google: Google.parse(process.env),
});
