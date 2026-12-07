import { errors as jose } from "jose";
import { Hono } from "hono";
import { bearerAuth } from "hono/bearer-auth";
import { HTTPException } from "hono/http-exception";
import { ZodError } from "zod";
import type { Db } from "@upbloom/db";
import type { Calendar, Queue } from "./lib/queue.ts";
import type { Verifier } from "./auth.ts";
import { type Env, errorBody, v1, webhooks } from "./lib/http.ts";
import { logError } from "./lib/log.ts";
import { handleMcp } from "./lib/mcp.ts";
import { Conflict, Forbidden, NotFound } from "./lib/write.ts";

export interface Deps {
  readonly db: Db;
  readonly queue: Queue;
  readonly calendar: Calendar | undefined;
  readonly verify: Verifier;
  readonly publicUrl: string;
  readonly authServer: string;
}

export const createApp = ({ db, queue, calendar, verify, publicUrl, authServer }: Deps) => {
  const store = { db, queue, calendar };
  const metadataUrl = new URL("/.well-known/oauth-protected-resource", publicUrl).href;
  const challenge = `Bearer resource_metadata="${metadataUrl}"`;
  const unauthorized = {
    wwwAuthenticateHeader: challenge,
    message: errorBody("unauthorized", "Sign in again."),
  };

  const signedIn = bearerAuth<Env>({
    noAuthenticationHeader: unauthorized,
    invalidAuthenticationHeader: unauthorized,
    invalidToken: unauthorized,
    verifyToken: async (token, c) => {
      try {
        c.set("caller", await verify(token));
        return true;
      } catch (error) {
        if (error instanceof jose.JOSEError || error instanceof ZodError) return false;
        throw error;
      }
    },
  });

  return new Hono<Env>()
    .get("/.well-known/oauth-protected-resource", (c) =>
      c.json({
        resource: new URL("/mcp", publicUrl).href,
        authorization_servers: [authServer],
        bearer_methods_supported: ["header"],
      }),
    )
    .route("/", webhooks(store))
    .use("/v1/*", signedIn)
    .use("/mcp", signedIn)
    .route("/", v1(store))
    .all("/mcp", handleMcp(store))
    .onError((error, c) => {
      if (error instanceof NotFound) return c.json(errorBody("not_found", error.message), 404);
      if (error instanceof Conflict) {
        return c.json(errorBody("invalid_request", error.message), 409);
      }
      if (error instanceof Forbidden) {
        return c.json(errorBody("invalid_request", error.message), 403);
      }
      if (error instanceof HTTPException) return error.getResponse();
      logError(error, { method: c.req.method, path: c.req.path });
      return c.json(errorBody("internal", "Something went wrong on our side."), 500);
    });
};
