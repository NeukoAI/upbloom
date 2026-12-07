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

export const GoalId = z.uuid().brand<"GoalId">().meta({ id: "GoalId" });
export type GoalId = z.infer<typeof GoalId>;

export const GoalStatus = z
  .enum(["suggested", "active", "done", "deferred", "dropped"])
  .meta({ id: "GoalStatus" });
export type GoalStatus = z.infer<typeof GoalStatus>;

export const GoalAction = z
  .enum(["start", "finish", "defer", "drop"])
  .meta({ id: "GoalAction", description: "start also brings back a deferred Goal." });
export type GoalAction = z.infer<typeof GoalAction>;

export const Goal = z
  .object({
    id: GoalId,
    title: z.string(),
    area: Area,
    habit: z.boolean().meta({ description: "Done every day in about 20 minutes or less." }),
    status: GoalStatus,
    added_by: Provenance,
  })
  .meta({ id: "Goal" });
export type Goal = z.infer<typeof Goal>;

export const GoalList = z.object({ goals: z.array(Goal) }).meta({ id: "GoalList" });
export type GoalList = z.infer<typeof GoalList>;

export const GoalListQuery = z.object({ status: GoalStatus.optional() });

const replaceGoalId = GoalId.optional().meta({
  description: "When 3 Goals or 5 Habits are already active, the one to defer to make room.",
});

const goalShape = {
  title,
  area: Area,
  every_day: z.boolean().meta({ description: "Whether it is done every day." }),
  minutes: z.int().min(1).max(600).meta({ description: "About how long one go takes." }),
  replace_goal_id: replaceGoalId,
};

export const NewGoal = z.object({ op_id: OpKey, ...goalShape }).meta({ id: "NewGoal" });

export const ChangeGoal = z
  .object({ op_id: OpKey, action: GoalAction, replace_goal_id: replaceGoalId })
  .meta({ id: "ChangeGoal" });

export const GoalParams = z.object({ goal_id: GoalId });

export const GoalCommand = z.discriminatedUnion("action", [
  z.object({ action: z.literal("add"), ...goalShape }),
  z.object({ action: GoalAction, goal_id: GoalId, replace_goal_id: replaceGoalId }),
]);
export type GoalCommand = z.infer<typeof GoalCommand>;

export const ManageGoalInput = z.object({
  action: z.enum(["add", ...GoalAction.options]),
  idempotency_key: OpKey,
  goal_id: GoalId.optional().meta({ description: "Required for every action but add." }),
  title: title.optional().meta({ description: "Required to add." }),
  area: Area.optional().meta({ description: "Required to add." }),
  every_day: z.boolean().optional().meta({ description: "Required to add." }),
  minutes: z.int().min(1).max(600).optional().meta({ description: "Required to add." }),
  replace_goal_id: replaceGoalId,
});
