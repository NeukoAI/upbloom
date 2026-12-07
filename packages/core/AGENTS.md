# packages/core

Pure domain rules. No I/O, no clock reads, no imports beyond `@upbloom/contract`. Pass the time in.

- `plan.ts`: when a To-do is done, which day it is in the person's time zone, what counts as a Habit, the Goal cap, and the Goal transition table.
- `changes.ts`: which views each activity log action makes stale. Add a new action to the `switch` and the compiler points here.
