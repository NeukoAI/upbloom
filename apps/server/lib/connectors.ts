import {
  ConnectorList,
  type ConnectorSource,
  ConnectorState,
  EventList,
} from "@upbloom/contract/ingest";
import type { Day } from "@upbloom/contract/plan";
import { nextConnectorState, signedIn } from "@upbloom/core/ingest";
import { asUser, type UserTx } from "@upbloom/db";
import type { Caller } from "../auth.ts";
import { SignInFailed } from "./google.ts";
import type { Calendar, Store } from "./queue.ts";
import { Conflict, Forbidden, once, today } from "./write.ts";

const stateOf = async (tx: UserTx, source: ConnectorSource) => {
  const row = await tx
    .selectFrom("connectors")
    .select("state")
    .where("source", "=", source)
    .executeTakeFirst();
  return row === undefined ? undefined : ConnectorState.parse(row.state);
};

export const listConnectors = (store: Store, caller: Caller) =>
  asUser(store.db, caller.claims, async (tx) => {
    const rows = await tx
      .selectFrom("connectors")
      .select(["source", "state", "last_synced_at"])
      .orderBy("source")
      .execute();
    return ConnectorList.parse({
      connectors: rows.map((row) => ({
        source: row.source,
        state: row.state,
        last_synced_at: row.last_synced_at?.toISOString() ?? null,
      })),
    });
  });

const onlyYou = (caller: Caller) => {
  if (caller.provenance !== "you") throw new Forbidden("Only the person can connect a Source.");
};

const calendarOf = (store: Store): Calendar => {
  if (store.calendar === undefined) {
    throw new Conflict("Google Calendar isn't set up on this server.");
  }
  return store.calendar;
};

export const connectGoogle = async (
  store: Store,
  caller: Caller,
  opKey: string,
  code: string,
  redirectUri: string,
) => {
  onlyYou(caller);
  const { google, sealer } = calendarOf(store);
  await once(store, caller, opKey, async (tx, userId) => {
    const state = signedIn;
    const refreshToken = await google.exchangeCode(code, redirectUri).catch((error: unknown) => {
      if (error instanceof SignInFailed)
        throw new Conflict("Google refused the sign-in. Try again.");
      throw error;
    });
    const sealed = sealer.seal(refreshToken);
    await tx
      .insertInto("connectors")
      .values({ user_id: userId, source: "google_calendar", state, sealed_refresh_token: sealed })
      .onConflict((oc) =>
        oc
          .columns(["user_id", "source"])
          .doUpdateSet({ state, sealed_refresh_token: sealed, updated_at: new Date() }),
      )
      .execute();
    return { targetId: userId, action: "connector.changed", syncCalendar: true };
  });
  return listConnectors(store, caller);
};

export const turnOff = async (
  store: Store,
  caller: Caller,
  opKey: string,
  source: ConnectorSource,
) => {
  onlyYou(caller);
  await once(store, caller, opKey, async (tx, userId) => {
    const current = await stateOf(tx, source);
    const state = current === undefined ? undefined : nextConnectorState(current, "turned_off");
    if (state === undefined) return { targetId: userId, action: null };
    await tx
      .updateTable("connectors")
      .set({ state, updated_at: new Date() })
      .where("source", "=", source)
      .execute();
    return { targetId: userId, action: "connector.changed", syncCalendar: true };
  });
  return listConnectors(store, caller);
};

export const listEvents = (store: Store, caller: Caller, day: Day | undefined) =>
  asUser(store.db, caller.claims, async (tx, userId) => {
    const on = day ?? (await today(tx, userId, new Date()));
    const rows = await tx
      .selectFrom("events")
      .select(["id", "title", "day", "starts_at", "ends_at", "source"])
      .where("day", "=", on)
      .where("cancelled", "=", false)
      .orderBy("starts_at")
      .execute();
    return EventList.parse({
      day: on,
      events: rows.map((row) => ({
        ...row,
        starts_at: row.starts_at?.toISOString() ?? null,
        ends_at: row.ends_at?.toISOString() ?? null,
      })),
    });
  });

/** Google calls this when the calendar changes. The channel token names the user. */
export const calendarChanged = async (
  store: Store,
  channelToken: string,
  resourceState: string,
): Promise<boolean> => {
  const userId = calendarOf(store).sealer.userOfChannelToken(channelToken);
  if (userId === undefined) return false;
  if (resourceState !== "sync") await store.queue.syncCalendar(userId);
  return true;
};
