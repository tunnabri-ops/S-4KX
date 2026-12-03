// Share / Export pack — one JSON file holding a user's whole S-4KX setup:
// their skill sources and their custom skills. Importing a pack adds the
// sources (disabled skills stay disabled) and saves the custom skills.
// Pure parse/build functions; the extension host does the file dialogs.
// The format is versioned ("s4kx-pack", version 1) so future versions can
// migrate instead of breaking old files.
import { isValidSkillName } from './customSkills';
import type { CustomSkillInput } from './customSkills';
import { parseSkillSourceInput } from './sources';
import type { SkillSource } from './sources';

export interface SkillPackFile {
  format: 's4kx-pack';
  version: 1;
  exportedAt: string;
  sources: SkillSource[];
  customSkills: CustomSkillInput[];
}

export function buildPackExport(sources: SkillSource[], customSkills: CustomSkillInput[], exportedAt = new Date()): SkillPackFile {
  return {
    format: 's4kx-pack',
    version: 1,
    exportedAt: exportedAt.toISOString(),
    sources: sources.map((s) => ({ ...s })),
    customSkills: customSkills.map((s) => ({
      name: s.name.trim().toLowerCase(),
      description: s.description,
      banglaDescription: s.banglaDescription || '',
      instructions: s.instructions
    }))
  };
}

export function serializePackExport(pack: SkillPackFile): string {
  return JSON.stringify(pack, null, 2) + '\n';
}

export interface ParsedPack {
  sources: SkillSource[];
  customSkills: CustomSkillInput[];
  /** Entries that were present but invalid and therefore skipped. */
  skippedSources: number;
  skippedSkills: number;
}

/** Parse and validate an exported pack file. Throws on malformed input. */
export function parsePackImport(jsonText: string): ParsedPack {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error('This file is not valid JSON.');
  }
  if (!parsed || typeof parsed !== 'object' || (parsed as { format?: unknown }).format !== 's4kx-pack') {
    throw new Error('This file is not a S-4KX skill pack (expected format "s4kx-pack").');
  }
  const raw = parsed as { sources?: unknown; customSkills?: unknown };
  const sources: SkillSource[] = [];
  let skippedSources = 0;
  if (Array.isArray(raw.sources)) {
    for (const entry of raw.sources) {
      try {
        if (!entry || typeof entry !== 'object') {
          throw new Error('bad source');
        }
        const e = entry as { owner?: unknown; repo?: unknown; branch?: unknown; subfolder?: unknown; enabled?: unknown };
        if (typeof e.owner !== 'string' || typeof e.repo !== 'string') {
          throw new Error('bad source');
        }
        const source = parseSkillSourceInput(
          `${e.owner}/${e.repo}`,
          typeof e.branch === 'string' ? e.branch : 'main',
          typeof e.subfolder === 'string' ? e.subfolder : ''
        );
        source.enabled = e.enabled !== false;
        sources.push(source);
      } catch {
        skippedSources++;
      }
    }
  }
  const customSkills: CustomSkillInput[] = [];
  let skippedSkills = 0;
  if (Array.isArray(raw.customSkills)) {
    for (const entry of raw.customSkills) {
      const e = entry as { name?: unknown; description?: unknown; banglaDescription?: unknown; instructions?: unknown };
      if (
        !e ||
        typeof e !== 'object' ||
        typeof e.name !== 'string' ||
        !isValidSkillName(e.name.trim().toLowerCase()) ||
        typeof e.description !== 'string' ||
        !e.description.trim() ||
        typeof e.instructions !== 'string' ||
        !e.instructions.trim()
      ) {
        skippedSkills++;
        continue;
      }
      customSkills.push({
        name: e.name.trim().toLowerCase(),
        description: e.description.trim(),
        banglaDescription: typeof e.banglaDescription === 'string' ? e.banglaDescription : '',
        instructions: e.instructions.trim()
      });
    }
  }
  return { sources, customSkills, skippedSources, skippedSkills };
}
