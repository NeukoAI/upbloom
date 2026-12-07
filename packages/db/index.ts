import { UserId } from "@upbloom/contract";
import { Kysely, PostgresDialect, sql, type Transaction } from "kysely";
import pg from "pg";
import type { DB } from "./schema.generated.ts";

export type { DB };
export type Db = Kysely<DB>;
export type UserTx = Transaction<DB>;
export type Claims = Readonly<Record<string, unknown>>;

pg.types.setTypeParser(pg.types.builtins.DATE, (value) => value);

export const createDb = (url: string): Db =>
  new Kysely<DB>({
    dialect: new PostgresDialect({ pool: new pg.Pool({ connectionString: url }) }),
  });

export const asUser = <T>(
  db: Db,
  claims: Claims,
  work: (tx: UserTx, userId: UserId) => Promise<T>,
): Promise<T> =>
  db.transaction().execute(async (tx) => {
    await sql`select set_config('request.jwt.claims', ${JSON.stringify(claims)}, true)`.execute(tx);
    await sql`set local role upbloom_user`.execute(tx);
    const row = await tx
      .selectNoFrom(sql<string>`public.ensure_user()`.as("id"))
      .executeTakeFirstOrThrow();
    return work(tx, UserId.parse(row.id));
  });
