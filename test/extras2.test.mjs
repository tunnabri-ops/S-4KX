// Unit tests for src/projectConfig.ts, src/discover.ts and the usage dashboard.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  filterProjectSkills,
  loadProjectConfig,
  parseProjectConfig,
  projectConfigTemplate
} from '../out/projectConfig.js';
import {
  buildDiscoverHtml,
  buildDiscoverSearchUrl,
  curatedDiscoverRepos,
  parseDiscoverSearchResponse
} from '../out/discover.js';
import { buildUsageDashboardData, recordUse } from '../out/usageStats.js';
import { buildUsageDashboardHtml } from '../out/dashboard.js';
import { getBundledSkills } from '../out/skills.js';

const skills = getBundledSkills();

test('parseProjectConfig accepts sources and an enabled-skills allow-list', () => {
  const parsed = parseProjectConfig(JSON.stringify({
    skillSources: [{ owner: 'octo', repo: 'demo', branch: 'main', subfolder: 'skills', enabled: true }],
    enabledSkills: ['MERN-Stack', 'test-writer', 'not a name!!']
  }));
  assert.equal(parsed.skillSources.length, 1);
  assert.equal(parsed.skillSources[0].owner, 'octo');
  assert.equal(parsed.skillSources[0].subfolder, 'skills');
  assert.deepEqual(parsed.enabledSkills, ['mern-stack', 'test-writer']);
});

test('parseProjectConfig rejects bad JSON and bad shapes', () => {
  assert.throws(() => parseProjectConfig('not json'), /not valid JSON/);
  assert.throws(() => parseProjectConfig(JSON.stringify({ skillSources: 'nope' })), /must be an array/);
  assert.throws(
    () => parseProjectConfig(JSON.stringify({ skillSources: [{ repo: 'demo' }] })),
    /needs "owner" and "repo"/
  );
  assert.throws(() => parseProjectConfig(JSON.stringify({ enabledSkills: 'mern-stack' })), /must be an array/);
  const empty = parseProjectConfig('{}');
  assert.deepEqual(empty.skillSources, []);
  assert.equal(empty.enabledSkills, undefined);
});

test('loadProjectConfig returns null when absent, parses when present', () => {
  const dir = mkdtempSync(join(tmpdir(), 's4kx-proj-'));
  assert.equal(loadProjectConfig(dir), null);
  mkdirSync(join(dir, '.vscode'));
  writeFileSync(
    join(dir, '.vscode', 's4kx.json'),
    JSON.stringify({ skillSources: [{ owner: 'octo', repo: 'demo' }] }),
    'utf8'
  );
  const loaded = loadProjectConfig(dir);
  assert.equal(loaded.skillSources[0].repo, 'demo');
  assert.equal(loaded.skillSources[0].branch, 'main');
  writeFileSync(join(dir, '.vscode', 's4kx.json'), '{broken', 'utf8');
  assert.throws(() => loadProjectConfig(dir), /not valid JSON/);
});

test('projectConfigTemplate is valid and parses back', () => {
  const parsed = parseProjectConfig(projectConfigTemplate());
  assert.ok(Array.isArray(parsed.skillSources));
});

test('filterProjectSkills keeps everything without an allow-list, filters with one', () => {
  assert.equal(filterProjectSkills(skills).length, 30);
  assert.equal(filterProjectSkills(skills, []).length, 30);
  const filtered = filterProjectSkills(skills, ['mern-stack']);
  assert.deepEqual(filtered.map((s) => s.name), ['mern-stack']);
});

test('Discover search URL is a GitHub repository search, stars first', () => {
  const url = buildDiscoverSearchUrl('agent skills');
  assert.ok(url.startsWith('https://api.github.com/search/repositories?'));
  assert.ok(url.includes('sort=stars'));
  assert.ok(url.includes('per_page=10'));
  assert.ok(url.includes('agent+skills') || url.includes('agent%20skills'));
  assert.ok(buildDiscoverSearchUrl('').includes('agent'));
});

test('Discover search parsing maps repos and skips bad entries', () => {
  const repos = parseDiscoverSearchResponse(JSON.stringify({
    total_count: 2,
    items: [
      { full_name: 'octo/demo', stargazers_count: 42, description: 'Demo skills', html_url: 'https://github.com/octo/demo' },
      { full_name: 'no-slash-here', stargazers_count: 1 },
      { full_name: 'acme/skills', stargazers_count: 7, description: null, html_url: 'https://github.com/acme/skills' }
    ]
  }));
  assert.equal(repos.length, 2);
  assert.deepEqual(repos[0], { owner: 'octo', repo: 'demo', stars: 42, description: 'Demo skills', url: 'https://github.com/octo/demo' });
  assert.equal(repos[1].description, '');
  assert.throws(() => parseDiscoverSearchResponse('nope'), /invalid JSON/);
  assert.throws(() => parseDiscoverSearchResponse(JSON.stringify({})), /unexpected response/);
});

test('Discover curated list is non-empty and its HTML renders it', () => {
  const curated = curatedDiscoverRepos();
  assert.ok(curated.length >= 3);
  assert.ok(curated.some((r) => r.owner === 'tunnabri-ops' && r.repo === 'ai-agent-skills'));
  const html = buildDiscoverHtml(curated);
  assert.ok(html.includes('ai-agent-skills'));
  assert.ok(html.includes('Add as Source'));
  assert.ok(html.includes('acquireVsCodeApi'));
  assert.ok(html.includes('Find skill repos on GitHub'));
});

test('usage dashboard: totals, top 5 and the last-7-days window', () => {
  let stats = {};
  stats = recordUse(stats, 'mern-stack', new Date('2026-12-04T10:00:00Z'));
  stats = recordUse(stats, 'mern-stack', new Date('2026-12-04T11:00:00Z'));
  stats = recordUse(stats, 'test-writer', new Date('2026-12-03T10:00:00Z'));
  stats = recordUse(stats, 'code-reviewer', new Date('2026-11-20T10:00:00Z'));
  const data = buildUsageDashboardData(stats, new Date('2026-12-04T12:00:00Z'));
  assert.equal(data.totalUses, 4);
  assert.equal(data.empty, false);
  assert.equal(data.top[0].name, 'mern-stack');
  assert.equal(data.top[0].count, 2);
  assert.equal(data.last7Days.length, 7);
  assert.equal(data.last7Days[6].date, '2026-12-04');
  assert.equal(data.last7Days[6].count, 2);
  assert.equal(data.last7Days[5].date, '2026-12-03');
  assert.equal(data.last7Days[5].count, 1);
  assert.equal(data.last7Days[0].count, 0);
  const empty = buildUsageDashboardData({}, new Date('2026-12-04T12:00:00Z'));
  assert.equal(empty.totalUses, 0);
  assert.equal(empty.empty, true);
  const html = buildUsageDashboardHtml(data);
  assert.ok(html.includes('4</span> total skill uses') || html.includes('total skill uses'));
  assert.ok(html.includes('mern-stack'));
  assert.ok(html.includes('2026-12-04'));
});
