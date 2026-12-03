// Curated Skill Packs — one-click install of well-known public skill repos.
// A pack is just a SkillSource plus a display name and a short description.
// The default pack is ai-agent-skills (the same 30 skills already bundled,
// so installing it refreshes them from GitHub). The other packs are public
// repos that publish agent skills in the same skills/*/SKILL.md shape (or
// with skill folders at the repo root); installing one adds it as a normal
// skill source, so it can be enabled, disabled, refreshed or removed like
// any other source. Nothing here is fetched until the user installs a pack.
import { parseSkillSourceInput } from './sources';
import type { SkillSource } from './sources';

export interface SkillPack {
  id: string;
  name: string;
  description: string;
  banglaDescription: string;
  source: SkillSource;
}

function pack(id: string, name: string, description: string, banglaDescription: string, repo: string, branch: string, subfolder: string): SkillPack {
  return { id, name, description, banglaDescription, source: parseSkillSourceInput(repo, branch, subfolder) };
}

export const CURATED_PACKS: SkillPack[] = [
  pack(
    'ai-agent-skills',
    'AI Agent Skills (default)',
    'The 30 production-ready skills from tunnabri-ops/ai-agent-skills — the same skills S-4KX ships with, refreshed live from GitHub.',
    '৫BV-এর সাথে আসা ৩০টি স্কিল — GitHub থেকে সরাসরি আপডেট।',
    'tunnabri-ops/ai-agent-skills',
    'main',
    'skills'
  ),
  pack(
    'anthropic-skills',
    'Anthropic Skills',
    'Anthropic’s public skill collection (document, spreadsheet and PDF skills). Skill folders live at the repo root.',
    'Anthropic-এর পাবলিক স্কিল কালেকশন — ডকুমেন্ট ও PDF নিয়ে কাজের স্কিল।',
    'anthropics/skills',
    'main',
    ''
  ),
  pack(
    'superpowers',
    'Superpowers',
    'The Superpowers skill library for coding agents (TDD, debugging, brainstorming and more). Skills live under skills/.',
    'কোডিং এজেন্টের জন্য Superpowers স্কিল লাইব্রেরি — TDD, ডিবাগিংসহ।',
    'obra/superpowers',
    'main',
    'skills'
  )
];

export function getPackById(id: string): SkillPack | undefined {
  return CURATED_PACKS.find((p) => p.id === id);
}
