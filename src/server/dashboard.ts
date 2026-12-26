import { and, isNotNull, eq } from "drizzle-orm";
import { db } from "../db";
import { stories } from "../db/schema";
import { compare, inPeriod, stalled, summarize, weekly } from "../domain/metrics";
import { requireMember, type SessionUser } from "./auth";
import { ApiError } from "./http";
import type { Filters } from "./schemas";
import { periods } from "./squads";
import { loadFacts } from "./stories";
import { appTimeZone } from "./timezone";

export async function filteredFacts(squadId: string, f: Filters) {
  const all = await loadFacts(squadId, f);
  return { all, inRange: all.filter((s) => inPeriod(s, f.from, f.to, appTimeZone())) };
}

export async function dashboard(user: SessionUser, squadId: string, f: Filters) {
  await requireMember(user.id, squadId);
  const [{ all, inRange }, skills] = await Promise.all([
    filteredFacts(squadId, f),
    db()
      .selectDistinct({ skill: stories.skillUsed })
      .from(stories)
      .where(and(eq(stories.squadId, squadId), isNotNull(stories.skillUsed)))
      .orderBy(stories.skillUsed),
  ]);
  return {
    summary: summarize(inRange),
    // Fotografia de agora: o recorte de período esconderia justamente as mais antigas.
    stalled: stalled(all, new Date()),
    skills: skills.map((s) => s.skill!),
    timeZone: appTimeZone(),
  };
}
export type DashboardData = Awaited<ReturnType<typeof dashboard>>;

export async function dashboardCompare(
  user: SessionUser,
  squadId: string,
  f: Filters,
  chosen: { baselineId: string | null; pilotId: string | null },
) {
  const list = await periods(user, squadId);
  const pick = (kind: "baseline" | "pilot", id: string | null) => {
    if (!id) return list.findLast((p) => p.kind === kind) ?? null;
    const p = list.find((x) => x.id === id);
    if (!p) throw new ApiError("NOT_FOUND", "Período não encontrado.");
    return p;
  };
  const baseline = pick("baseline", chosen.baselineId);
  const pilot = pick("pilot", chosen.pilotId);
  if (!baseline || !pilot) return { baseline, pilot, rows: null };

  const all = await loadFacts(squadId, f);
  const of = (p: { startsOn: string; endsOn: string }) =>
    summarize(all.filter((s) => inPeriod(s, p.startsOn, p.endsOn, appTimeZone())));
  const b = of(baseline);
  const p = of(pilot);
  return {
    baseline: { ...baseline, counts: b.counts },
    pilot: { ...pilot, counts: p.counts },
    rows: compare(b, p),
  };
}
export type CompareData = Awaited<ReturnType<typeof dashboardCompare>>;

export async function dashboardWeekly(user: SessionUser, squadId: string, f: Filters) {
  await requireMember(user.id, squadId);
  const { inRange } = await filteredFacts(squadId, f);
  return weekly(inRange, appTimeZone());
}
export type WeeklyData = Awaited<ReturnType<typeof dashboardWeekly>>;
