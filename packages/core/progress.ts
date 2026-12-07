import type { Area } from "@upbloom/contract";
import { Day } from "@upbloom/contract/plan";
import type { SignalKind } from "@upbloom/contract/progress";

export interface CountedSignal {
  readonly kind: SignalKind;
  readonly day: Day;
  readonly value: number;
}

interface Rule {
  readonly area: Area;
  readonly weight: number;
  readonly combine: "sum" | "mean";
  readonly fraction: (value: number, earlier: readonly number[]) => number | null;
}

const mean = (values: readonly number[]) =>
  values.length === 0 ? null : values.reduce((a, b) => a + b, 0) / values.length;

const towards =
  (target: number) =>
  (value: number): number =>
    Math.min(value / target, 1);

const outOfTen = (value: number) => Math.min(value / 10, 1);

const steadyBedtime = (value: number, earlier: readonly number[]) => {
  const usual = mean(earlier.slice(-7));
  return usual === null ? 1 : 1 - Math.min(Math.abs(value - usual) / 60, 1);
};

const againstBaseline = (value: number, earlier: readonly number[]) => {
  const baseline = mean(earlier.slice(-30));
  return baseline === null || baseline === 0 ? null : Math.min(value / baseline, 1);
};

const rules: Record<SignalKind, Rule> = {
  sleep_minutes: { area: "body", weight: 35, combine: "sum", fraction: towards(450) },
  bedtime_minutes: { area: "body", weight: 15, combine: "mean", fraction: steadyBedtime },
  hrv_ms: { area: "body", weight: 20, combine: "mean", fraction: againstBaseline },
  active_minutes: { area: "body", weight: 30, combine: "sum", fraction: towards(30) },
  reading_pages: { area: "mind", weight: 35, combine: "sum", fraction: towards(20) },
  deep_work_minutes: { area: "mind", weight: 35, combine: "sum", fraction: towards(90) },
  clarity_checkin: { area: "mind", weight: 30, combine: "mean", fraction: outOfTen },
  people_minutes: { area: "spirit", weight: 35, combine: "sum", fraction: towards(60) },
  alignment_checkin: { area: "spirit", weight: 35, combine: "mean", fraction: outOfTen },
  energy_checkin: { area: "spirit", weight: 15, combine: "mean", fraction: outOfTen },
  reflection_minutes: { area: "spirit", weight: 15, combine: "sum", fraction: towards(10) },
  craft_minutes: { area: "work", weight: 40, combine: "sum", fraction: towards(180) },
};

export const areaOf = (kind: SignalKind): Area => rules[kind].area;

export const bonus = { todoDone: 5, goalFinished: 10 } as const;

export interface DailyScore {
  readonly score: number | null;
  readonly thin: boolean;
}

/**
 * One Area's Daily score. `signals` holds the day and up to 30 days before it, all You or
 * Verified. A missing Signal's weight is spread across the ones that came in.
 */
export const dailyScore = (
  area: Area,
  day: Day,
  signals: readonly CountedSignal[],
  bonusPoints: number,
): DailyScore => {
  let weighted = 0;
  let weights = 0;
  let kinds = 0;
  for (const [kind, rule] of Object.entries(rules)) {
    if (rule.area !== area) continue;
    const ofKind = signals.filter((s) => s.kind === kind);
    const todays = ofKind.filter((s) => s.day === day).map((s) => s.value);
    if (todays.length === 0) continue;
    kinds += 1;
    const value = rule.combine === "sum" ? todays.reduce((a, b) => a + b, 0) : (mean(todays) ?? 0);
    const earlier = dailyValues(
      ofKind.filter((s) => s.day < day),
      rule.combine,
    );
    const fraction = rule.fraction(value, earlier);
    if (fraction === null) continue;
    weighted += rule.weight * fraction;
    weights += rule.weight;
  }
  const base = weights === 0 ? null : (100 * weighted) / weights;
  if (base === null && bonusPoints === 0) return { score: null, thin: true };
  return { score: Math.round(Math.min(100, (base ?? 0) + bonusPoints)), thin: kinds < 2 };
};

const dailyValues = (signals: readonly CountedSignal[], combine: Rule["combine"]) => {
  const byDay = new Map<Day, number[]>();
  for (const s of signals) byDay.set(s.day, [...(byDay.get(s.day) ?? []), s.value]);
  return [...byDay.keys()].sort().map((d) => {
    const values = byDay.get(d) ?? [];
    return combine === "sum" ? values.reduce((a, b) => a + b, 0) : (mean(values) ?? 0);
  });
};

export const daysBefore = (day: Day, n: number): Day => {
  const at = new Date(`${day}T00:00:00Z`);
  at.setUTCDate(at.getUTCDate() - n);
  return Day.parse(at.toISOString().slice(0, 10));
};

/** Average of the scored days in the `length` days ending on `day`. */
export const windowAverage = (
  day: Day,
  length: number,
  scores: readonly { day: Day; score: number }[],
): number | null => {
  const from = daysBefore(day, length - 1);
  const inside = scores.filter((s) => s.day >= from && s.day <= day).map((s) => s.score);
  const average = mean(inside);
  return average === null ? null : Math.round(average * 10) / 10;
};

export const levelScore = (average90: number | null): number | null =>
  average90 === null ? null : Math.round((1 + (3 * average90) / 100) * 100) / 100;
