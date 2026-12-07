import { randomUUID } from "node:crypto";
import { sql } from "kysely";
import { afterAll, describe, expect, it } from "vitest";
import { asUser, createDb, type DB, type UserTx } from "../index.ts";
import { databaseUrl } from "./config.ts";

const db = createDb(databaseUrl);
afterAll(() => db.destroy());

const signedIn = () => ({ sub: randomUUID(), role: "authenticated" });

const addTodo = (tx: UserTx, userId: string) =>
  tx
    .insertInto("todos")
    .values({
      user_id: userId,
      title: "Run",
      area: "body",
      day: "2026-12-07",
      created_by: "you",
      provenance: "you",
    })
    .returning("id")
    .executeTakeFirstOrThrow();

const seeds: Record<keyof DB, (tx: UserTx, userId: string) => Promise<unknown>> = {
  users: () => Promise.resolve(),
  todos: addTodo,
  completions: async (tx, userId) => {
    const todo = await addTodo(tx, userId);
    await tx
      .insertInto("completions")
      .values({ user_id: userId, todo_id: todo.id, actor: "you", provenance: "you" })
      .execute();
  },
  goals: (tx, userId) =>
    tx
      .insertInto("goals")
      .values({
        user_id: userId,
        title: "Run a 10k",
        area: "body",
        habit: false,
        status: "active",
        created_by: "you",
        provenance: "you",
      })
      .execute(),
  signals: (tx, userId) =>
    tx
      .insertInto("signals")
      .values({
        user_id: userId,
        kind: "sleep_minutes",
        day: "2026-12-07",
        value: 450,
        source: "you",
        external_id: randomUUID(),
        provenance: "you",
      })
      .execute(),
  daily_scores: async (tx, userId) => {
    await sql`set local role postgres`.execute(tx);
    await tx
      .insertInto("daily_scores")
      .values({ user_id: userId, area: "body", day: "2026-12-07", score: 80, thin: false })
      .execute();
    await sql`set local role upbloom_user`.execute(tx);
  },
  agent_grants: (tx, userId) =>
    tx
      .insertInto("agent_grants")
      .values({ user_id: userId, actor: "agent:claude", add_todos: false })
      .execute(),
  connectors: (tx, userId) =>
    tx
      .insertInto("connectors")
      .values({ user_id: userId, source: "google_calendar", state: "connecting" })
      .execute(),
  events: async (tx, userId) => {
    await sql`set local role postgres`.execute(tx);
    await tx
      .insertInto("events")
      .values({
        user_id: userId,
        source: "google_calendar",
        external_id: randomUUID(),
        title: "Gym",
        day: "2026-12-07",
        provenance: "verified",
      })
      .execute();
    await sql`set local role upbloom_user`.execute(tx);
  },
  activity_log: (tx, userId) =>
    tx
      .insertInto("activity_log")
      .values({
        user_id: userId,
        group_id: randomUUID(),
        op_key: randomUUID(),
        actor: "you",
        provenance: "you",
        action: "todo.added",
        target_id: randomUUID(),
      })
      .execute(),
};

const tables = Object.keys(seeds);

const isTable = (name: string): name is keyof DB => name in seeds;

const countOwnedBy = async (tx: UserTx, table: keyof DB, owner: string) => {
  const query =
    table === "users"
      ? sql<{ n: number }>`select count(*)::int as n from public.users where id = ${owner}`
      : sql<{
          n: number;
        }>`select count(*)::int as n from ${sql.table(table)} where user_id = ${owner}`;
  const { rows } = await query.execute(tx);
  return rows[0]?.n;
};

describe("row-level security", () => {
  it("covers every table in public with RLS on", async () => {
    const { rows } = await sql<{ name: string; rls: boolean }>`
      select c.relname as name, c.relrowsecurity as rls
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r'
      order by c.relname`.execute(db);
    expect(rows.map((r) => r.name)).toEqual([...tables].sort());
    expect(rows.every((r) => r.rls)).toBe(true);
  });

  it.each(tables)("keeps %s rows from another user", async (table) => {
    if (!isTable(table)) throw new Error(`unknown table ${table}`);
    const a = signedIn();
    const aId = await asUser(db, a, async (tx, userId) => {
      await seeds[table](tx, userId);
      return userId;
    });
    expect(await asUser(db, a, (tx) => countOwnedBy(tx, table, aId))).toBeGreaterThan(0);
    expect(await asUser(db, signedIn(), (tx) => countOwnedBy(tx, table, aId))).toBe(0);
  });

  it("refuses a write under another user's id", async () => {
    const aId = await asUser(db, signedIn(), (_tx, userId) => Promise.resolve(userId));
    await expect(asUser(db, signedIn(), (tx) => addTodo(tx, aId))).rejects.toThrow(
      /row-level security/,
    );
  });

  it("leaves Daily scores to the score job", async () => {
    await expect(
      asUser(db, signedIn(), (tx, userId) =>
        tx
          .insertInto("daily_scores")
          .values({ user_id: userId, area: "body", day: "2026-12-07", score: 100, thin: false })
          .execute(),
      ),
    ).rejects.toThrow(/permission denied/);
  });

  it("keeps the activity log append-only", async () => {
    const user = signedIn();
    await asUser(db, user, (tx, userId) => seeds.activity_log(tx, userId));
    await expect(
      asUser(db, user, (tx) => tx.updateTable("activity_log").set({ action: "x" }).execute()),
    ).rejects.toThrow(/permission denied/);
    await expect(asUser(db, user, (tx) => tx.deleteFrom("activity_log").execute())).rejects.toThrow(
      /permission denied/,
    );
  });

  it("gives the Supabase client roles no access, so only the server writes", async () => {
    const { rows } = await sql<{ role: string; name: string }>`
      select r.role, c.relname as name
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      cross join (values ('anon'), ('authenticated')) as r(role)
      where n.nspname = 'public' and c.relkind = 'r'
        and has_table_privilege(r.role, c.oid, 'select, insert, update, delete')`.execute(db);
    expect(rows).toEqual([]);
    const fns = await sql<{ role: string; name: string }>`
      select r.role, p.proname as name
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      cross join (values ('anon'), ('authenticated')) as r(role)
      where n.nspname = 'public' and has_function_privilege(r.role, p.oid, 'execute')`.execute(db);
    expect(fns.rows).toEqual([]);
  });
});
