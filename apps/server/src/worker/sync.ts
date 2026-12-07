import { randomUUID } from "node:crypto";
import type { UserId } from "@upbloom/contract";
import { ConnectorState } from "@upbloom/contract/ingest";
import { Day } from "@upbloom/contract/plan";
import { nextConnectorState } from "@upbloom/core/ingest";
import { dayIn } from "@upbloom/core/plan";
import type { Db } from "@upbloom/db";
import {
  type EventPage,
  type GoogleCalendar,
  type GoogleEvent,
  SignInFailed,
  SyncTokenExpired,
} from "../../lib/google.ts";
import type { Calendar } from "../../lib/queue.ts";

const source = "google_calendar";
const backfillDays = 90;
const renewWithinMs = 24 * 60 * 60 * 1000;

const toEvent = (userId: UserId, timeZone: string, item: GoogleEvent) => {
  const startsAt = item.start?.dateTime === undefined ? null : new Date(item.start.dateTime);
  const endsAt = item.end?.dateTime === undefined ? null : new Date(item.end.dateTime);
  const day = startsAt === null ? Day.safeParse(item.start?.date).data : dayIn(timeZone, startsAt);
  if (day === undefined) return undefined;
  return {
    user_id: userId,
    source,
    external_id: item.id,
    title: item.summary ?? "",
    day,
    starts_at: startsAt,
    ends_at: endsAt,
    cancelled: item.status === "cancelled",
    provenance: "verified",
  };
};

const pull = async (
  google: GoogleCalendar,
  accessToken: string,
  syncToken: string | null,
  now: Date,
) => {
  const timeMin = new Date(now.getTime() - backfillDays * 24 * 60 * 60 * 1000).toISOString();
  const items: GoogleEvent[] = [];
  let page: EventPage | undefined;
  let pageToken: string | undefined;
  do {
    page = await google.listEvents(accessToken, {
      ...(syncToken === null ? { timeMin } : { syncToken }),
      ...(pageToken === undefined ? {} : { pageToken }),
    });
    items.push(...page.items);
    pageToken = page.nextPageToken;
  } while (pageToken !== undefined);
  return { items, syncToken: page.nextSyncToken ?? null };
};

/** Reads one person's Google Calendar into Events. Running it again changes nothing. */
export const syncGoogleCalendar = async (
  db: Db,
  { google, sealer, webhookUrl }: Calendar,
  userId: UserId,
  now: Date,
): Promise<void> => {
  const row = await db
    .selectFrom("connectors")
    .innerJoin("users", "users.id", "connectors.user_id")
    .selectAll("connectors")
    .select("users.timezone")
    .where("connectors.user_id", "=", userId)
    .where("connectors.source", "=", source)
    .executeTakeFirst();
  if (row === undefined || row.sealed_refresh_token === null) return;
  const connector = db
    .updateTable("connectors")
    .where("user_id", "=", userId)
    .where("source", "=", source);
  const state = ConnectorState.parse(row.state);

  if (state === "off") {
    if (row.channel_id !== null && row.channel_resource_id !== null) {
      const channel = { id: row.channel_id, resourceId: row.channel_resource_id };
      await google
        .accessToken(sealer.open(row.sealed_refresh_token))
        .then((accessToken) => google.stop(accessToken, channel))
        .catch((error: unknown) => {
          if (error instanceof SignInFailed) return;
          throw error;
        });
    }
    await connector
      .set({
        sealed_refresh_token: null,
        sync_token: null,
        channel_id: null,
        channel_resource_id: null,
        channel_expires_at: null,
      })
      .execute();
    return;
  }

  const syncing = nextConnectorState(state, "sync_started");
  if (syncing === undefined) return;
  await connector.set({ state: syncing }).execute();

  try {
    const accessToken = await google.accessToken(sealer.open(row.sealed_refresh_token));
    const pulled = await pull(google, accessToken, row.sync_token, now).catch((error: unknown) => {
      if (error instanceof SyncTokenExpired) return pull(google, accessToken, null, now);
      throw error;
    });
    const events = pulled.items.flatMap((item) => toEvent(userId, row.timezone, item) ?? []);

    const channelLapses =
      row.channel_expires_at === null ||
      row.channel_expires_at.getTime() - now.getTime() < renewWithinMs;
    const channelId = randomUUID();
    const channel = channelLapses
      ? {
          id: channelId,
          ...(await google.watch(accessToken, {
            id: channelId,
            address: webhookUrl,
            token: sealer.channelToken(userId),
          })),
        }
      : undefined;
    if (channel !== undefined && row.channel_id !== null && row.channel_resource_id !== null) {
      await google.stop(accessToken, { id: row.channel_id, resourceId: row.channel_resource_id });
    }

    await db.transaction().execute(async (tx) => {
      if (events.length > 0) {
        await tx
          .insertInto("events")
          .values(events)
          .onConflict((oc) =>
            oc.columns(["user_id", "source", "external_id"]).doUpdateSet((eb) => ({
              title: eb.ref("excluded.title"),
              day: eb.ref("excluded.day"),
              starts_at: eb.ref("excluded.starts_at"),
              ends_at: eb.ref("excluded.ends_at"),
              cancelled: eb.ref("excluded.cancelled"),
              updated_at: now,
            })),
          )
          .execute();
        await tx
          .insertInto("activity_log")
          .values({
            user_id: userId,
            group_id: randomUUID(),
            op_key: `source:${source}:sync:${randomUUID()}`,
            actor: `source:${source}`,
            provenance: "verified",
            action: "events.synced",
            target_id: userId,
          })
          .execute();
      }
      await tx
        .updateTable("connectors")
        .set({
          state: nextConnectorState(syncing, "synced") ?? syncing,
          sync_token: pulled.syncToken,
          last_synced_at: now,
          updated_at: now,
          ...(channel === undefined
            ? {}
            : {
                channel_id: channel.id,
                channel_resource_id: channel.resourceId,
                channel_expires_at: channel.expiresAt,
              }),
        })
        .where("user_id", "=", userId)
        .where("source", "=", source)
        .execute();
    });
  } catch (error) {
    if (!(error instanceof SignInFailed)) throw error;
    await connector
      .set({ state: nextConnectorState(syncing, "sign_in_failed") ?? syncing, updated_at: now })
      .execute();
  }
};
