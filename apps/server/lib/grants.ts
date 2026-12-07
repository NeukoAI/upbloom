import { type AgentGrant, AgentList } from "@upbloom/contract/activity";
import type { UserTx } from "@upbloom/db";
import { asUser } from "@upbloom/db";
import type { Caller } from "../auth.ts";
import type { Store } from "./queue.ts";
import { Forbidden, once } from "./write.ts";

type Grant = "add_todos" | "add_signals";

const agentPrefix = "agent:";

const grantsOf = async (tx: UserTx, actor: string) => {
  const row = await tx
    .selectFrom("agent_grants")
    .select(["add_todos", "add_signals"])
    .where("actor", "=", actor)
    .executeTakeFirst();
  return row ?? { add_todos: true, add_signals: true };
};

const refusals: Record<Grant, string> = {
  add_todos: "The person turned off adding To-dos for this Agent.",
  add_signals: "The person turned off sending Signals for this Agent.",
};

export const requireGrant = async (tx: UserTx, caller: Caller, grant: Grant) => {
  if (!caller.actor.startsWith(agentPrefix)) return;
  if (!(await grantsOf(tx, caller.actor))[grant]) throw new Forbidden(refusals[grant]);
};

const toGrant = (actor: string, grants: Omit<AgentGrant, "agent">): AgentGrant => ({
  agent: actor.slice(agentPrefix.length),
  ...grants,
});

export const listAgents = (store: Store, caller: Caller) =>
  asUser(store.db, caller.claims, async (tx) => {
    const seen = await tx
      .selectFrom("activity_log")
      .select("actor")
      .distinct()
      .where("actor", "like", `${agentPrefix}%`)
      .execute();
    const saved = await tx.selectFrom("agent_grants").selectAll().execute();
    const actors = [...new Set([...seen.map((r) => r.actor), ...saved.map((r) => r.actor)])].sort();
    return AgentList.parse({
      agents: actors.map((actor) => {
        const row = saved.find((r) => r.actor === actor);
        return toGrant(actor, {
          add_todos: row?.add_todos ?? true,
          add_signals: row?.add_signals ?? true,
        });
      }),
    });
  });

export const changeGrant = async (
  store: Store,
  caller: Caller,
  opKey: string,
  agent: string,
  change: { readonly [G in Grant]?: boolean | undefined },
): Promise<AgentGrant> => {
  if (caller.provenance !== "you")
    throw new Forbidden("Only the person can change an Agent's access.");
  const actor = `${agentPrefix}${agent}`;
  await once(store, caller, opKey, async (tx, userId) => {
    const current = await grantsOf(tx, actor);
    const next = {
      add_todos: change.add_todos ?? current.add_todos,
      add_signals: change.add_signals ?? current.add_signals,
    };
    await tx
      .insertInto("agent_grants")
      .values({ user_id: userId, actor, ...next })
      .onConflict((oc) =>
        oc.columns(["user_id", "actor"]).doUpdateSet({ ...next, updated_at: new Date() }),
      )
      .execute();
    return { targetId: userId, action: "grants.changed" };
  });
  return asUser(store.db, caller.claims, async (tx) => toGrant(actor, await grantsOf(tx, actor)));
};
