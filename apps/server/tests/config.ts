import { z } from "zod";

export const databaseUrl = z.string().min(1).parse(process.env["DATABASE_URL"]);
