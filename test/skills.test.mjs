// Unit tests for src/skills.ts — pure functions, no VS Code needed.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getBundledSkills,
  getChains,
  getChainById,
  getCategories,
  getSkillByName,
  searchSkills,
  suggestSkillsForFile,
  toggleFavorite,
  addToRecent,
  resolveChain,
  buildChainPrompt,
  buildSelectionPrompt,
  buildInsertText,
  parseSkillsIndex,
  mergeFetchedSkills,
  stripFrontmatter,
  CHAIN_STEP_SEPARATOR
} from '../out/skills.js';

const skills = getBundledSkills();

test('30 skills load, each with name/category/description/Bangla description/instructions', () => {
  assert.equal(skills.length, 30);
  const names = new Set();
  for (const s of skills) {
    assert.ok(s.name.length >= 2, s.name);
    assert.ok(!names.has(s.name), `duplicate: ${s.name}`);
    names.add(s.name);
    assert.ok(s.category.length > 0, `${s.name}: category`);
    assert.ok(s.description.length > 20, `${s.name}: description`);
    assert.ok(s.banglaDescription.length > 5, `${s.name}: banglaDescription`);
    assert.ok(s.instructions.length > 1000, `${s.name}: instructions`);
    assert.ok(!s.instructions.startsWith('---'), `${s.name}: frontmatter not stripped`);
  }
});

test('all expected skill names are present', () => {
  const expected = [
    'agent-memory', 'api-tester', 'app-store-compliance', 'bangla-content', 'bangla-llm-train',
    'browser-automation', 'bug-hunter', 'code-reviewer', 'deploy-free', 'diagram-design',
    'docs-writer', 'electron-app', 'fastapi-stack', 'flutter-app', 'git-worktree',
    'github-viral', 'go-backend', 'iptv-stream-check', 'mcp-builder', 'mern-stack',
    'nestjs-backend', 'pern-stack', 'quality-gate', 'sdlc-planner', 'security-audit',
    'stack-architect', 'test-writer', 'ui-design', 'video-downloader', 'web-research'
  ];
  for (const name of expected) {
    assert.ok(getSkillByName(skills, name), `missing: ${name}`);
  }
});

test('categories cover all skills', () => {
  const cats = getCategories(skills);
  assert.ok(cats.length >= 5);
  assert.ok(cats.includes('Full-Stack'));
  assert.ok(cats.includes('Quality & Security'));
});

test('search matches name, category, English and Bangla text', () => {
  assert.deepEqual(searchSkills(skills, 'mern').map((s) => s.name), ['mern-stack']);
  assert.ok(searchSkills(skills, 'Full-Stack').length >= 7);
  assert.ok(searchSkills(skills, 'ফুল-স্ট্যাক').some((s) => s.name === 'mern-stack'));
  assert.ok(searchSkills(skills, 'ভাইরাল').some((s) => s.name === 'github-viral'));
  assert.equal(searchSkills(skills, '').length, 30);
  assert.equal(searchSkills(skills, 'zzz-no-such-skill').length, 0);
});

test('file-extension -> skill mapping', () => {
  const py = suggestSkillsForFile(skills, '/home/user/app/main.py').map((s) => s.name);
  assert.equal(py[0], 'fastapi-stack');
  const go = suggestSkillsForFile(skills, 'C:\\work\\server.go').map((s) => s.name);
  assert.equal(go[0], 'go-backend');
  const ts = suggestSkillsForFile(skills, 'src/index.ts').map((s) => s.name);
  assert.ok(ts.includes('nestjs-backend'));
  const md = suggestSkillsForFile(skills, 'README.md').map((s) => s.name);
  assert.equal(md[0], 'docs-writer');
  const unknown = suggestSkillsForFile(skills, 'notes.xyz').map((s) => s.name);
  assert.deepEqual(unknown, ['stack-architect', 'sdlc-planner', 'quality-gate']);
  const docker = suggestSkillsForFile(skills, 'Dockerfile').map((s) => s.name);
  assert.equal(docker[0], 'deploy-free');
});

test('favorites toggle is pure and reversible', () => {
  assert.deepEqual(toggleFavorite([], 'mern-stack'), ['mern-stack']);
  assert.deepEqual(toggleFavorite(['mern-stack'], 'mern-stack'), []);
  assert.deepEqual(toggleFavorite(['a', 'b'], 'c'), ['a', 'b', 'c']);
});

test('recent list is newest-first, de-duplicated, capped at 10', () => {
  assert.deepEqual(addToRecent(['a', 'b'], 'c'), ['c', 'a', 'b']);
  assert.deepEqual(addToRecent(['a', 'b'], 'a'), ['a', 'b']);
  const full = Array.from({ length: 10 }, (_, i) => `s${i}`);
  const grown = addToRecent(full, 'new');
  assert.equal(grown.length, 10);
  assert.equal(grown[0], 'new');
  assert.ok(!grown.includes('s9'));
});

test('chains resolve to real skills and build ordered prompts', () => {
  const chains = getChains();
  assert.ok(chains.length >= 5);
  for (const chain of chains) {
    const steps = resolveChain(chain, skills);
    assert.equal(steps.length, chain.steps.length, chain.id);
    const prompt = buildChainPrompt(chain, skills);
    for (const step of chain.steps) {
      assert.ok(prompt.includes(step), `${chain.id} prompt missing ${step}`);
    }
    assert.ok(prompt.includes(CHAIN_STEP_SEPARATOR));
  }
  const full = getChainById('full-project');
  assert.deepEqual(full.steps, ['stack-architect', 'mern-stack', 'test-writer', 'quality-gate']);
  assert.throws(() => resolveChain({ id: 'bad', name: 'bad', banglaDescription: '', steps: ['no-such-skill'] }, skills));
});

test('selection prompt combines skill + code', () => {
  const skill = getSkillByName(skills, 'code-reviewer');
  const prompt = buildSelectionPrompt(skill, 'const x = 1;', 'javascript');
  assert.ok(prompt.includes('code-reviewer'));
  assert.ok(prompt.includes('const x = 1;'));
  assert.ok(prompt.includes('```javascript'));
});

test('insert text carries the skill header and full instructions', () => {
  const skill = getSkillByName(skills, 'mern-stack');
  const text = buildInsertText(skill);
  assert.ok(text.startsWith('<!-- S-4KX skill: mern-stack'));
  assert.ok(text.includes(skill.instructions.slice(0, 200)));
});

test('parseSkillsIndex validates the upstream index', () => {
  const ok = parseSkillsIndex(JSON.stringify({ skills: [{ name: 'a', description: 'd' }] }));
  assert.deepEqual(ok, [{ name: 'a', description: 'd' }]);
  assert.throws(() => parseSkillsIndex('not json'));
  assert.throws(() => parseSkillsIndex(JSON.stringify({})));
  assert.throws(() => parseSkillsIndex(JSON.stringify({ skills: [] })));
});

test('mergeFetchedSkills updates, adds, keeps bundled-only', () => {
  const fetched = [
    { name: 'mern-stack', description: 'NEW DESC', instructions: 'NEW TEXT' },
    { name: 'brand-new-skill', description: 'brand new', instructions: 'fresh' }
  ];
  const { skills: merged, added, updated } = mergeFetchedSkills(skills, fetched);
  assert.equal(merged.length, 31);
  assert.equal(added, 1);
  assert.equal(updated, 1);
  assert.equal(getSkillByName(merged, 'mern-stack').description, 'NEW DESC');
  assert.equal(getSkillByName(merged, 'mern-stack').instructions, 'NEW TEXT');
  assert.equal(getSkillByName(merged, 'brand-new-skill').category, 'Other');
  assert.ok(getSkillByName(merged, 'quality-gate'), 'bundled-only skill kept');
});

test('stripFrontmatter removes the YAML header only', () => {
  assert.equal(stripFrontmatter('---\nname: x\n---\n\n# Title\nbody'), '# Title\nbody');
  assert.equal(stripFrontmatter('# No frontmatter'), '# No frontmatter');
});
