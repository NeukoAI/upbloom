import { randomUUID } from "node:crypto";
import { ConnectorList, EventList } from "@upbloom/contract/ingest";
import { afterAll, describe, expect, it } from "vitest";
import { app, call, close, google, opId, runJobs, tokenFor } from "./harness.ts";

afterAll(close);

const day = "2026-12-07";

const gym = {
  id: "gym",
  summary: "Gym",
  start: { dateTime: `${day}T07:00:00Z` },
  end: { dateTime: `${day}T08:00:00Z` },
};
const offsite = {
  id: "offsite",
  summary: "Offsite",
  start: { date: day },
  end: { date: "2026-12-08" },
};
const lunch = {
  id: "lunch",
  summary: "Lunch with Sam",
  start: { dateTime: `${day}T12:00:00Z` },
  end: { dateTime: `${day}T13:00:00Z` },
};

const connected = async () => {
  const name = randomUUID();
  const you = await tokenFor();
  for (const event of [gym, offsite, lunch]) google.put(name, event);
  const { status, json } = await call(you, "POST", "/v1/connectors/google_calendar", {
    op_id: opId(),
    server_auth_code: `code:${name}`,
  });
  expect(status).toBe(200);
  expect(ConnectorList.parse(json).connectors).toMatchObject([{ state: "connecting" }]);
  await runJobs();
  return { name, you };
};

const eventsOn = async (token: string) =>
  EventList.parse((await call(token, "GET", `/v1/events?day=${day}`)).json).events;

const stateOf = async (token: string) =>
  ConnectorList.parse((await call(token, "GET", "/v1/connectors")).json).connectors[0]?.state;

const notify = (token: string, state = "exists") =>
  app.request("/webhooks/google-calendar", {
    method: "POST",
    headers: { "x-goog-channel-token": token, "x-goog-resource-state": state },
  });

describe("Google Calendar", () => {
  it("reads every page of the calendar into Events and watches for changes", async () => {
    const { name, you } = await connected();
    expect(await stateOf(you)).toBe("connected");
    const events = await eventsOn(you);
    expect(events.map((e) => e.title)).toEqual(["Gym", "Lunch with Sam", "Offsite"]);
    expect(events.find((e) => e.title === "Offsite")).toMatchObject({ starts_at: null });
    expect(google.calendar(name).watches).toHaveLength(1);
  });

  it("picks up only what changed when Google says the calendar changed", async () => {
    const { name, you } = await connected();
    google.put(name, { ...gym, summary: "Gym, legs" });
    google.put(name, { ...lunch, status: "cancelled" });
    const response = await notify(google.calendar(name).watches[0] ?? "");
    expect(response.status).toBe(204);
    await runJobs();
    expect((await eventsOn(you)).map((e) => e.title)).toEqual(["Gym, legs", "Offsite"]);
  });

  it("reads everything again when Google drops the sync token", async () => {
    const { name, you } = await connected();
    google.calendar(name).expireSyncTokens = true;
    google.put(name, { ...offsite, summary: "Offsite, day 1" });
    await notify(google.calendar(name).watches[0] ?? "");
    await runJobs();
    expect((await eventsOn(you)).map((e) => e.title)).toContain("Offsite, day 1");
    expect(await stateOf(you)).toBe("connected");
  });

  it("asks the person to sign in again when Google refuses the token, and stops retrying", async () => {
    const { name, you } = await connected();
    google.calendar(name).revoked = true;
    await notify(google.calendar(name).watches[0] ?? "");
    await runJobs();
    expect(await stateOf(you)).toBe("needs_sign_in");
    google.put(name, { ...gym, summary: "Gym, arms" });
    await notify(google.calendar(name).watches[0] ?? "");
    await runJobs();
    expect((await eventsOn(you)).map((e) => e.title)).toContain("Gym");
  });

  it("stops the watch and forgets the sign-in when turned off", async () => {
    const { name, you } = await connected();
    const { json } = await call(you, "POST", "/v1/connectors/google_calendar/off", {
      op_id: opId(),
    });
    expect(ConnectorList.parse(json).connectors).toMatchObject([{ state: "off" }]);
    await runJobs();
    expect(google.calendar(name).stopped).toHaveLength(1);
  });

  it("tells the person when Google refuses the sign-in", async () => {
    const name = randomUUID();
    google.calendar(name).revoked = true;
    const { status } = await call(await tokenFor(), "POST", "/v1/connectors/google_calendar", {
      op_id: opId(),
      server_auth_code: `code:${name}`,
    });
    expect(status).toBe(409);
  });

  it("ignores a notice with a forged channel token", async () => {
    const { name } = await connected();
    const real = google.calendar(name).watches[0] ?? "";
    const forged = `${randomUUID()}.${real.split(".")[1] ?? ""}`;
    expect((await notify(forged)).status).toBe(404);
    expect((await notify(real, "sync")).status).toBe(204);
  });

  it("keeps Events from another person, and Agents from connecting", async () => {
    await connected();
    expect(await eventsOn(await tokenFor())).toEqual([]);
    const agent = await tokenFor({ clientId: "claude" });
    const { status } = await call(agent, "POST", "/v1/connectors/google_calendar", {
      op_id: opId(),
      server_auth_code: "code:x",
    });
    expect(status).toBe(403);
  });
});
