import { z } from "zod";
import { Day, OpKey } from "./plan.ts";

export const ConnectorSource = z.enum(["google_calendar"]).meta({ id: "ConnectorSource" });
export type ConnectorSource = z.infer<typeof ConnectorSource>;

export const ConnectorState = z
  .enum(["connecting", "syncing", "connected", "needs_sign_in", "off"])
  .meta({ id: "ConnectorState" });
export type ConnectorState = z.infer<typeof ConnectorState>;

export const Connector = z
  .object({
    source: z.string().meta({ description: "Such as google_calendar. New Sources appear." }),
    state: ConnectorState,
    last_synced_at: z.iso.datetime({ offset: true }).nullable(),
  })
  .meta({ id: "Connector" });
export type Connector = z.infer<typeof Connector>;

export const ConnectorList = z
  .object({ connectors: z.array(Connector) })
  .meta({ id: "ConnectorList" });
export type ConnectorList = z.infer<typeof ConnectorList>;

export const ConnectGoogle = z
  .object({
    op_id: OpKey,
    server_auth_code: z
      .string()
      .min(1)
      .max(2000)
      .meta({ description: "From Google Sign-In with Upbloom's server client id." }),
    redirect_uri: z.string().max(500).default(""),
  })
  .meta({ id: "ConnectGoogle" });

export const TurnOff = z.object({ op_id: OpKey }).meta({ id: "TurnOff" });

export const ConnectorParams = z.object({ source: ConnectorSource });

export const EventId = z.uuid().brand<"EventId">().meta({ id: "EventId" });

export const Event = z
  .object({
    id: EventId,
    title: z.string(),
    day: Day,
    starts_at: z.iso
      .datetime({ offset: true })
      .nullable()
      .meta({ description: "Empty for an all-day Event." }),
    ends_at: z.iso.datetime({ offset: true }).nullable(),
    source: z.string(),
  })
  .meta({ id: "Event" });
export type Event = z.infer<typeof Event>;

export const EventList = z.object({ day: Day, events: z.array(Event) }).meta({ id: "EventList" });
export type EventList = z.infer<typeof EventList>;

export const EventListQuery = z.object({ day: Day.optional() });
