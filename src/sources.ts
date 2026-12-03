// Skill Sources — load skills from ANY GitHub repo, not just ai-agent-skills.
// Pure logic (node fs / fetch injection only), so unit tests can use fake
// fetchers and temp folders. No `vscode` import here.
//
// A source is a GitHub repo (owner/repo), a branch (default "main") and an
// optional subfolder (e.g. "skills/"). Skills are discovered in two ways:
//   1. If <subfolder>/skills.json exists, its "skills" array gives the names.
//   2. Otherwise the Contents API listing of <subfolder> is scanned for
//      directories, each expected to contain a SKILL.md.
// Each skill's SKILL.md is then fetched from raw.githubusercontent.com and
// parsed (frontmatter name/description, else first H1 + first paragraph).
// Unauthenticated GitHub API calls are rate-limited (60/hour); a 403 is
// reported as a rate-limit error and never crashes the extension — the
// caller keeps the bundled skills and any cached source skills.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseSkillsIndex, stripFrontmatter } from './skills';
import type { Skill } from './skills';

export interface SkillSource {
  id: string;
  owner: string;
  repo: string;
  branch: string;
  /** Subfolder inside the repo that holds the skills, e.g. "skills" or "". */
  subfolder: string;
  enabled: boolean;
  addedAt: string;
}

export type Fetcher = (url: string) => Promise<string>;

export const DEFAULT_BRANCH = 'main';
/** Hard cap so a huge repo cannot flood the tree or the API. */
export const MAX_SKILLS_PER_SOURCE = 100;

export function skillSourceId(owner: string, repo: string, branch: string, subfolder: string): string {
  return `${owner.toLowerCase()}/${repo.toLowerCase()}@${branch.toLowerCase()}:${subfolder.trim().replace(/^\/+|\/+$/g, '')}`;
}

/** Short label shown in the tree, e.g. "owner/repo". */
export function skillSourceLabel(source: SkillSource): string {
  return `${source.owner}/${source.repo}`;
}

function cleanSegment(value: string): string {
  return value.trim().replace(/^\/+|\/+$/g, '');
}

/**
 * Parse a user-typed source: "owner/repo" or a full GitHub URL such as
 * "https://github.com/owner/repo" / ".../tree/main/skills". Branch and
 * subfolder may also be given separately; the URL form wins when present.
 * Throws on anything that is not a plausible owner/repo pair.
 */
export function parseSkillSourceInput(input: string, branch = DEFAULT_BRANCH, subfolder = ''): SkillSource {
  let text = input.trim().replace(/\.git$/i, '').replace(/\/+$/, '');
  text = text.replace(/^https?:\/\/(www\.)?github\.com\//i, '');
  const parts = text.split('/').filter((p) => p.length > 0);
  if (parts.length < 2) {
    throw new Error('Enter a source as "owner/repo", e.g. "tunnabri-ops/ai-agent-skills".');
  }
  const owner = parts[0];
  const repo = parts[1];
  if (!/^[A-Za-z0-9_.-]+$/.test(owner) || !/^[A-Za-z0-9_.-]+$/.test(repo)) {
    throw new Error('Owner and repo names may only contain letters, digits, ".", "_" and "-".');
  }
  let finalBranch = cleanSegment(branch) || DEFAULT_BRANCH;
  let finalSubfolder = cleanSegment(subfolder);
  // ".../tree/<branch>/<subfolder...>" form.
  if (parts[2] === 'tree' && parts.length >= 4) {
    finalBranch = cleanSegment(parts[3]);
    finalSubfolder = cleanSegment(parts.slice(4).join('/'));
  }
  if (!/^[A-Za-z0-9_.\-/]+$/.test(finalBranch) || finalBranch.includes('..')) {
    throw new Error('Branch name is not valid.');
  }
  if (finalSubfolder && (!/^[A-Za-z0-9_.\-/]+$/.test(finalSubfolder) || finalSubfolder.includes('..'))) {
    throw new Error('Subfolder path is not valid.');
  }
  return {
    id: skillSourceId(owner, repo, finalBranch, finalSubfolder),
    owner,
    repo,
    branch: finalBranch,
    subfolder: finalSubfolder,
    enabled: true,
    addedAt: new Date().toISOString()
  };
}

/** GitHub Contents API URL for a source's skill folder. */
export function contentsApiUrl(source: SkillSource): string {
  const base = `https://api.github.com/repos/${source.owner}/${source.repo}/contents`;
  const path = source.subfolder ? `/${encodeURIComponent(source.subfolder).replace(/%2F/g, '/')}` : '';
  return `${base}${path}?ref=${encodeURIComponent(source.branch)}`;
}

/** Raw URL of a skill's SKILL.md inside a source repo. */
export function rawSkillUrl(source: SkillSource, skillName: string): string {
  const folder = source.subfolder ? `${source.subfolder.replace(/\/+$/, '')}/` : '';
  return `https://raw.githubusercontent.com/${source.owner}/${source.repo}/${source.branch}/${folder}${skillName}/SKILL.md`;
}

/** Raw URL of a source's skills.json index, if it has one. */
export function rawIndexUrl(source: SkillSource): string {
  const folder = source.subfolder ? `${source.subfolder.replace(/\/+$/, '')}/` : '';
  return `https://raw.githubusercontent.com/${source.owner}/${source.repo}/${source.branch}/${folder}skills.json`;
}

/** "owner/repo" (or a full GitHub URL) -> true when it looks like a repo. */
export function isValidSourceInput(input: string): boolean {
  try {
    parseSkillSourceInput(input);
    return true;
  } catch {
    return false;
  }
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

function parseFrontmatter(md: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!md.startsWith('---')) {
    return out;
  }
  const end = md.indexOf('\n---', 3);
  if (end === -1) {
    return out;
  }
  for (const line of md.slice(3, end).split('\n')) {
    const colon = line.indexOf(':');
    if (colon > 0) {
      out[line.slice(0, colon).trim().toLowerCase()] = line.slice(colon + 1).trim().replace(/^['"]|['"]$/g, '');
    }
  }
  return out;
}

export interface ParsedSkillMarkdown {
  name: string;
  description: string;
  instructions: string;
}

/**
 * Parse one SKILL.md file. Name/description come from YAML frontmatter
 * when present; otherwise the first "# Heading" becomes the name (slugified)
 * and the first paragraph becomes the description. Instructions are the
 * file with frontmatter stripped. `fallbackName` is used when no name can
 * be found anywhere (e.g. the folder name).
 */
export function parseSkillMarkdown(md: string, fallbackName: string): ParsedSkillMarkdown {
  const frontmatter = parseFrontmatter(md);
  const body = stripFrontmatter(md);
  let name = frontmatter.name || '';
  let description = frontmatter.description || '';
  if (!name || !description) {
    const lines = body.split('\n');
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) {
        continue;
      }
      if (!name && line.startsWith('# ')) {
        name = slugify(line.slice(2).trim()) || name;
        continue;
      }
      if (line.startsWith('#')) {
        continue;
      }
      if (!description) {
        description = line.replace(/[*_`#]/g, '').trim();
      }
      if (name && description) {
        break;
      }
    }
  }
  if (!name) {
    name = slugify(fallbackName) || 'unnamed-skill';
  }
  if (!description) {
    description = `Skill "${name}" from a GitHub skill source.`;
  }
  return { name, description, instructions: body };
}

function describeFetchError(source: SkillSource, err: unknown): Error {
  const message = err instanceof Error ? err.message : String(err);
  if (/HTTP 403/.test(message)) {
    return new Error(
      `GitHub API rate limit reached for ${skillSourceLabel(source)} (unauthenticated requests are limited to 60/hour). Try again later — your bundled skills still work.`
    );
  }
  if (/HTTP 404/.test(message)) {
    return new Error(
      `Skill source ${skillSourceLabel(source)} was not found (branch "${source.branch}"${source.subfolder ? ` or folder "${source.subfolder}"` : ''} does not exist).`
    );
  }
  return new Error(`Could not load skills from ${skillSourceLabel(source)}: ${message}`);
}

export interface FetchSourceResult {
  skills: Skill[];
  /** Skill names discovered (index or directory scan). */
  discovered: number;
  /** Skills whose SKILL.md was actually fetched and parsed. */
  fetched: number;
  /** Discovered entries skipped (no SKILL.md found). */
  skipped: number;
}

/**
 * Fetch every skill of one source. Uses skills.json when the source has
 * one (fetched from the raw URL); otherwise scans the Contents API listing
 * for directories. Rejects on network/rate-limit/not-found errors — the
 * caller must keep the old data in that case.
 */
export async function fetchSourceSkills(source: SkillSource, fetcher: Fetcher): Promise<FetchSourceResult> {
  const label = skillSourceLabel(source);
  let names: string[] = [];
  let descriptions = new Map<string, string>();
  try {
    // Prefer an index file: one extra request saves a directory scan.
    try {
      const indexText = await fetcher(rawIndexUrl(source));
      const index = parseSkillsIndex(indexText);
      names = index.map((e) => e.name);
      descriptions = new Map(index.map((e) => [e.name, e.description]));
    } catch (indexErr) {
      // No usable index — fall back to scanning the folder listing.
      // A 404 for the index file is expected for repos without one; a
      // 403 (rate limit) must still surface, so rethrow it.
      if (indexErr instanceof Error && /HTTP 403/.test(indexErr.message)) {
        throw indexErr;
      }
      const listingText = await fetcher(contentsApiUrl(source));
      let listing: unknown;
      try {
        listing = JSON.parse(listingText);
      } catch {
        throw new Error(`GitHub returned an invalid folder listing for ${label}`);
      }
      if (!Array.isArray(listing)) {
        throw new Error(`GitHub returned an unexpected folder listing for ${label}`);
      }
      names = listing
        .filter(
          (e): e is { type: string; name: string } =>
            !!e && typeof e === 'object' && (e as { type?: unknown }).type === 'dir' && typeof (e as { name?: unknown }).name === 'string'
        )
        .map((e) => e.name);
    }
  } catch (err) {
    throw describeFetchError(source, err);
  }

  names = names.slice(0, MAX_SKILLS_PER_SOURCE);
  const skills: Skill[] = [];
  let skipped = 0;
  for (const name of names) {
    try {
      const md = await fetcher(rawSkillUrl(source, name));
      const parsed = parseSkillMarkdown(md, name);
      skills.push({
        name: parsed.name,
        category: 'Other',
        description: descriptions.get(name) || parsed.description,
        banglaDescription: '',
        instructions: parsed.instructions,
        source: 'github',
        sourceLabel: label
      });
    } catch (err) {
      // A folder without a SKILL.md (or a removed skill) is skipped, not
      // fatal — curated packs in particular list repos that mix skill
      // folders with other directories. Rate-limit errors still abort.
      if (err instanceof Error && /HTTP 403/.test(err.message)) {
        throw describeFetchError(source, err);
      }
      skipped++;
      continue;
    }
  }
  return { skills, discovered: names.length, fetched: skills.length, skipped };
}

/**
 * Dedupe skills by (lower-case) name. The input order is the priority
 * order — the first skill with a name wins (callers pass custom skills,
 * then source skills in source order, then bundled skills last). The
 * winning skill records the dropped sources in `conflicts` so the tree
 * can show a "also in …" note.
 */
export function dedupeSkills(skills: Skill[]): Skill[] {
  const seen = new Map<string, Skill>();
  for (const skill of skills) {
    const key = skill.name.toLowerCase();
    const existing = seen.get(key);
    if (!existing) {
      seen.set(key, { ...skill, conflicts: [] });
      continue;
    }
    const droppedLabel = skill.sourceLabel || skill.source || 'unknown source';
    const keptLabel = existing.sourceLabel || existing.source || 'unknown source';
    if (droppedLabel !== keptLabel && !existing.conflicts!.includes(droppedLabel)) {
      existing.conflicts!.push(droppedLabel);
    }
  }
  return [...seen.values()];
}

/**
 * Diff two skill lists by name + instructions, for the update notice:
 * which skills are new, which changed, which disappeared.
 */
export interface SkillDiff {
  added: string[];
  updated: string[];
  removed: string[];
  unchanged: number;
}

export function diffSkillSets(oldSkills: Skill[], newSkills: Skill[]): SkillDiff {
  const oldByName = new Map(oldSkills.map((s) => [s.name.toLowerCase(), s]));
  const newByName = new Map(newSkills.map((s) => [s.name.toLowerCase(), s]));
  const added: string[] = [];
  const updated: string[] = [];
  let unchanged = 0;
  for (const [key, skill] of newByName) {
    const old = oldByName.get(key);
    if (!old) {
      added.push(skill.name);
    } else if (old.instructions !== skill.instructions || old.description !== skill.description) {
      updated.push(skill.name);
    } else {
      unchanged++;
    }
  }
  const removed: string[] = [];
  for (const [key, skill] of oldByName) {
    if (!newByName.has(key)) {
      removed.push(skill.name);
    }
  }
  return { added, updated, removed, unchanged };
}

/** Validate a raw.githubusercontent.com SKILL.md URL for import. */
export function parseRawSkillUrl(url: string): { owner: string; repo: string; branch: string; path: string } | null {
  const match = url
    .trim()
    .match(/^https:\/\/raw\.githubusercontent\.com\/([^/]+)\/([^/]+)\/([^/]+)\/(.+SKILL\.md)$/i);
  if (!match) {
    return null;
  }
  return { owner: match[1], repo: match[2], branch: match[3], path: match[4] };
}

/**
 * Import skills from a local folder: every subfolder containing a
 * SKILL.md becomes one skill (folder name is the fallback name), plus a
 * top-level SKILL.md if the folder itself is a skill. Returned skills
 * are marked source "custom".
 */
export function importSkillsFromFolder(dir: string): Skill[] {
  const out: Skill[] = [];
  if (!existsSync(dir)) {
    return out;
  }
  const topMd = join(dir, 'SKILL.md');
  if (existsSync(topMd)) {
    const parsed = parseSkillMarkdown(readFileSync(topMd, 'utf8'), dir.split(/[\\/]/).pop() || 'skill');
    out.push({
      name: parsed.name,
      category: 'My Skills',
      description: parsed.description,
      banglaDescription: '',
      instructions: parsed.instructions,
      custom: true,
      source: 'custom',
      sourceLabel: 'custom'
    });
  }
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) {
      continue;
    }
    const mdPath = join(dir, entry.name, 'SKILL.md');
    if (!existsSync(mdPath)) {
      continue;
    }
    try {
      const parsed = parseSkillMarkdown(readFileSync(mdPath, 'utf8'), entry.name);
      out.push({
        name: parsed.name,
        category: 'My Skills',
        description: parsed.description,
        banglaDescription: '',
        instructions: parsed.instructions,
        custom: true,
        source: 'custom',
        sourceLabel: 'custom'
      });
    } catch {
      // One broken SKILL.md must never block the rest.
      continue;
    }
  }
  out.sort((a, b) => a.name.localeCompare(b.name));
  return out;
}
