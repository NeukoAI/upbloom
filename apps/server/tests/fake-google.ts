import { z } from "zod";

interface FakeEvent {
  readonly id: string;
  readonly summary: string;
  readonly start: { dateTime?: string; date?: string };
  readonly end: { dateTime?: string; date?: string };
  readonly status?: string;
}

interface Calendar {
  readonly changes: { event: FakeEvent; version: number }[];
  version: number;
  revoked: boolean;
  expireSyncTokens: boolean;
  readonly watches: string[];
  readonly stopped: string[];
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const Watch = z.object({ id: z.string(), address: z.url(), token: z.string() });
const Stop = z.object({ id: z.string() });

/** Google's token and Calendar endpoints, in memory. A code "code:x" signs in calendar "x". */
export const fakeGoogle = () => {
  const calendars = new Map<string, Calendar>();
  const calendar = (name: string): Calendar => {
    const found = calendars.get(name);
    if (found !== undefined) return found;
    const made: Calendar = {
      changes: [],
      version: 0,
      revoked: false,
      expireSyncTokens: false,
      watches: [],
      stopped: [],
    };
    calendars.set(name, made);
    return made;
  };

  const fetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = new URL(input instanceof Request ? input.url : input);
    const sent = init?.body;
    const body = typeof sent === "string" || sent instanceof URLSearchParams ? sent.toString() : "";
    if (url.host === "oauth2.googleapis.com") {
      const form = new URLSearchParams(body);
      const name = (form.get("code") ?? form.get("refresh_token") ?? "").split(":")[1] ?? "";
      if (calendar(name).revoked) return json({ error: "invalid_grant" }, 400);
      return json({ access_token: `access:${name}`, refresh_token: `refresh:${name}` });
    }
    const auth = new Headers(init?.headers).get("authorization") ?? "";
    const cal = calendar(auth.split(":")[1] ?? "");
    if (url.pathname.endsWith("/events/watch")) {
      const watch = Watch.parse(await new Response(body).json());
      cal.watches.push(watch.token);
      return json({ resourceId: `res-${watch.id}`, expiration: String(Date.now() + 7 * 86400000) });
    }
    if (url.pathname.endsWith("/channels/stop")) {
      cal.stopped.push(Stop.parse(await new Response(body).json()).id);
      return json({});
    }
    const syncToken = url.searchParams.get("syncToken");
    if (syncToken !== null && cal.expireSyncTokens) {
      cal.expireSyncTokens = false;
      return json({ error: { code: 410 } }, 410);
    }
    const since = syncToken === null ? 0 : Number(syncToken.slice(1));
    const latest = new Map<string, { event: FakeEvent; version: number }>();
    for (const change of cal.changes)
      if (change.version > since) latest.set(change.event.id, change);
    const items = [...latest.values()]
      .map((c) => c.event)
      .filter((e) => syncToken !== null || e.status !== "cancelled");
    const offset = Number(url.searchParams.get("pageToken") ?? "0");
    const page = items.slice(offset, offset + 2);
    const more = offset + 2 < items.length;
    return json({
      items: page,
      ...(more
        ? { nextPageToken: String(offset + 2) }
        : { nextSyncToken: `v${String(cal.version)}` }),
    });
  };

  return {
    fetch,
    calendar,
    put: (name: string, event: FakeEvent) => {
      const cal = calendar(name);
      cal.version += 1;
      cal.changes.push({ event, version: cal.version });
    },
  };
};
