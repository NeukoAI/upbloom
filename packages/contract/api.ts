import { z } from "zod";
import {
  ActivityList,
  ActivityQuery,
  AgentGrant,
  AgentList,
  AgentParams,
  ChangeGrant,
  Undo,
  UndoInput,
  Undone,
} from "./activity.ts";
import { Changes, ChangesQuery } from "./changes.ts";
import {
  ConnectGoogle,
  ConnectorList,
  ConnectorParams,
  EventList,
  EventListQuery,
  TurnOff,
} from "./ingest.ts";
import { IngestSignalsInput, Ingested, NewSignals, Progress, ProgressQuery } from "./progress.ts";
import {
  ChangeGoal,
  CompleteTodo,
  Goal,
  GoalList,
  GoalListQuery,
  GoalParams,
  ManageGoalInput,
  NewGoal,
  ManageTodoInput,
  NewTodo,
  Todo,
  TodoList,
  TodoListQuery,
  TodoParams,
} from "./plan.ts";

export const ErrorCode = z.enum(["unauthorized", "not_found", "invalid_request", "internal"]);
export type ErrorCode = z.infer<typeof ErrorCode>;

export const ErrorBody = z
  .object({ error: z.object({ code: ErrorCode, message: z.string() }) })
  .meta({ id: "ErrorBody" });
export type ErrorBody = z.infer<typeof ErrorBody>;

export const routes = {
  listTodos: {
    method: "get",
    path: "/v1/todos",
    summary: "List the To-dos for one day. Defaults to today.",
    query: TodoListQuery,
    response: TodoList,
  },
  addTodo: {
    method: "post",
    path: "/v1/todos",
    summary: "Add a To-do.",
    body: NewTodo,
    response: Todo,
  },
  completeTodo: {
    method: "post",
    path: "/v1/todos/{todo_id}/completions",
    summary: "Mark a To-do done.",
    params: TodoParams,
    body: CompleteTodo,
    response: Todo,
  },
  listGoals: {
    method: "get",
    path: "/v1/goals",
    summary: "List Goals and Habits. Leave out status to get all of them.",
    query: GoalListQuery,
    response: GoalList,
  },
  addGoal: {
    method: "post",
    path: "/v1/goals",
    summary: "Add a Goal or Habit and make it active.",
    body: NewGoal,
    response: Goal,
  },
  changeGoal: {
    method: "post",
    path: "/v1/goals/{goal_id}/actions",
    summary: "Start, finish, defer or drop a Goal.",
    params: GoalParams,
    body: ChangeGoal,
    response: Goal,
  },
  addSignals: {
    method: "post",
    path: "/v1/signals",
    summary: "Add Signals, such as a Check-in. Sending an external_id again replaces its value.",
    body: NewSignals,
    response: Ingested,
  },
  getProgress: {
    method: "get",
    path: "/v1/progress",
    summary: "Daily score, Window averages and level score for each Area on one day.",
    query: ProgressQuery,
    response: Progress,
  },
  listActivity: {
    method: "get",
    path: "/v1/activity",
    summary: "What changed on the account and who changed it, newest first.",
    query: ActivityQuery,
    response: ActivityList,
  },
  undo: {
    method: "post",
    path: "/v1/undo",
    summary: "Reverse every change in one group. Undoing it again changes nothing.",
    body: Undo,
    response: Undone,
  },
  listAgents: {
    method: "get",
    path: "/v1/agents",
    summary: "The Agents that have written to the account, and what each may write.",
    response: AgentList,
  },
  changeGrant: {
    method: "post",
    path: "/v1/agents/{agent}/grants",
    summary: "Turn an Agent's write access on or off.",
    params: AgentParams,
    body: ChangeGrant,
    response: AgentGrant,
  },
  listConnectors: {
    method: "get",
    path: "/v1/connectors",
    summary: "The person's Connectors and the state of each.",
    response: ConnectorList,
  },
  connectGoogle: {
    method: "post",
    path: "/v1/connectors/google_calendar",
    summary: "Connect Google Calendar with a server auth code from Google Sign-In.",
    body: ConnectGoogle,
    response: ConnectorList,
  },
  turnOffConnector: {
    method: "post",
    path: "/v1/connectors/{source}/off",
    summary: "Turn a Connector off. Upbloom stops reading and forgets its sign-in.",
    params: ConnectorParams,
    body: TurnOff,
    response: ConnectorList,
  },
  listEvents: {
    method: "get",
    path: "/v1/events",
    summary: "The Events on one day. Defaults to today.",
    query: EventListQuery,
    response: EventList,
  },
  changes: {
    method: "get",
    path: "/v1/changes",
    summary: "Which views changed since a cursor.",
    query: ChangesQuery,
    response: Changes,
  },
} as const;

// MCP needs an object at the top of each schema, so outputs drop the registry id that makes a $ref.
export const tools = {
  list_todos: {
    description:
      "List the person's To-dos for one day, with who completed each. Defaults to today.",
    input: TodoListQuery,
    output: z.object(TodoList.shape),
  },
  manage_todo: {
    description:
      "Add a To-do, or mark one done. Your completion shows as Agent says until the person or a Source backs it.",
    input: ManageTodoInput,
    output: z.object(Todo.shape),
  },
  list_goals: {
    description:
      "List the person's Goals and Habits. At most 3 Goals and 5 Habits are active at once.",
    input: GoalListQuery,
    output: z.object(GoalList.shape),
  },
  manage_goal: {
    description:
      "Add a Goal or Habit, or start, finish, defer or drop one. A Goal an Agent adds is a Suggestion until the person starts it. An Agent cannot change Goals the person already has.",
    input: ManageGoalInput,
    output: z.object(Goal.shape),
  },
  ingest_signals: {
    description:
      "Send facts you learned about the person, such as pages read or minutes of deep work. They show as Agent says and count toward scores only once the person or a Source backs them.",
    input: IngestSignalsInput,
    output: z.object(Ingested.shape),
  },
  get_progress: {
    description:
      "Each Area's Daily score for one day, its 7, 30 and 90 day Window averages, and its level score. Defaults to today.",
    input: ProgressQuery,
    output: z.object(Progress.shape),
  },
  undo: {
    description:
      "Reverse one of your own earlier calls, named by its idempotency_key. You can undo only your own changes.",
    input: UndoInput,
    output: z.object(Undone.shape),
  },
} as const;
