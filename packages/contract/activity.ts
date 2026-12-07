import { z } from "zod";
import { Cursor } from "./changes.ts";
import { Provenance } from "./index.ts";
import { OpKey } from "./plan.ts";

export const GroupId = z
  .uuid()
  .brand<"GroupId">()
  .meta({ id: "GroupId", description: "One tap or one MCP call. Undo works on a whole group." });
export type GroupId = z.infer<typeof GroupId>;

export const ActivityEntry = z
  .object({
    id: Cursor,
    group_id: GroupId,
    actor: z.string().meta({ description: "you, upbloom, or agent: and the Agent's id." }),
    by: Provenance,
    action: z.string().meta({
      description: "What happened, such as todo.added or goal.finished. New ones appear.",
    }),
    target_id: z.uuid(),
    at: z.iso.datetime({ offset: true }),
    undoes: Cursor.nullable(),
    undone: z.boolean(),
  })
  .meta({ id: "ActivityEntry" });
export type ActivityEntry = z.infer<typeof ActivityEntry>;

export const ActivityList = z
  .object({ entries: z.array(ActivityEntry) })
  .meta({ id: "ActivityList", description: "Newest first." });
export type ActivityList = z.infer<typeof ActivityList>;

export const ActivityQuery = z.object({
  before: Cursor.optional().meta({ description: "Entries older than this one." }),
});

export const Undo = z.object({ op_id: OpKey, group_id: GroupId }).meta({ id: "Undo" });

export const Undone = z
  .object({ undone: z.int().min(0) })
  .meta({ id: "Undone", description: "How many changes were reversed. 0 if already undone." });
export type Undone = z.infer<typeof Undone>;

export const UndoInput = z.object({
  idempotency_key: OpKey,
  undo_key: OpKey.meta({ description: "The idempotency_key of your own earlier call to reverse." }),
});

export const AgentName = z
  .string()
  .regex(/^[\w.-]{1,100}$/)
  .meta({ id: "AgentName", description: "The Agent's client id." });

export const AgentGrant = z
  .object({
    agent: AgentName,
    add_todos: z.boolean().meta({ description: "Add To-dos, Completions and Suggestions." }),
    add_signals: z.boolean().meta({ description: "Send Signals." }),
  })
  .meta({ id: "AgentGrant", description: "What an Agent may write. Reading is always on." });
export type AgentGrant = z.infer<typeof AgentGrant>;

export const AgentList = z.object({ agents: z.array(AgentGrant) }).meta({ id: "AgentList" });
export type AgentList = z.infer<typeof AgentList>;

export const AgentParams = z.object({ agent: AgentName });

export const ChangeGrant = z
  .object({
    op_id: OpKey,
    add_todos: z.boolean().optional(),
    add_signals: z.boolean().optional(),
  })
  .meta({ id: "ChangeGrant" });
