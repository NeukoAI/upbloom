import { randomUUID } from "node:crypto";
import { createDb } from "@upbloom/db";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { expect } from "vitest";
import { createApp } from "../app.ts";
import { jwtVerifier } from "../auth.ts";
import { databaseUrl } from "./config.ts";

export const issuer = "http://auth.test/auth/v1";
const { publicKey, privateKey } = await generateKeyPair("ES256");
const jwks = createLocalJWKSet({
  keys: [{ ...(await exportJWK(publicKey)), kid: "test", alg: "ES256" }],
});

export const db = createDb(databaseUrl);

export const app = createApp({
  db,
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
