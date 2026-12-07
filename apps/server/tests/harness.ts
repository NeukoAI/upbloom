import { randomBytes, randomUUID } from "node:crypto";
import { createDb } from "@upbloom/db";
import { makeWorkerUtils, runOnce } from "graphile-worker";
import { sql } from "kysely";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { expect } from "vitest";
import { createApp } from "../app.ts";
import { jwtVerifier } from "../auth.ts";
import { createCalendar, createTasks, graphileQueue } from "../jobs.ts";
import { fakeGoogle } from "./fake-google.ts";
import { databaseUrl } from "./config.ts";

export const issuer = "http://auth.test/auth/v1";
const { publicKey, privateKey } = await generateKeyPair("ES256");
const jwks = createLocalJWKSet({
  keys: [{ ...(await exportJWK(publicKey)), kid: "test", alg: "ES256" }],
});

export const db = createDb(databaseUrl);
// Each test file gets its own job schema, so one file's worker never runs another file's jobs.
const schema = `graphile_worker_${randomUUID().slice(0, 8)}`;
const utils = await makeWorkerUtils({ connectionString: databaseUrl, schema });
await utils.migrate();
export const google = fakeGoogle();
const calendar = createCalendar(
  { clientId: "client", clientSecret: "secret", sealKey: randomBytes(32), fetch: google.fetch },
  "http://upbloom.test",
);
const jobs = createTasks(databaseUrl, calendar);

export const runJobs = async (): Promise<void> => {
  await runOnce({ connectionString: databaseUrl, schema, taskList: jobs.tasks });
  const { rows } = await sql<{ n: number }>`
    select count(*)::int as n from ${sql.table(`${schema}.jobs`)}
    where locked_at is not null or (run_at <= now() and attempts < max_attempts)`.execute(db);
  if ((rows[0]?.n ?? 0) > 0) {
    await new Promise((resolve) => setTimeout(resolve, 50));
    await runJobs();
  }
};

export const close = async () => {
  await sql`drop schema ${sql.table(schema)} cascade`.execute(db);
  await db.destroy();
  await utils.release();
  await jobs.close();
};

export const app = createApp({
  db,
  queue: graphileQueue(utils),
  calendar,
  verify: jwtVerifier(jwks, issuer),
  publicUrl: "http://upbloom.test",
  authServer: issuer,
});

interface TokenOptions {
  readonly sub?: string;
  readonly clientId?: string;
  readonly audience?: string;
  readonly issuer?: string;
}

export const tokenFor = (options: TokenOptions = {}) =>
  new SignJWT({
    role: "authenticated",
    ...(options.clientId ? { client_id: options.clientId } : {}),
  })
    .setProtectedHeader({ alg: "ES256", kid: "test" })
    .setSubject(options.sub ?? randomUUID())
    .setIssuer(options.issuer ?? issuer)
    .setAudience(options.audience ?? "authenticated")
    .setExpirationTime("5m")
    .sign(privateKey);

export const call = async (token: string, method: string, path: string, body?: object) => {
  const response = await app.request(path, {
    method,
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const json: unknown = await response.json();
  return { status: response.status, json };
};

export const runTwice = async <T>(write: () => Promise<T>): Promise<T> => {
  const first = await write();
  expect(await write()).toEqual(first);
  return first;
};

export const opId = () => `op-${randomUUID()}`;
