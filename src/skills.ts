// Pure skill logic for S-4KX — no `vscode` import here so it can be unit-tested
// with plain Node. The VS Code wiring lives in extension.ts / skillsTree.ts.
import bundledData from './skills-data.json';
import chainsData from './chains.json';

export interface Skill {
  name: string;
  category: string;
  description: string;
  banglaDescription: string;
  instructions: string;
  custom?: boolean;
  /** Where this skill came from: the shipped bundle, a GitHub source, or the user. */
  source?: 'bundled' | 'github' | 'custom';
  /** Human-readable source label shown in the tree, e.g. "bundled" or "owner/repo". */
  sourceLabel?: string;
  /** Source labels of other sources that also had a skill with this name (dropped by dedupe). */
  conflicts?: string[];
}

export interface Chain {
  id: string;
  name: string;
  banglaDescription: string;
  steps: string[];
}

export interface FetchedSkill {
  name: string;
  description: string;
  instructions: string;
}

/** The 30 bundled skills shipped with the extension. Always available offline. */
export function getBundledSkills(): Skill[] {
  return (bundledData as unknown as { skills: Skill[] }).skills.map((s) => ({
    ...s,
    source: 'bundled' as const,
    sourceLabel: 'bundled'
  }));
}

/** Version string recorded in the bundled skills data (e.g. "1.3.1"). */
export function getBundledVersion(): string {
  const data = bundledData as unknown as { version?: unknown };
  return typeof data.version === 'string' ? data.version : '';
}

/** The skill chains shipped with the extension. */
export function getChains(): Chain[] {
  return (chainsData as unknown as Chain[]).map((c) => ({ ...c, steps: [...c.steps] }));
}

export function getChainById(id: string): Chain | undefined {
  return getChains().find((c) => c.id === id);
}

/** All distinct categories, in a stable order. */
export function getCategories(skills: Skill[]): string[] {
  const seen = new Set<string>();
  for (const s of skills) {
    if (!seen.has(s.category)) {
      seen.add(s.category);
    }
  }
  return [...seen];
}

export function getSkillByName(skills: Skill[], name: string): Skill | undefined {
  const wanted = name.trim().toLowerCase();
  return skills.find((s) => s.name.toLowerCase() === wanted);
}

/** Substring search over name, category, English + Bangla description. */
export function searchSkills(skills: Skill[], query: string): Skill[] {
  const q = query.trim().toLowerCase();
  if (!q) {
    return [...skills];
  }
  return skills.filter(
    (s) =>
      s.name.toLowerCase().includes(q) ||
      s.category.toLowerCase().includes(q) ||
      s.description.toLowerCase().includes(q) ||
      s.banglaDescription.toLowerCase().includes(q)
  );
}

/**
 * File extension (no dot, lower-case) -> skill names, in priority order.
 * Used by the auto-suggest status bar item.
 */
export const EXTENSION_SKILL_MAP: Record<string, string[]> = {
  js: ['mern-stack', 'nestjs-backend', 'pern-stack', 'test-writer', 'code-reviewer'],
  jsx: ['mern-stack', 'pern-stack', 'ui-design', 'test-writer'],
  ts: ['nestjs-backend', 'mern-stack', 'pern-stack', 'test-writer', 'code-reviewer'],
  tsx: ['mern-stack', 'pern-stack', 'ui-design', 'test-writer'],
  py: ['fastapi-stack', 'bangla-llm-train', 'test-writer', 'code-reviewer'],
  go: ['go-backend', 'test-writer', 'api-tester'],
  dart: ['flutter-app', 'test-writer'],
  java: ['code-reviewer', 'test-writer', 'security-audit'],
  kt: ['code-reviewer', 'test-writer'],
  rb: ['code-reviewer', 'test-writer'],
  php: ['code-reviewer', 'test-writer', 'security-audit'],
  rs: ['code-reviewer', 'test-writer', 'security-audit'],
  c: ['code-reviewer', 'test-writer', 'security-audit'],
  cpp: ['code-reviewer', 'test-writer', 'security-audit'],
  cs: ['code-reviewer', 'test-writer', 'security-audit'],
  swift: ['app-store-compliance', 'code-reviewer', 'test-writer'],
  md: ['docs-writer', 'github-viral', 'sdlc-planner'],
  html: ['ui-design', 'deploy-free', 'browser-automation'],
  css: ['ui-design', 'deploy-free'],
  scss: ['ui-design', 'deploy-free'],
  json: ['api-tester', 'mcp-builder', 'code-reviewer'],
  yaml: ['deploy-free', 'git-worktree'],
  yml: ['deploy-free', 'git-worktree'],
  sh: ['git-worktree', 'deploy-free', 'video-downloader'],
  ps1: ['git-worktree', 'deploy-free'],
  sql: ['pern-stack', 'fastapi-stack', 'code-reviewer'],
  m3u: ['iptv-stream-check'],
  m3u8: ['iptv-stream-check', 'video-downloader'],
  dockerfile: ['deploy-free', 'go-backend', 'fastapi-stack'],
  tf: ['deploy-free', 'security-audit']
};

const DEFAULT_SUGGESTIONS = ['stack-architect', 'sdlc-planner', 'quality-gate'];

/** Best matching skills for a file path (extension + file name). */
export function suggestSkillsForFile(skills: Skill[], filePath: string): Skill[] {
  const base = filePath.split(/[\\/]/).pop() || '';
  const lower = base.toLowerCase();
  let names: string[] | undefined;
  if (lower === 'dockerfile') {
    names = EXTENSION_SKILL_MAP.dockerfile;
  } else {
    const dot = lower.lastIndexOf('.');
    const ext = dot >= 0 ? lower.slice(dot + 1) : '';
    names = ext ? EXTENSION_SKILL_MAP[ext] : undefined;
  }
  const wanted = names || DEFAULT_SUGGESTIONS;
  const out: Skill[] = [];
  for (const n of wanted) {
    const skill = getSkillByName(skills, n);
    if (skill && !out.includes(skill)) {
      out.push(skill);
    }
  }
  return out;
}

/** Pure favorites toggle: returns a new list (star / unstar). */
export function toggleFavorite(favorites: string[], name: string): string[] {
  const list = [...favorites];
  const i = list.indexOf(name);
  if (i >= 0) {
    list.splice(i, 1);
  } else {
    list.push(name);
  }
  return list;
}

/** Pure "recently used" list: newest first, de-duplicated, capped at `max`. */
export function addToRecent(recent: string[], name: string, max = 10): string[] {
  return [name, ...recent.filter((n) => n !== name)].slice(0, max);
}

/** Resolve a chain's steps to real skills. Throws if a step is missing. */
export function resolveChain(chain: Chain, skills: Skill[]): Skill[] {
  const resolved: Skill[] = [];
  for (const step of chain.steps) {
    const skill = getSkillByName(skills, step);
    if (!skill) {
      throw new Error(`Chain "${chain.id}" references unknown skill "${step}"`);
    }
    resolved.push(skill);
  }
  return resolved;
}

export const CHAIN_STEP_SEPARATOR = '\n\n---\n\n';

/** One combined prompt for a whole chain, steps in order. */
export function buildChainPrompt(chain: Chain, skills: Skill[]): string {
  const steps = resolveChain(chain, skills);
  return steps
    .map(
      (skill, i) =>
        `## Step ${i + 1}: ${skill.name}\n${skill.description}\n\n${skill.instructions}`
    )
    .join(CHAIN_STEP_SEPARATOR);
}

/** Prompt that applies a skill to the user's selected code. */
export function buildSelectionPrompt(skill: Skill, selection: string, languageId: string): string {
  const fence = languageId ? '```' + languageId : '```';
  return [
    `Apply the "${skill.name}" skill to the code below.`,
    '',
    skill.description,
    '',
    skill.instructions,
    '',
    'Code to work on:',
    fence,
    selection,
    '```'
  ].join('\n');
}

/** Header + full instructions, as inserted into the editor. */
export function buildInsertText(skill: Skill): string {
  return `<!-- S-4KX skill: ${skill.name} — ${skill.banglaDescription} -->\n${skill.instructions}\n`;
}

/** Parse the upstream skills.json (ai-agent-skills repo) into name/description pairs. */
export function parseSkillsIndex(jsonText: string): Array<{ name: string; description: string }> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error('Downloaded skills index is not valid JSON');
  }
  if (!parsed || typeof parsed !== 'object' || !Array.isArray((parsed as { skills?: unknown }).skills)) {
    throw new Error('Downloaded skills index has no "skills" array');
  }
  const out: Array<{ name: string; description: string }> = [];
  for (const entry of (parsed as { skills: unknown[] }).skills) {
    if (
      entry &&
      typeof entry === 'object' &&
      typeof (entry as { name?: unknown }).name === 'string' &&
      typeof (entry as { description?: unknown }).description === 'string'
    ) {
      out.push({
        name: (entry as { name: string }).name,
        description: (entry as { description: string }).description
      });
    }
  }
  if (out.length === 0) {
    throw new Error('Downloaded skills index contains no usable skills');
  }
  return out;
}

/**
 * Merge fetched skills over the bundled ones. Fetched entries win;
 * bundled-only skills are kept. Returns the merged list plus counts.
 */
export function mergeFetchedSkills(
  bundled: Skill[],
  fetched: FetchedSkill[]
): { skills: Skill[]; added: number; updated: number } {
  const byName = new Map<string, Skill>();
  for (const s of bundled) {
    byName.set(s.name, { ...s });
  }
  let added = 0;
  let updated = 0;
  for (const f of fetched) {
    if (byName.has(f.name)) {
      const existing = byName.get(f.name)!;
      // Keep the existing skill's source/category/Bangla text; only the
      // description and instructions are refreshed from upstream.
      byName.set(f.name, { ...existing, description: f.description, instructions: f.instructions });
      updated++;
    } else {
      byName.set(f.name, {
        name: f.name,
        category: 'Other',
        description: f.description,
        banglaDescription: '',
        instructions: f.instructions,
        source: 'bundled',
        sourceLabel: 'bundled'
      });
      added++;
    }
  }
  const merged = [...byName.values()];
  // Keep the bundled order first, then any brand-new skills.
  const order = new Map(bundled.map((s, i) => [s.name, i]));
  merged.sort((a, b) => (order.get(a.name) ?? 1000) - (order.get(b.name) ?? 1000));
  return { skills: merged, added, updated };
}

/** Strip a leading YAML frontmatter block (`--- ... ---`) from a SKILL.md. */
export function stripFrontmatter(md: string): string {
  if (!md.startsWith('---')) {
    return md.trim();
  }
  const end = md.indexOf('\n---', 3);
  if (end === -1) {
    return md.trim();
  }
  return md.slice(end + 4).trim();
}
