import { z } from "zod";
import { Area, Provenance } from "./index.ts";

export const TodoId = z.uuid().brand<"TodoId">().meta({ id: "TodoId" });
export type TodoId = z.infer<typeof TodoId>;

export const Day = z.iso
  .date()
  .brand<"Day">()
  .meta({ id: "Day", description: "A calendar day in the person's time zone, YYYY-MM-DD." });
export type Day = z.infer<typeof Day>;

export const OpKey = z
  .string()
  .min(8)
  .max(100)
  .meta({ description: "Unique per write. A retry with the same key returns the first answer." });

export const Completion = z
  .object({ by: Provenance, actor: z.string(), at: z.iso.datetime({ offset: true }) })
  .meta({ id: "Completion" });
export type Completion = z.infer<typeof Completion>;

export const Todo = z
  .object({
    id: TodoId,
    title: z.string(),
    area: Area,
    day: Day,
    added_by: Provenance,
    done: z.boolean(),
    completions: z.array(Completion),
  })
  .meta({ id: "Todo" });
export type Todo = z.infer<typeof Todo>;

export const TodoList = z.object({ day: Day, todos: z.array(Todo) }).meta({ id: "TodoList" });
export type TodoList = z.infer<typeof TodoList>;

export const TodoListQuery = z.object({ day: Day.optional() });

const title = z.string().trim().min(1).max(200);

export const NewTodo = z
  .object({ op_id: OpKey, title, area: Area, day: Day.optional() })
  .meta({ id: "NewTodo" });

export const CompleteTodo = z.object({ op_id: OpKey }).meta({ id: "CompleteTodo" });

export const TodoParams = z.object({ todo_id: TodoId });

export const TodoCommand = z.discriminatedUnion("action", [
  z.object({ action: z.literal("add"), title, area: Area, day: Day.optional() }),
  z.object({ action: z.literal("complete"), todo_id: TodoId }),
]);
export type TodoCommand = z.infer<typeof TodoCommand>;

export const ManageTodoInput = z.object({
  action: z.enum(["add", "complete"]),
  idempotency_key: OpKey,
  todo_id: TodoId.optional().meta({ description: "Required to complete." }),
  title: title.optional().meta({ description: "Required to add." }),
  area: Area.optional().meta({ description: "Required to add." }),
  day: Day.optional().meta({ description: "Day to add the To-do to. Defaults to today." }),
});
