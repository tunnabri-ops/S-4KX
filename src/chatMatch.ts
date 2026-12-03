// Skill Chat matching + auto-suggest scoring — transparent, no fake AI.
// Matching is keyword/context scoring over the skill's own name,
// description, Bangla description and category, plus a small alias table
// for common intents (including Bangla and Bangla-in-Latin words). Every
// returned match carries its score and a human-readable list of reasons,
// which the Skill Chat panel shows next to the skill — the user can see
// exactly why a skill was suggested. Pure functions, no `vscode` import.
import { getSkillByName, suggestSkillsForFile } from './skills';
import type { Skill } from './skills';

export interface MatchContext {
  languageId?: string;
  fileName?: string;
  /** Names of recently used skills, newest first. */
  recent?: string[];
}

export interface SkillMatch {
  skill: Skill;
  score: number;
  reasons: string[];
}

/** Extra intent keywords per skill, beyond what its own text already says. */
const SKILL_ALIASES: Record<string, string[]> = {
  'agent-memory': ['মনে', 'মেমরি', 'সেশন', 'memory', 'remember'],
  'api-tester': ['এপিআই', 'api test', 'endpoint', 'postman', 'curl'],
  'app-store-compliance': ['অ্যাপ স্টোর', 'প্লে স্টোর', 'app store', 'play store', 'policy'],
  'bangla-content': ['বাংলা', 'লেখা', 'কনটেন্ট', 'অনুবাদ', 'bangla', 'bengali', 'translate'],
  'bangla-llm-train': ['বাংলা মডেল', 'ট্রেন', 'llm', 'এলএলএম', 'language model', 'pretrain'],
  'browser-automation': ['ব্রাউজার', 'অটোমেশন', 'playwright', 'puppeteer', 'selenium'],
  'bug-hunter': ['বাগ', 'ভুল', 'এরর', 'bug', 'debug'],
  'code-reviewer': ['রিভিউ', 'পর্যালোচনা', 'চেক', 'review', 'pr review', 'pull request'],
  'deploy-free': ['ডিপ্লয়', 'হোস্ট', 'লাইভ', 'পাবলিশ', 'ফ্রি', 'deploy', 'hosting', 'publish', 'go live'],
  'diagram-design': ['ডায়াগ্রাম', 'ছবি', 'আর্কিটেকচার', 'diagram', 'flowchart', 'uml'],
  'docs-writer': ['ডক', 'ডকুমেন্টেশন', 'রিডমি', 'readme', 'documentation', 'write docs'],
  'electron-app': ['ডেস্কটপ', 'ইলেকট্রন', 'desktop', 'electron'],
  'fastapi-stack': ['পাইথন', 'python', 'ফাস্টএপিআই', 'fastapi', 'backend'],
  'flutter-app': ['ফ্লাটার', 'মোবাইল', 'flutter', 'mobile app', 'android', 'ios'],
  'git-worktree': ['গিট', 'ব্রাঞ্চ', 'worktree', 'branch', 'git'],
  'github-viral': ['ভাইরাল', 'স্টার', 'গিটহাব', 'viral', 'stars', 'trending'],
  'go-backend': ['গো', 'golang', 'go backend'],
  'iptv-stream-check': ['আইপিটিভি', 'স্ট্রিম', 'লাইভ', 'টিভি', 'iptv', 'stream', 'm3u8', 'channel'],
  'mcp-builder': ['এমসিপি', 'mcp', 'সার্ভার', 'mcp server'],
  'mern-stack': ['বানাতে', 'বানাও', 'অ্যাপ', 'ওয়েবসাইট', 'ওয়েব', 'সাইট', 'ফুলস্ট্যাক', 'mern', 'banate', 'banao', 'web app', 'website', 'mongo', 'express', 'react'],
  'nestjs-backend': ['নেস্ট', 'nestjs', 'ব্যাকএন্ড', 'backend'],
  'pern-stack': ['পার্ন', 'পোস্টগ্রেস', 'postgres', 'pern'],
  'quality-gate': ['মান', 'যাচাই', 'শেষ', 'quality', 'gate', 'checklist', 'final check'],
  'sdlc-planner': ['পরিকল্পনা', 'রোডম্যাপ', 'প্ল্যান', 'plan', 'roadmap', 'sdlc'],
  'security-audit': ['নিরাপত্তা', 'সিকিউরিটি', 'হ্যাক', 'security', 'audit', 'vulnerability'],
  'stack-architect': ['স্ট্যাক', 'আর্কিটেকচার', 'কোন', 'stack', 'architecture', 'choose stack'],
  'test-writer': ['টেস্ট', 'পরীক্ষা', 'test', 'unit test', 'pytest', 'jest'],
  'ui-design': ['ডিজাইন', 'ইউআই', 'সুন্দর', 'design', 'ui', 'ux', 'interface'],
  'video-downloader': ['ভিডিও', 'ডাউনলোড', 'video', 'download'],
  'web-research': ['গবেষণা', 'রিসার্চ', 'খুঁজে', 'তথ্য', 'research', 'search the web']
};

const STOPWORDS = new Set([
  // English
  'i', 'me', 'my', 'we', 'you', 'want', 'wants', 'need', 'needs', 'please', 'can', 'could', 'would',
  'should', 'how', 'what', 'the', 'a', 'an', 'to', 'for', 'of', 'in', 'on', 'with', 'and', 'or',
  'do', 'does', 'is', 'are', 'am', 'be', 'make', 'create', 'help', 'something', 'that', 'this',
  // Bangla
  'আমি', 'আমার', 'চাই', 'করো', 'করে', 'করতে', 'দাও', 'দিয়ে', 'একটা', 'একটি', 'আর', 'কিভাবে', 'হবে',
  'নিয়ে', 'জন্য', 'আমাকে', 'তুমি', 'আপনি', 'কি', 'কী', 'টা', 'টি'
]);

/** Lower-case word tokens (letters + digits, any script), stopwords removed.
 *  A trailing "s" is stripped from longer tokens so "tests" matches "test"
 *  and "apps" matches "app" — the same normalisation is applied to skill
 *  text, so both sides always agree. Note the \p{M} (combining marks):
 *  without it, Bengali vowel signs split words apart ("বানাতে" became
 *  "ব","ন","ত") and Bangla matching silently broke. */
export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter((t) => t.length >= 2 && !STOPWORDS.has(t))
    .map((t) => (t.length > 3 && t.endsWith('s') ? t.slice(0, -1) : t));
}

/** All searchable tokens for one skill, with their weights. */
function skillTokenWeights(skill: Skill): Array<{ token: string; weight: number; where: string }> {
  const out: Array<{ token: string; weight: number; where: string }> = [];
  const push = (text: string, weight: number, where: string): void => {
    for (const token of tokenize(text)) {
      out.push({ token, weight, where });
    }
  };
  push(skill.name.replace(/-/g, ' '), 6, 'name');
  for (const alias of SKILL_ALIASES[skill.name] || []) {
    for (const token of tokenize(alias)) {
      out.push({ token, weight: 5, where: 'intent' });
    }
    // Multi-word aliases (e.g. "web app") also match as a phrase.
    if (alias.includes(' ')) {
      out.push({ token: alias.toLowerCase(), weight: 5, where: 'intent' });
    }
  }
  push(skill.description, 2, 'description');
  push(skill.banglaDescription, 2, 'Bangla description');
  push(skill.category, 1, 'category');
  return out;
}

/**
 * Match a free-form message (Bangla or English) against the skills.
 * Returns matches sorted by score, best first, with a reason for every
 * point scored. Returns [] when nothing matches — the caller then falls
 * back to file-type suggestions and says so in the UI.
 */
export function matchSkillsForMessage(skills: Skill[], message: string, context: MatchContext = {}): SkillMatch[] {
  const queryTokens = tokenize(message);
  const queryLower = message.toLowerCase();
  const fileSuggestions = context.fileName ? suggestSkillsForFile(skills, context.fileName) : [];
  const recent = context.recent || [];
  const scored: Array<{ skill: Skill; score: number; reasons: string[]; index: number }> = [];

  skills.forEach((skill, index) => {
    let score = 0;
    const reasons: string[] = [];
    const seenReasons = new Set<string>();
    const addReason = (reason: string, points: number): void => {
      score += points;
      if (!seenReasons.has(reason)) {
        seenReasons.add(reason);
        reasons.push(reason);
      }
    };
    const weights = skillTokenWeights(skill);
    for (const queryToken of queryTokens) {
      const hit = weights.find((w) => w.token === queryToken);
      if (hit) {
        addReason(`matched "${queryToken}" in ${hit.where} (+${hit.weight})`, hit.weight);
      }
    }
    // Phrase match: "code review", "web app", "free hosting" …
    for (const { token, weight, where } of weights) {
      if (token.includes(' ') && queryLower.includes(token)) {
        addReason(`matched phrase "${token}" in ${where} (+${weight})`, weight);
      }
    }
    // Context boosts only count when the words matched something: a
    // gibberish message must not "match" a skill just because a file is
    // open — that case is the caller's file-suggestion fallback.
    if (score === 0) {
      return;
    }
    // The active file's language narrows the choice.
    const fileRank = fileSuggestions.findIndex((s) => s.name === skill.name);
    if (fileRank === 0) {
      addReason('best skill for this file type (+3)', 3);
    } else if (fileRank > 0) {
      addReason('suggested for this file type (+2)', 2);
    }
    if (recent.includes(skill.name)) {
      addReason('used recently (+1)', 1);
    }
    if (score > 0) {
      scored.push({ skill, score, reasons, index });
    }
  });

  scored.sort((a, b) => b.score - a.score || a.index - b.index);
  return scored.slice(0, 5).map(({ skill, score, reasons }) => ({ skill, score, reasons }));
}

/**
 * Auto-suggest scoring for the editor: file-type suggestions first
 * (best = 10 points, then 8, 6 …), recently used skills get +2, so the
 * status bar and the one-time notification show the same ranked list.
 * Always returns at least the default suggestions — never empty.
 */
export function rankSkillsForEditor(skills: Skill[], filePath: string, recent: string[] = []): SkillMatch[] {
  const suggested = suggestSkillsForFile(skills, filePath);
  return suggested.map((skill, i) => {
    const reasons = [`best skill for this file type (#${i + 1})`];
    let score = 10 - i * 2;
    if (recent.includes(skill.name)) {
      score += 2;
      reasons.push('used recently (+2)');
    }
    return { skill, score, reasons };
  });
}

/**
 * Error-triggered suggestions: when the active file has diagnostics
 * errors, these are the skills to surface first — the debugging skill,
 * the reviewer and the final quality gate, in that order. Returns [] when
 * the file has no errors (the caller falls back to file-type suggestions).
 */
export function rankSkillsForDiagnostics(skills: Skill[], hasErrors: boolean): SkillMatch[] {
  if (!hasErrors) {
    return [];
  }
  const order = ['bug-hunter', 'code-reviewer', 'quality-gate'];
  const out: SkillMatch[] = [];
  for (const name of order) {
    const skill = getSkillByName(skills, name);
    if (skill) {
      out.push({
        skill,
        score: 10 - out.length * 2,
        reasons: ['this file has errors — debugging / review skill suggested']
      });
    }
  }
  return out;
}

/** Convenience: the single best skill for a message, if any. */
export function bestSkillForMessage(skills: Skill[], message: string, context: MatchContext = {}): SkillMatch | undefined {
  const matches = matchSkillsForMessage(skills, message, context);
  return matches[0];
}

export { getSkillByName };
