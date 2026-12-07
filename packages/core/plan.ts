import type { Action } from "@upbloom/contract/changes";
import { Day, type GoalAction, type GoalStatus } from "@upbloom/contract/plan";

export const isDone = (completions: readonly { undoneAt: Date | null }[]): boolean =>
  completions.some((completion) => completion.undoneAt === null);

export const dayIn = (timeZone: string, at: Date): Day =>
  Day.parse(new Intl.DateTimeFormat("en-CA", { timeZone }).format(at));

export const goalCap = 3;
export const habitCap = 5;

export const isHabit = (shape: { everyDay: boolean; minutes: number }): boolean =>
  shape.everyDay && shape.minutes <= 20;

const transitions: Record<GoalStatus, Partial<Record<GoalAction, GoalStatus>>> = {
  suggested: { start: "active", drop: "dropped" },
  active: { finish: "done", defer: "deferred", drop: "dropped" },
  deferred: { start: "active", drop: "dropped" },
  done: {},
  dropped: {},
};

export const nextStatus = (status: GoalStatus, action: GoalAction): GoalStatus | undefined =>
  transitions[status][action];

export const goalActionLogged = (action: GoalAction): Action => {
  switch (action) {
    case "start":
      return "goal.started";
    case "finish":
      return "goal.finished";
    case "defer":
      return "goal.deferred";
    case "drop":
      return "goal.dropped";
    default: {
      const unhandled: never = action;
      return unhandled;
    }
  }
};

interface ActiveGoal {
  readonly id: string;
  readonly habit: boolean;
}

export type Room = { readonly ok: true } | { readonly ok: false; readonly reason: string };

/** Whether one more Goal of this kind can be active, deferring `replacing` if it is named. */
export const roomFor = (
  active: readonly ActiveGoal[],
  habit: boolean,
  replacing: string | undefined,
): Room => {
  const cap = habit ? habitCap : goalCap;
  const kind = habit ? "Habit" : "Goal";
  const sameKind = active.filter((goal) => goal.habit === habit);
  if (replacing !== undefined) {
    return sameKind.some((goal) => goal.id === replacing)
      ? { ok: true }
      : { ok: false, reason: `The ${kind} to replace must be an active ${kind}.` };
  }
  return sameKind.length < cap
    ? { ok: true }
    : {
        ok: false,
        reason: `${String(cap)} ${kind}s are already active. Name one to defer with replace_goal_id.`,
      };
};
