// Custom skills — the user's own skills, stored as JSON files under a
// directory (the extension's globalStorage folder at runtime).
// Pure node fs only, so unit tests can use a temp directory.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Skill } from './skills';

export interface CustomSkillInput {
  name: string;
  description: string;
  banglaDescription?: string;
  instructions: string;
}

/** Valid skill names: lower-case letters, digits and dashes, 2-40 chars. */
export function isValidSkillName(name: string): boolean {
  return /^[a-z0-9][a-z0-9-]{1,39}$/.test(name);
}

export function customSkillFileName(name: string): string {
  return `${name}.json`;
}

function parseCustomSkill(text: string, file: string): Skill | null {
  try {
    const parsed = JSON.parse(text) as Record<string, unknown>;
    if (
      typeof parsed.name !== 'string' ||
      typeof parsed.description !== 'string' ||
      typeof parsed.instructions !== 'string' ||
      !isValidSkillName(parsed.name)
    ) {
      return null;
    }
    return {
      name: parsed.name,
      category: 'My Skills',
      description: parsed.description,
      banglaDescription: typeof parsed.banglaDescription === 'string' ? parsed.banglaDescription : '',
      instructions: parsed.instructions,
      custom: true,
      source: 'custom',
      sourceLabel: 'custom'
    };
  } catch {
    // A corrupt file must never break loading the rest.
    return null;
  }
}

/** Load all custom skills from `dir` (missing dir = no custom skills). */
export function loadCustomSkills(dir: string): Skill[] {
  if (!existsSync(dir)) {
    return [];
  }
  const out: Skill[] = [];
  for (const file of readdirSync(dir)) {
    if (!file.endsWith('.json')) {
      continue;
    }
    const skill = parseCustomSkill(readFileSync(join(dir, file), 'utf8'), file);
    if (skill) {
      out.push(skill);
    }
  }
  out.sort((a, b) => a.name.localeCompare(b.name));
  return out;
}

/** Save (or overwrite) one custom skill. Returns the file path written. */
export function saveCustomSkill(dir: string, input: CustomSkillInput): string {
  const name = input.name.trim().toLowerCase();
  if (!isValidSkillName(name)) {
    throw new Error('Skill name must be 2-40 characters: lower-case letters, digits and dashes');
  }
  if (!input.description.trim() || !input.instructions.trim()) {
    throw new Error('Description and instructions are both required');
  }
  mkdirSync(dir, { recursive: true });
  const dest = join(dir, customSkillFileName(name));
  const data = {
    name,
    description: input.description.trim(),
    banglaDescription: (input.banglaDescription || '').trim(),
    instructions: input.instructions.trim()
  };
  writeFileSync(dest, JSON.stringify(data, null, 2) + '\n', 'utf8');
  return dest;
}

/** Delete a custom skill by name. Returns true if a file was removed. */
export function deleteCustomSkill(dir: string, name: string): boolean {
  const dest = join(dir, customSkillFileName(name.trim().toLowerCase()));
  if (!existsSync(dest)) {
    return false;
  }
  rmSync(dest);
  return true;
}
