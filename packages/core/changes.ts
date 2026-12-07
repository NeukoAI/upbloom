import type { Action, View } from "@upbloom/contract/changes";

const viewsChangedBy = (action: Action): readonly View[] => {
  switch (action) {
    case "todo.added":
      return ["today"];
    case "todo.completed":
      return ["today", "progress"];
    default: {
      const unhandled: never = action;
      return unhandled;
    }
  }
};

export const staleViews = (actions: readonly Action[]): View[] => [
  ...new Set(actions.flatMap(viewsChangedBy)),
];
