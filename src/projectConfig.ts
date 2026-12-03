// Per-project skills — a workspace may carry its own `.vscode/s4kx.json`:
//   {
//     "skillSources": [{ "owner": "octo", "repo": "demo", "branch": "main", "subfolder": "skills", "enabled": true }],
//     "enabledSkills": ["mern-stack", "test-writer"]   // optional
//   }
// Project sources extend the global ones and win conflicts (they are
// deduped first). When "enabledSkills" is present and non-empty, only
// those skills are taken from project sources — the bundled and global
// skills are unaffected. Pure functions; the extension host does the
// fetching. A missing file is not an error (null); a corrupt file throws
// so the caller can warn once instead of silently ignoring the project.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isValidSkillName } from './customSkills';
import { parseSkillSourceInput } from './sources';
import type { SkillSource } from './sources';
import type { Skill } from './skills';

export interface ProjectConfig {
  skillSources: SkillSource[];
  /** Optional allow-list applied to project-source skills only. */
  enabledSkills?: string[];
}

export const PROJECT_CONFIG_RELATIVE_PATH = '.vscode/s4kx.json';

/** A starter `.vscode/s4kx.json` a user can edit by hand. */
export function projectConfigTemplate(): string {
  return JSON.stringify(
    {
      skillSources: [{ owner: 'owner', repo: 'repo', branch: 'main', subfolder: 'skills', enabled: true }],
      enabledSkills: []
    },
    null,
    2
  ) + '\n';
}

/** Parse and validate `.vscode/s4kx.json` text. Throws on malformed input. */
export function parseProjectConfig(jsonText: string): ProjectConfig {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error('.vscode/s4kx.json is not valid JSON.');
  }
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('.vscode/s4kx.json must contain a JSON object.');
  }
  const raw = parsed as { skillSources?: unknown; enabledSkills?: unknown };
  const skillSources: SkillSource[] = [];
  if (raw.skillSources !== undefined) {
    if (!Array.isArray(raw.skillSources)) {
      throw new Error('.vscode/s4kx.json: "skillSources" must be an array.');
    }
    for (const entry of raw.skillSources) {
      const e = entry as { owner?: unknown; repo?: unknown; branch?: unknown; subfolder?: unknown; enabled?: unknown };
      if (!e || typeof e !== 'object' || typeof e.owner !== 'string' || typeof e.repo !== 'string') {
        throw new Error('.vscode/s4kx.json: every skill source needs "owner" and "repo".');
      }
      const source = parseSkillSourceInput(
        `${e.owner}/${e.repo}`,
        typeof e.branch === 'string' ? e.branch : 'main',
        typeof e.subfolder === 'string' ? e.subfolder : ''
      );
      source.enabled = e.enabled !== false;
      skillSources.push(source);
    }
  }
  let enabledSkills: string[] | undefined;
  if (raw.enabledSkills !== undefined) {
    if (!Array.isArray(raw.enabledSkills)) {
      throw new Error('.vscode/s4kx.json: "enabledSkills" must be an array of skill names.');
    }
    enabledSkills = raw.enabledSkills
      .filter((n): n is string => typeof n === 'string')
      .map((n) => n.trim().toLowerCase())
      .filter((n) => isValidSkillName(n));
  }
  return enabledSkills === undefined ? { skillSources } : { skillSources, enabledSkills };
}

/** Load `.vscode/s4kx.json` from a workspace folder. Null when absent. */
export function loadProjectConfig(workspaceFolderPath: string): ProjectConfig | null {
  const path = join(workspaceFolderPath, PROJECT_CONFIG_RELATIVE_PATH);
  if (!existsSync(path)) {
    return null;
  }
  return parseProjectConfig(readFileSync(path, 'utf8'));
}

/**
 * Apply a project's enabledSkills allow-list to skills that came from
 * project sources. No allow-list (or an empty one) keeps everything.
 */
export function filterProjectSkills(skills: Skill[], enabledSkills?: string[]): Skill[] {
  if (!enabledSkills || enabledSkills.length === 0) {
    return skills;
  }
  const allowed = new Set(enabledSkills);
  return skills.filter((s) => allowed.has(s.name.toLowerCase()));
}
