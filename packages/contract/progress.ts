import { z } from "zod";
import { Area } from "./index.ts";
import { Day, OpKey } from "./plan.ts";

export const SignalKind = z
  .enum([
    "sleep_minutes",
    "bedtime_minutes",
    "hrv_ms",
    "active_minutes",
    "reading_pages",
    "deep_work_minutes",
    "clarity_checkin",
    "people_minutes",
    "alignment_checkin",
    "energy_checkin",
    "reflection_minutes",
    "craft_minutes",
  ])
  .meta({
    id: "SignalKind",
    description:
      "bedtime_minutes counts from noon, so 11pm is 660. Check-ins run from 0 to 10. hrv_ms is the night's average.",
  });
export type SignalKind = z.infer<typeof SignalKind>;

export const NewSignal = z
  .object({
    kind: SignalKind,
    day: Day,
    value: z.number().min(0).max(100000),
    external_id: z
      .string()
      .min(1)
      .max(200)
      .meta({ description: "Your id for this fact. Sending it again replaces the value." }),
  })
  .meta({ id: "NewSignal" });
export type NewSignal = z.infer<typeof NewSignal>;

export const NewSignals = z
  .object({ op_id: OpKey, signals: z.array(NewSignal).min(1).max(500) })
  .meta({ id: "NewSignals" });

export const Ingested = z
  .object({ count: z.int().min(0) })
  .meta({ id: "Ingested", description: "How many Signals were stored." });
export type Ingested = z.infer<typeof Ingested>;

export const IngestSignalsInput = z.object({
  idempotency_key: OpKey,
  signals: z.array(NewSignal).min(1).max(500),
});

const Score = z.number().min(0).max(100);

export const AreaProgress = z
  .object({
    area: Area,
    daily_score: Score.nullable().meta({ description: "The day's Daily score, if it has data." }),
    thin: z.boolean().meta({ description: "Fewer than 2 kinds of Signal came in that day." }),
    windows: z
      .object({ days_7: Score.nullable(), days_30: Score.nullable(), days_90: Score.nullable() })
      .meta({ description: "Average Daily score over each Window ending on the day." }),
    level_score: z
      .number()
      .min(1)
      .max(4)
      .nullable()
      .meta({ description: "1 plus 3 times the 90 day average over 100." }),
  })
  .meta({ id: "AreaProgress" });
export type AreaProgress = z.infer<typeof AreaProgress>;

export const Progress = z
  .object({ day: Day, areas: z.array(AreaProgress) })
  .meta({ id: "Progress" });
export type Progress = z.infer<typeof Progress>;

export const ProgressQuery = z.object({ day: Day.optional() });
