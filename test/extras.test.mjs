// Unit tests for src/packs.ts, src/usageStats.ts, src/packExport.ts, src/skillDetail.ts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { getBundledSkills } from '../out/skills.js';
import { CURATED_PACKS, getPackById } from '../out/packs.js';
import { getMostUsed, getUseCount, recordUse, sortSkillsByUsage } from '../out/usageStats.js';
import { buildPackExport, parsePackImport, serializePackExport } from '../out/packExport.js';
import { buildSkillDetailHtml, renderMarkdownToHtml } from '../out/skillDetail.js';
import { parseSkillSourceInput } from '../out/sources.js';

const skills = getBundledSkills();

test('curated packs: default pack first, ids unique, sources parse cleanly', () => {
  assert.ok(CURATED_PACKS.length >= 3);
  assert.equal(CURATED_PACKS[0].id, 'ai-agent-skills');
  assert.equal(CURATED_PACKS[0].source.owner, 'tunnabri-ops');
  assert.equal(CURATED_PACKS[0].source.subfolder, 'skills');
  const ids = new Set(CURATED_PACKS.map((p) => p.id));
  assert.equal(ids.size, CURATED_PACKS.length);
  for (const pack of CURATED_PACKS) {
    // Every pack source must round-trip through the same parser the UI uses.
    const reparsed = parseSkillSourceInput(`${pack.source.owner}/${pack.source.repo}`, pack.source.branch, pack.source.subfolder);
    assert.equal(reparsed.id, pack.source.id);
    assert.ok(pack.description.length > 10);
    assert.ok(pack.banglaDescription.length > 5);
  }
  assert.equal(getPackById('ai-agent-skills').name, 'AI Agent Skills (default)');
  assert.equal(getPackById('no-such-pack'), undefined);
});

test('usage stats: record, count, most-used order, sort', () => {
  let stats = {};
  stats = recordUse(stats, 'mern-stack', new Date('2026-12-04T01:00:00Z'));
  stats = recordUse(stats, 'mern-stack', new Date('2026-12-04T02:00:00Z'));
  stats = recordUse(stats, 'test-writer', new Date('2026-12-04T03:00:00Z'));
  assert.equal(getUseCount(stats, 'mern-stack'), 2);
  assert.equal(getUseCount(stats, 'test-writer'), 1);
  assert.equal(getUseCount(stats, 'code-reviewer'), 0);
  const most = getMostUsed(stats, skills, 5);
  assert.equal(most[0].skill.name, 'mern-stack');
  assert.equal(most[0].count, 2);
  assert.equal(most[1].skill.name, 'test-writer');
  // Unknown skill names in stats are ignored, never shown.
  stats = recordUse(stats, 'ghost-skill');
  assert.equal(getMostUsed(stats, skills, 5).length, 2);
  const sorted = sortSkillsByUsage(skills, stats);
  assert.equal(sorted[0].name, 'mern-stack');
  assert.equal(sorted[1].name, 'test-writer');
});

test('pack export/import round trip', () => {
  const sources = [parseSkillSourceInput('octo/demo', 'main', 'skills')];
  const custom = [{ name: 'my-skill', description: 'Use when testing.', banglaDescription: '', instructions: 'Do it.' }];
  const pack = buildPackExport(sources, custom, new Date('2026-12-04T00:00:00Z'));
  assert.equal(pack.format, 's4kx-pack');
  assert.equal(pack.version, 1);
  const parsed = parsePackImport(serializePackExport(pack));
  assert.equal(parsed.sources.length, 1);
  assert.equal(parsed.sources[0].owner, 'octo');
  assert.equal(parsed.sources[0].repo, 'demo');
  assert.equal(parsed.customSkills[0].name, 'my-skill');
  assert.equal(parsed.skippedSources, 0);
  assert.equal(parsed.skippedSkills, 0);
});

test('pack import rejects bad files and skips bad entries', () => {
  assert.throws(() => parsePackImport('not json'), /not valid JSON/);
  assert.throws(() => parsePackImport(JSON.stringify({ format: 'something-else' })), /not a S-4KX skill pack/);
  const parsed = parsePackImport(JSON.stringify({
    format: 's4kx-pack',
    version: 1,
    sources: [{ owner: 'octo', repo: 'demo' }, { owner: 'bad owner!', repo: 'x' }],
    customSkills: [
      { name: 'good-one', description: 'd', instructions: 'i' },
      { name: 'Bad Name!', description: 'd', instructions: 'i' }
    ]
  }));
  assert.equal(parsed.sources.length, 1);
  assert.equal(parsed.skippedSources, 1);
  assert.equal(parsed.customSkills.length, 1);
  assert.equal(parsed.skippedSkills, 1);
});

test('markdown renderer handles headings, bold, code, lists and escapes HTML', () => {
  const html = renderMarkdownToHtml('# Title\n\nSome **bold** and `code`.\n\n- one\n- two\n\n```js\nconst x = 1;\n```\n\n<script>alert(1)</script>');
  assert.ok(html.includes('<h1>Title</h1>'));
  assert.ok(html.includes('<strong>bold</strong>'));
  assert.ok(html.includes('<code>code</code>'));
  assert.ok(html.includes('<ul>') && html.includes('<li>one</li>'));
  assert.ok(html.includes('<pre><code>const x = 1;'));
  assert.ok(!html.includes('<script>alert'), 'skill content must never become a script tag');
  assert.ok(html.includes('&lt;script&gt;'));
});

test('skill detail HTML shows source, buttons and conflict note', () => {
  const skill = { ...skills[0], conflicts: ['octo/other'] };
  const html = buildSkillDetailHtml(skill, { fetchedNote: '2026-12-04 from octo/demo', version: '1.3.1' }, 'en');
  assert.ok(html.includes(skills[0].name));
  assert.ok(html.includes('Source'));
  assert.ok(html.includes('2026-12-04 from octo/demo'));
  assert.ok(html.includes('1.3.1'));
  assert.ok(html.includes('Also available in: octo/other'));
  assert.ok(html.includes('data-act="insert"'));
  assert.ok(html.includes('data-act="sendToChat"'));
  assert.ok(html.includes('data-act="apply"'));
  assert.ok(html.includes('data-act="favorite"'));
  assert.ok(html.includes('data-act="copyForAnyAI"'), 'copy for any AI button');
  const bn = buildSkillDetailHtml(skills[0], {}, 'bn');
  assert.ok(bn.includes('AI Chat-এ পাঠাও'));
});
