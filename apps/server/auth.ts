import { Provenance } from "@upbloom/contract";
import { createRemoteJWKSet, type JWTVerifyGetKey, jwtVerify } from "jose";
import { z } from "zod";

export interface Caller {
  readonly claims: Readonly<Record<string, unknown>>;
  readonly actor: string;
  readonly provenance: Provenance;
}

export type Verifier = (token: string) => Promise<Caller>;

const Claims = z.object({ sub: z.uuid(), client_id: z.string().min(1).optional() });

export const jwtVerifier =
  (keys: JWTVerifyGetKey, issuer: string): Verifier =>
  async (token) => {
    const { payload } = await jwtVerify(token, keys, { issuer, audience: "authenticated" });
    const { client_id } = Claims.parse(payload);
    return client_id === undefined
      ? { claims: payload, actor: "you", provenance: "you" }
      : { claims: payload, actor: `agent:${client_id}`, provenance: "agent_says" };
  };

export const authServerOf = (supabaseUrl: string): string => new URL("/auth/v1", supabaseUrl).href;

export const supabaseVerifier = (supabaseUrl: string): Verifier =>
  jwtVerifier(
    createRemoteJWKSet(new URL("/auth/v1/.well-known/jwks.json", supabaseUrl)),
    authServerOf(supabaseUrl),
  );
