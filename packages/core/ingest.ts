import type { ConnectorState } from "@upbloom/contract/ingest";

export type ConnectorStep = "sync_started" | "synced" | "sign_in_failed" | "turned_off";

const steps: Record<ConnectorState, Partial<Record<ConnectorStep, ConnectorState>>> = {
  connecting: { sync_started: "syncing", sign_in_failed: "needs_sign_in", turned_off: "off" },
  syncing: { synced: "connected", sign_in_failed: "needs_sign_in", turned_off: "off" },
  connected: { sync_started: "syncing", sign_in_failed: "needs_sign_in", turned_off: "off" },
  needs_sign_in: { turned_off: "off" },
  off: {},
};

/** Signing in starts a Connector over from any state. */
export const signedIn: ConnectorState = "connecting";

/** The Connector transition table. Undefined means the step does not apply. */
export const nextConnectorState = (
  state: ConnectorState,
  step: ConnectorStep,
): ConnectorState | undefined => steps[state][step];
