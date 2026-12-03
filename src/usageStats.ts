// Skill usage stats — local only, stored in VS Code globalState by the
// extension host. Pure functions over a plain record, so they are unit
// testable without VS Code. Nothing is ever sent anywhere.
import type { Skill } from './skills';

export interface SkillUsage {
  count: number;
  /** ISO timestamp of the most recent use. */
  lastUsed: string;
  /** Per-day use counts ("YYYY-MM-DD" -> uses), for the 7-day dashboard. */
  days?: Record<string, number>;
}

export type UsageStats = Record<string, SkillUsage>;

function dayKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Record one use of a skill. `now` is injectable for tests. */
export function recordUse(stats: UsageStats, name: string, now = new Date()): UsageStats {
  const next: UsageStats = { ...stats };
  const prev = next[name];
  const days = { ...(prev?.days || {}) };
  const key = dayKey(now);
  days[key] = (days[key] || 0) + 1;
  next[name] = { count: (prev?.count || 0) + 1, lastUsed: now.toISOString(), days };
  return next;
}

export function getUseCount(stats: UsageStats, name: string): number {
  return stats[name]?.count || 0;
}

/** Most-used skills, best first, capped at `limit`. Only skills that exist are returned. */
export function getMostUsed(stats: UsageStats, skills: Skill[], limit = 5): Array<{ skill: Skill; count: number; lastUsed: string }> {
  const byName = new Map(skills.map((s) => [s.name, s]));
  return Object.entries(stats)
    .map(([name, usage]) => ({ name, ...usage }))
    .filter((e) => byName.has(e.name))
    .sort((a, b) => b.count - a.count || b.lastUsed.localeCompare(a.lastUsed))
    .slice(0, limit)
    .map((e) => ({ skill: byName.get(e.name)!, count: e.count, lastUsed: e.lastUsed }));
}

/** Sort a skill list by usage (most used first); unused skills keep their original order after the used ones. */
export function sortSkillsByUsage(skills: Skill[], stats: UsageStats): Skill[] {
  return [...skills].sort((a, b) => getUseCount(stats, b.name) - getUseCount(stats, a.name));
}

export interface DashboardDay {
  date: string;
  count: number;
}

export interface DashboardData {
  totalUses: number;
  top: Array<{ name: string; count: number; lastUsed: string }>;
  /** Last 7 calendar days ending today (UTC), oldest first. */
  last7Days: DashboardDay[];
  /** True when there is nothing to show yet. */
  empty: boolean;
}

/** Build the usage dashboard numbers from stored stats. `now` injectable for tests. */
export function buildUsageDashboardData(stats: UsageStats, now = new Date()): DashboardData {
  let totalUses = 0;
  for (const usage of Object.values(stats)) {
    totalUses += usage.count || 0;
  }
  const top = Object.entries(stats)
    .map(([name, usage]) => ({ name, count: usage.count || 0, lastUsed: usage.lastUsed }))
    .sort((a, b) => b.count - a.count || b.lastUsed.localeCompare(a.lastUsed))
    .slice(0, 5);
  const last7Days: DashboardDay[] = [];
  for (let i = 6; i >= 0; i--) {
    const day = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
    const key = dayKey(day);
    let count = 0;
    for (const usage of Object.values(stats)) {
      count += usage.days?.[key] || 0;
    }
    last7Days.push({ date: key, count });
  }
  return { totalUses, top, last7Days, empty: totalUses === 0 };
}
