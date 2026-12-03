// Unit tests for src/update.ts — fake fetchers, including an offline one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { getBundledSkills } from '../out/skills.js';
import { updateSkillsData, SKILLS_INDEX_URL, skillMdUrl } from '../out/update.js';

const bundled = getBundledSkills();

function fakeFetcherFactory() {
  const seen = [];
  const fetcher = async (url) => {
    seen.push(url);
    if (url === SKILLS_INDEX_URL) {
      return JSON.stringify({
        version: '9.9.9',
        skills: [
          { name: 'mern-stack', description: 'UPDATED MERN DESC', path: 'skills/mern-stack' },
          { name: 'brand-new-skill', description: 'A brand new skill', path: 'skills/brand-new-skill' }
        ]
      });
    }
    if (url === skillMdUrl('mern-stack')) {
      return '---\nname: mern-stack\n---\n\n# MERN Updated\nNew instructions.';
    }
    if (url === skillMdUrl('brand-new-skill')) {
      return '# Brand New Skill\nFresh instructions here.';
    }
    throw new Error(`unexpected URL: ${url}`);
  };
  return { fetcher, seen };
}

test('update merges fetched skills over bundled ones, and skips unknown upstream names', async () => {
  const { fetcher, seen } = fakeFetcherFactory();
  const result = await updateSkillsData(bundled, fetcher);
  // 'brand-new-skill' is in the fake upstream index but not in this bundle,
  // so it must be skipped — never fetched, never added.
  assert.equal(result.fetched, 1);
  assert.equal(result.added, 0);
  assert.equal(result.updated, 1);
  assert.equal(result.skipped, 1);
  assert.equal(result.skills.length, 30);
  const mern = result.skills.find((s) => s.name === 'mern-stack');
  assert.equal(mern.description, 'UPDATED MERN DESC');
  assert.ok(mern.instructions.includes('# MERN Updated'));
  assert.ok(!mern.instructions.includes('---'), 'frontmatter stripped');
  assert.equal(result.skills.find((s) => s.name === 'brand-new-skill'), undefined);
  assert.ok(!seen.includes(skillMdUrl('brand-new-skill')), 'unknown skill never fetched');
  assert.ok(seen.includes(SKILLS_INDEX_URL));
});

test('upstream index with only unknown names leaves the bundle untouched', async () => {
  // Mirrors the real live index, which lists an older 16-skill generation.
  const oldGeneration = async (url) => {
    if (url === SKILLS_INDEX_URL) {
      return JSON.stringify({
        description: '16 modular software-engineering Agent Skills',
        skills: [
          { name: 'architecture-selector', description: 'Old skill 1', path: 'skills/architecture-selector' },
          { name: 'code-review-security', description: 'Old skill 2', path: 'skills/code-review-security' }
        ]
      });
    }
    throw new Error(`unexpected URL: ${url}`);
  };
  const result = await updateSkillsData(bundled, oldGeneration);
  assert.equal(result.fetched, 0);
  assert.equal(result.skipped, 2);
  assert.equal(result.added, 0);
  assert.equal(result.updated, 0);
  assert.equal(result.skills.length, 30);
  assert.deepEqual(
    result.skills.map((s) => s.name),
    bundled.map((s) => s.name)
  );
});

test('offline fetcher rejects and the caller keeps the old data', async () => {
  const offline = async () => {
    throw new Error('getaddrinfo ENOTFOUND raw.githubusercontent.com');
  };
  await assert.rejects(() => updateSkillsData(bundled, offline), /ENOTFOUND/);
  // The bundled list itself is untouched by a failed update.
  assert.equal(bundled.length, 30);
});

test('bad upstream JSON rejects', async () => {
  const bad = async () => 'this is not json';
  await assert.rejects(() => updateSkillsData(bundled, bad), /not valid JSON/);
});
