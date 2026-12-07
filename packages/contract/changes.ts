import { z } from "zod";

export const Action = z.enum([
  "todo.added",
  "todo.completed",
  "goal.added",
  "goal.suggested",
  "goal.started",
  "goal.finished",
  "goal.deferred",
  "goal.dropped",
  "signals.added",
  "progress.scored",
  "undone",
  "grants.changed",
  "connector.changed",
  "events.synced",
]);
export type Action = z.infer<typeof Action>;

export const View = z.enum(["today", "progress"]).meta({ id: "View" });
export type View = z.infer<typeof View>;

export const Cursor = z
  .string()
  .regex(/^\d+$/)
  .meta({ id: "Cursor", description: "Opaque position in the change feed." });

export const ChangesQuery = z.object({ after: Cursor.optional() });

export const Changes = z
  .object({ cursor: Cursor, stale: z.array(View) })
  .meta({ id: "Changes", description: "Views to refetch since the cursor you sent." });
export type Changes = z.infer<typeof Changes>;
