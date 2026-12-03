// Regenerates src/skills-data.json from the ai-agent-skills repo (local copy).
// Run: node scripts/build-skills-data.mjs
// Source of truth: ~/workspace/ai-agent-skills/skills.json + skills/*/SKILL.md
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const repoDir = join(here, '..', '..', 'ai-agent-skills');
const outPath = join(here, '..', 'src', 'skills-data.json');

const CATEGORIES = {
  'mern-stack': 'Full-Stack',
  'pern-stack': 'Full-Stack',
  'fastapi-stack': 'Full-Stack',
  'nestjs-backend': 'Full-Stack',
  'go-backend': 'Full-Stack',
  'flutter-app': 'Full-Stack',
  'electron-app': 'Full-Stack',
  'stack-architect': 'Planning & Architecture',
  'sdlc-planner': 'Planning & Architecture',
  'diagram-design': 'Planning & Architecture',
  'quality-gate': 'Quality & Security',
  'code-reviewer': 'Quality & Security',
  'bug-hunter': 'Quality & Security',
  'security-audit': 'Quality & Security',
  'test-writer': 'Quality & Security',
  'api-tester': 'Quality & Security',
  'deploy-free': 'DevOps & Workflow',
  'git-worktree': 'DevOps & Workflow',
  'github-viral': 'DevOps & Workflow',
  'docs-writer': 'DevOps & Workflow',
  'mcp-builder': 'AI & Automation',
  'browser-automation': 'AI & Automation',
  'agent-memory': 'AI & Automation',
  'bangla-llm-train': 'AI & Automation',
  'web-research': 'AI & Automation',
  'bangla-content': 'Media & Content',
  'ui-design': 'Media & Content',
  'video-downloader': 'Media & Content',
  'iptv-stream-check': 'Media & Content',
  'app-store-compliance': 'Media & Content'
};

const BANGLA = {
  'agent-memory': 'সেশনজুড়ে সিদ্ধান্ত ও তথ্য মনে রাখার স্কিল।',
  'api-tester': 'REST API টেস্ট, ডিবাগ ও যাচাই করার স্কিল।',
  'app-store-compliance': 'অ্যাপ স্টোর রিভিউ ও নীতিমালা মেনে চলার স্কিল।',
  'bangla-content': 'বাংলা লেখা, অনুবাদ ও কনটেন্ট বানানোর স্কিল।',
  'bangla-llm-train': 'ছোট বাংলা ভাষা মডেল প্রশিক্ষণের স্কিল।',
  'browser-automation': 'ব্রাউজার অটোমেশন ও Playwright টেস্টের স্কিল।',
  'bug-hunter': 'কোডে নিরাপত্তা বাগ খোঁজার স্কিল।',
  'code-reviewer': 'পুল রিকোয়েস্ট ও কোড রিভিউ করার স্কিল।',
  'deploy-free': 'বিনা খরচে ওয়েব অ্যাপ ডিপ্লয় করার স্কিল।',
  'diagram-design': 'ডায়াগ্রাম ও আর্কিটেকচার ছবি বানানোর স্কিল।',
  'docs-writer': 'README ও ডকুমেন্টেশন লেখার স্কিল।',
  'electron-app': 'Electron ডেস্কটপ অ্যাপ বানানোর স্কিল।',
  'fastapi-stack': 'FastAPI দিয়ে Python ব্যাকএন্ড বানানোর স্কিল।',
  'flutter-app': 'Flutter দিয়ে মোবাইল অ্যাপ বানানোর স্কিল।',
  'git-worktree': 'একসাথে অনেক ব্রাঞ্চে কাজ করার স্কিল।',
  'github-viral': 'GitHub রেপো ভাইরাল করার স্কিল।',
  'go-backend': 'Go দিয়ে ব্যাকএন্ড API বানানোর স্কিল।',
  'iptv-stream-check': 'লাইভ স্ট্রিম ও IPTV লিংক যাচাইয়ের স্কিল।',
  'mcp-builder': 'MCP সার্ভার বানানোর স্কিল।',
  'mern-stack': 'MERN দিয়ে ফুল-স্ট্যাক অ্যাপ বানানোর স্কিল।',
  'nestjs-backend': 'NestJS দিয়ে ব্যাকএন্ড API বানানোর স্কিল।',
  'pern-stack': 'PERN দিয়ে ফুল-স্ট্যাক অ্যাপ বানানোর স্কিল।',
  'quality-gate': 'ডেলিভারির আগে শেষ মান যাচাইয়ের স্কিল।',
  'sdlc-planner': 'প্রজেক্ট পরিকল্পনা ও রোডম্যাপ বানানোর স্কিল।',
  'security-audit': 'অ্যাপের পূর্ণ নিরাপত্তা অডিটের স্কিল।',
  'stack-architect': 'সঠিক টেক স্ট্যাক বেছে নেওয়ার স্কিল।',
  'test-writer': 'টেস্ট লেখা ও কভারেজ বাড়ানোর স্কিল।',
  'ui-design': 'সুন্দর ইউজার ইন্টারফেস ডিজাইনের স্কিল।',
  'video-downloader': 'ভিডিও ডাউনলোড করার সঠিক উপায়ের স্কিল।',
  'web-research': 'ওয়েব থেকে তথ্য যাচাই করে গবেষণার স্কিল।'
};

function stripFrontmatter(md) {
  if (!md.startsWith('---')) {
    return md.trim();
  }
  const end = md.indexOf('\n---', 3);
  if (end === -1) {
    return md.trim();
  }
  return md.slice(end + 4).trim();
}

const index = JSON.parse(readFileSync(join(repoDir, 'skills.json'), 'utf8'));

const skills = index.skills.map((s) => {
  const md = readFileSync(join(repoDir, s.path, 'SKILL.md'), 'utf8');
  return {
    name: s.name,
    category: CATEGORIES[s.name] || 'Other',
    description: s.description,
    banglaDescription: BANGLA[s.name] || '',
    instructions: stripFrontmatter(md)
  };
});

const out = {
  version: index.version,
  source: 'https://github.com/tunnabri-ops/ai-agent-skills',
  generatedBy: 'scripts/build-skills-data.mjs',
  skills
};

writeFileSync(outPath, JSON.stringify(out, null, 2) + '\n', 'utf8');
console.log(`Wrote ${outPath}: ${skills.length} skills, ${out.skills.reduce((n, s) => n + s.instructions.length, 0)} chars of instructions`);
const missing = skills.filter((s) => !s.banglaDescription || !s.instructions || !s.category);
if (missing.length > 0) {
  console.error('MISSING DATA:', missing.map((s) => s.name));
  process.exit(1);
}
