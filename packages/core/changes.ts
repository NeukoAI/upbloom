import type { Action, View } from "@upbloom/contract/changes";

const viewsChangedBy = (action: Action): readonly View[] => {
  switch (action) {
    case "todo.added":
    case "goal.added":
    case "goal.suggested":
    case "goal.started":
    case "goal.deferred":
    case "goal.dropped":
      return ["today"];
    case "todo.completed":
    case "goal.finished":
      return ["today", "progress"];
    case "signals.added":
    case "progress.scored":
      return ["progress"];
    case "undone":
      return ["today", "progress"];
    case "grants.changed":
    case "connector.changed":
      return [];
    case "events.synced":
      return ["today"];
    default: {
      const unhandled: never = action;
      return unhandled;
    }
  }
};

export const staleViews = (actions: readonly Action[]): View[] => [
  ...new Set(actions.flatMap(viewsChangedBy)),
];
