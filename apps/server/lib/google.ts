import { z } from "zod";
import { createSealer } from "./seal.ts";

const tokenUrl = "https://oauth2.googleapis.com/token";
const calendarUrl = "https://www.googleapis.com/calendar/v3";

const Tokens = z.object({ access_token: z.string(), refresh_token: z.string().optional() });
const TokenError = z.object({ error: z.string() });

const When = z.object({ dateTime: z.string().optional(), date: z.string().optional() });

export const GoogleEvent = z.object({
  id: z.string(),
  status: z.string().optional(),
  summary: z.string().optional(),
  start: When.optional(),
  end: When.optional(),
});
export type GoogleEvent = z.infer<typeof GoogleEvent>;

const EventPage = z.object({
  items: z.array(GoogleEvent).default([]),
  nextPageToken: z.string().optional(),
  nextSyncToken: z.string().optional(),
});
export type EventPage = z.infer<typeof EventPage>;

const Channel = z.object({ resourceId: z.string(), expiration: z.coerce.number() });

export class SignInFailed extends Error {}
export class SyncTokenExpired extends Error {}

export interface GoogleCalendar {
  readonly exchangeCode: (code: string, redirectUri: string) => Promise<string>;
  readonly accessToken: (refreshToken: string) => Promise<string>;
  readonly listEvents: (
    accessToken: string,
    page: { syncToken?: string; timeMin?: string; pageToken?: string },
  ) => Promise<EventPage>;
  readonly watch: (
    accessToken: string,
    channel: { id: string; address: string; token: string },
  ) => Promise<{ resourceId: string; expiresAt: Date }>;
  readonly stop: (
    accessToken: string,
    channel: { id: string; resourceId: string },
  ) => Promise<void>;
}

export interface GoogleSettings {
  readonly clientId: string;
  readonly clientSecret: string;
  readonly fetch: typeof fetch;
}

const failed = async (response: Response, what: string) =>
  new Error(`Google ${what} answered ${String(response.status)}: ${await response.text()}`);

export const googleCalendar = ({
  clientId,
  clientSecret,
  fetch,
}: GoogleSettings): GoogleCalendar => {
  const token = async (form: Record<string, string>) => {
    const response = await fetch(tokenUrl, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, ...form }),
    });
    const body: unknown = await response.json();
    if (response.ok) return Tokens.parse(body);
    if (TokenError.safeParse(body).data?.error === "invalid_grant") throw new SignInFailed();
    throw new Error(`Google token answered ${String(response.status)}`);
  };

  const call = (accessToken: string, path: string, init: RequestInit = {}) =>
    fetch(`${calendarUrl}${path}`, {
      ...init,
      headers: { authorization: `Bearer ${accessToken}`, "content-type": "application/json" },
    });

  return {
    exchangeCode: async (code, redirectUri) => {
      const tokens = await token({
        grant_type: "authorization_code",
        code,
        redirect_uri: redirectUri,
      });
      if (tokens.refresh_token === undefined) throw new SignInFailed();
      return tokens.refresh_token;
    },
    accessToken: async (refreshToken) =>
      (await token({ grant_type: "refresh_token", refresh_token: refreshToken })).access_token,
    listEvents: async (accessToken, page) => {
      const query = new URLSearchParams({ singleEvents: "true", maxResults: "250" });
      if (page.syncToken !== undefined) query.set("syncToken", page.syncToken);
      if (page.timeMin !== undefined) query.set("timeMin", page.timeMin);
      if (page.pageToken !== undefined) query.set("pageToken", page.pageToken);
      const response = await call(accessToken, `/calendars/primary/events?${query.toString()}`);
      if (response.status === 410) throw new SyncTokenExpired();
      if (response.status === 401) throw new SignInFailed();
      if (!response.ok) throw await failed(response, "events.list");
      return EventPage.parse(await response.json());
    },
    watch: async (accessToken, channel) => {
      const response = await call(accessToken, "/calendars/primary/events/watch", {
        method: "POST",
        body: JSON.stringify({ ...channel, type: "web_hook" }),
      });
      if (!response.ok) throw await failed(response, "events.watch");
      const { resourceId, expiration } = Channel.parse(await response.json());
      return { resourceId, expiresAt: new Date(expiration) };
    },
    stop: async (accessToken, channel) => {
      const response = await call(accessToken, "/channels/stop", {
        method: "POST",
        body: JSON.stringify(channel),
      });
      if (!response.ok && response.status !== 404) throw await failed(response, "channels.stop");
    },
  };
};

export const createCalendar = (
  settings: GoogleSettings & { readonly sealKey: Buffer },
  publicUrl: string,
) => ({
  google: googleCalendar(settings),
  sealer: createSealer(settings.sealKey),
  webhookUrl: new URL("/webhooks/google-calendar", publicUrl).href,
});
