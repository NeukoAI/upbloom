# The activity log is the change feed

Every write appends one `activity_log` entry in the same transaction, and the entry id is the app's sync cursor. Pushes carry only a cursor. We chose this over a separate outbox or notifications table because those failed the deletion test: the log already holds who did what, which undo and the Agent feed need anyway. Completions are one row per actor, so undoing one actor never touches another's fact.
