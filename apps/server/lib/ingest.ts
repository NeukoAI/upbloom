import { countsTowardScore } from "@upbloom/contract";
import type { Ingested, NewSignal } from "@upbloom/contract/progress";
import type { Caller } from "../auth.ts";
import type { Store } from "./queue.ts";
import { requireGrant } from "./grants.ts";
import { once } from "./write.ts";

export const ingestSignals = async (
  store: Store,
  caller: Caller,
  opKey: string,
  signals: readonly NewSignal[],
): Promise<Ingested> => {
  await once(store, caller, opKey, async (tx, userId) => {
    await requireGrant(tx, caller, "add_signals");
    const stored = await tx
      .insertInto("signals")
      .values(
        signals.map((signal) => ({
          user_id: userId,
          kind: signal.kind,
          day: signal.day,
          value: signal.value,
          source: caller.actor,
          external_id: signal.external_id,
          provenance: caller.provenance,
        })),
      )
      .onConflict((oc) =>
        oc.columns(["user_id", "source", "external_id"]).doUpdateSet((eb) => ({
          kind: eb.ref("excluded.kind"),
          day: eb.ref("excluded.day"),
          value: eb.ref("excluded.value"),
          updated_at: new Date(),
        })),
      )
      .returning("id")
      .execute();
    return {
      targetId: stored[0]?.id ?? userId,
      action: "signals.added",
      scoreDays: countsTowardScore(caller.provenance) ? signals.map((s) => s.day) : [],
    };
  });
  return { count: signals.length };
};
