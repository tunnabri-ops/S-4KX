// Unit tests for src/sources.ts — fake fetchers, temp folders, no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  dedupeSkills,
  diffSkillSets,
  fetchSourceSkills,
  importSkillsFromFolder,
  isValidSourceInput,
  parseRawSkillUrl,
  parseSkillMarkdown,
  parseSkillSourceInput,
  skillSourceLabel
} from '../out/sources.js';
import { getBundledSkills } from '../out/skills.js';

const bundled = getBundledSkills();

test('parseSkillSourceInput accepts owner/repo and full GitHub URLs', () => {
  const a = parseSkillSourceInput('octo/hello-world');
  assert.equal(a.owner, 'octo');
  assert.equal(a.repo, 'hello-world');
  assert.equal(a.branch, 'main');
  assert.equal(a.subfolder, '');
  const b = parseSkillSourceInput('https://github.com/octo/hello-world/tree/dev/skills', 'main', 'ignored');
  assert.equal(b.branch, 'dev');
  assert.equal(b.subfolder, 'skills');
  const c = parseSkillSourceInput('octo/hello-world.git', 'main', 'skills/');
  assert.equal(c.repo, 'hello-world');
  assert.equal(c.subfolder, 'skills');
  assert.equal(skillSourceLabel(a), 'octo/hello-world');
  assert.ok(isValidSourceInput('a/b'));
  assert.ok(!isValidSourceInput('just-a-name'));
  assert.ok(!isValidSourceInput(''));
  assert.throws(() => parseSkillSourceInput('owner only'));
  assert.throws(() => parseSkillSourceInput('bad owner!/repo'));
});

test('parseSkillMarkdown uses frontmatter, else H1 + first paragraph', () => {
  const fm = parseSkillMarkdown('---\nname: my-skill\ndescription: Does the thing.\n---\n\n# My Skill\nBody text.', 'fallback');
  assert.equal(fm.name, 'my-skill');
  assert.equal(fm.description, 'Does the thing.');
  assert.ok(fm.instructions.includes('# My Skill'));
  assert.ok(!fm.instructions.startsWith('---'));
  const h1 = parseSkillMarkdown('# Cool Thing\n\nThis skill does cool things.\n\nMore detail.', 'cool-thing');
  assert.equal(h1.name, 'cool-thing');
  assert.equal(h1.description, 'This skill does cool things.');
  const empty = parseSkillMarkdown('Just some text.', 'plain-folder');
  assert.equal(empty.name, 'plain-folder');
});

test('fetchSourceSkills prefers skills.json, parses SKILL.md files', async () => {
  const source = parseSkillSourceInput('octo/demo', 'main', 'skills');
  const fetcher = async (url) => {
    if (url.endsWith('/skills/skills.json')) {
      return JSON.stringify({ skills: [
        { name: 'alpha-skill', description: 'Alpha from index', path: 'skills/alpha-skill' },
        { name: 'beta-skill', description: 'Beta from index', path: 'skills/beta-skill' }
      ] });
    }
    if (url.endsWith('/alpha-skill/SKILL.md')) {
      return '---\nname: alpha-skill\n---\n\n# Alpha\nAlpha instructions.';
    }
    if (url.endsWith('/beta-skill/SKILL.md')) {
      return '# Beta Skill\n\nBeta does things.\n\nBeta instructions.';
    }
    throw new Error(`unexpected URL: ${url}`);
  };
  const result = await fetchSourceSkills(source, fetcher);
  assert.equal(result.fetched, 2);
  assert.equal(result.discovered, 2);
  assert.equal(result.skipped, 0);
  assert.equal(result.skills[0].name, 'alpha-skill');
  assert.equal(result.skills[0].description, 'Alpha from index');
  assert.equal(result.skills[0].source, 'github');
  assert.equal(result.skills[0].sourceLabel, 'octo/demo');
  assert.equal(result.skills[1].name, 'beta-skill');
});

test('fetchSourceSkills scans the folder listing when there is no index, and skips folders without SKILL.md', async () => {
  const source = parseSkillSourceInput('octo/mixed', 'main', '');
  const fetcher = async (url) => {
    if (url.includes('api.github.com')) {
      return JSON.stringify([
        { type: 'dir', name: 'good-skill' },
        { type: 'dir', name: 'not-a-skill' },
        { type: 'file', name: 'README.md' }
      ]);
    }
    if (url.endsWith('/good-skill/SKILL.md')) {
      return '# Good Skill\n\nGood description.\n\nDo good.';
    }
    throw new Error('GitHub returned HTTP 404 for ' + url);
  };
  const result = await fetchSourceSkills(source, fetcher);
  assert.equal(result.fetched, 1);
  assert.equal(result.skills[0].name, 'good-skill');
  assert.equal(result.skipped, 1);
});

test('fetchSourceSkills reports rate limits plainly and keeps nothing', async () => {
  const source = parseSkillSourceInput('octo/demo', 'main', 'skills');
  const limited = async () => {
    throw new Error('GitHub returned HTTP 403 for https://api.github.com/rate_limit');
  };
  await assert.rejects(() => fetchSourceSkills(source, limited), /rate limit/i);
  const missing = async () => {
    throw new Error('GitHub returned HTTP 404 for https://example.invalid/x');
  };
  await assert.rejects(() => fetchSourceSkills(source, missing), /not found/i);
});

test('dedupeSkills keeps the highest-priority source and records conflicts', () => {
  const custom = { ...bundled[0], source: 'custom', sourceLabel: 'custom' };
  const fromSource = { ...bundled[0], source: 'github', sourceLabel: 'octo/other', description: 'other copy' };
  const bundledCopy = { ...bundled[0] };
  const merged = dedupeSkills([custom, fromSource, bundledCopy, bundled[1]]);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].source, 'custom');
  assert.deepEqual(merged[0].conflicts, ['octo/other', 'bundled']);
  assert.equal(merged[1].name, bundled[1].name);
});

test('diffSkillSets reports new, updated and removed skills', () => {
  const old = bundled.slice(0, 2);
  const changed = { ...old[0], instructions: old[0].instructions + '\nMore.' };
  const added = { ...bundled[2], source: 'github', sourceLabel: 'x/y' };
  const diff = diffSkillSets(old, [changed, added]);
  assert.deepEqual(diff.added, [bundled[2].name]);
  assert.deepEqual(diff.updated, [old[0].name]);
  assert.deepEqual(diff.removed, [old[1].name]);
  assert.equal(diff.unchanged, 0);
});

test('parseRawSkillUrl only accepts raw.githubusercontent.com SKILL.md URLs', () => {
  const ok = parseRawSkillUrl('https://raw.githubusercontent.com/octo/demo/main/skills/x/SKILL.md');
  assert.deepEqual(ok, { owner: 'octo', repo: 'demo', branch: 'main', path: 'skills/x/SKILL.md' });
  assert.equal(parseRawSkillUrl('https://github.com/octo/demo/blob/main/SKILL.md'), null);
  assert.equal(parseRawSkillUrl('https://example.com/SKILL.md'), null);
});

test('importSkillsFromFolder reads */SKILL.md folders', () => {
  const dir = mkdtempSync(join(tmpdir(), 's4kx-import-'));
  mkdirSync(join(dir, 'my-skill'));
  writeFileSync(join(dir, 'my-skill', 'SKILL.md'), '# My Skill\n\nImported from a folder.\n\nDo it.', 'utf8');
  mkdirSync(join(dir, 'empty-folder'));
  const imported = importSkillsFromFolder(dir);
  assert.equal(imported.length, 1);
  assert.equal(imported[0].name, 'my-skill');
  assert.equal(imported[0].source, 'custom');
  assert.deepEqual(importSkillsFromFolder(join(tmpdir(), 's4kx-no-such-dir-xyz')), []);
});
