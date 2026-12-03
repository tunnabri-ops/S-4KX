// Unit tests for src/chatMatch.ts — Bangla + English queries, context boosts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { getBundledSkills } from '../out/skills.js';
import {
  bestSkillForMessage,
  matchSkillsForMessage,
  rankSkillsForDiagnostics,
  rankSkillsForEditor,
  tokenize
} from '../out/chatMatch.js';

const skills = getBundledSkills();

test('Bangla query matches the right skill with a reason', () => {
  const matches = matchSkillsForMessage(skills, 'mern app বানাতে চাই');
  assert.ok(matches.length > 0);
  assert.equal(matches[0].skill.name, 'mern-stack');
  assert.ok(matches[0].score > 0);
  assert.ok(matches[0].reasons.length > 0);
  assert.ok(matches[0].reasons.some((r) => r.includes('mern')));
});

test('Bangla code-review query', () => {
  const matches = matchSkillsForMessage(skills, 'code review করো');
  assert.equal(matches[0].skill.name, 'code-reviewer');
});

test('English deploy query', () => {
  const matches = matchSkillsForMessage(skills, 'deploy my app for free');
  assert.equal(matches[0].skill.name, 'deploy-free');
});

test('English test query', () => {
  const matches = matchSkillsForMessage(skills, 'write tests for this code');
  assert.equal(matches[0].skill.name, 'test-writer');
});

test('English flutter query', () => {
  const matches = matchSkillsForMessage(skills, 'I want to build a flutter mobile app');
  assert.equal(matches[0].skill.name, 'flutter-app');
});

test('scores are sorted best-first and bestSkillForMessage agrees', () => {
  const matches = matchSkillsForMessage(skills, 'review my code for security issues');
  for (let i = 1; i < matches.length; i++) {
    assert.ok(matches[i - 1].score >= matches[i].score, 'scores must be descending');
  }
  assert.equal(bestSkillForMessage(skills, 'review my code for security issues').skill.name, matches[0].skill.name);
});

test('file language boosts the right skill', () => {
  const matches = matchSkillsForMessage(skills, 'build a backend', { fileName: '/work/app/main.py' });
  assert.equal(matches[0].skill.name, 'fastapi-stack');
  assert.ok(matches[0].reasons.some((r) => r.includes('file type')));
});

test('recent use adds a point and a reason', () => {
  const matches = matchSkillsForMessage(skills, 'code review', { recent: ['code-reviewer'] });
  assert.equal(matches[0].skill.name, 'code-reviewer');
  assert.ok(matches[0].reasons.some((r) => r.includes('recently')));
});

test('no match returns an empty list (caller falls back to file suggestions)', () => {
  assert.deepEqual(matchSkillsForMessage(skills, 'zxqv wobble'), []);
  assert.equal(bestSkillForMessage(skills, 'zxqv wobble'), undefined);
});

test('tokenize drops stopwords in both languages', () => {
  assert.deepEqual(tokenize('I want to build a MERN app'), ['build', 'mern', 'app']);
  assert.deepEqual(tokenize('mern app বানাতে চাই'), ['mern', 'app', 'বানাতে']);
});

test('rankSkillsForEditor ranks file-type suggestions with descending scores', () => {
  const ranked = rankSkillsForEditor(skills, '/work/app/main.py', []);
  assert.equal(ranked[0].skill.name, 'fastapi-stack');
  for (let i = 1; i < ranked.length; i++) {
    assert.ok(ranked[i - 1].score > ranked[i].score);
  }
  const withRecent = rankSkillsForEditor(skills, '/work/app/main.py', ['test-writer']);
  const testEntry = withRecent.find((r) => r.skill.name === 'test-writer');
  assert.ok(testEntry.reasons.some((r) => r.includes('recently')));
});

test('rankSkillsForDiagnostics suggests debugging skills only when there are errors', () => {
  assert.deepEqual(rankSkillsForDiagnostics(skills, false), []);
  const ranked = rankSkillsForDiagnostics(skills, true);
  assert.deepEqual(ranked.map((r) => r.skill.name), ['bug-hunter', 'code-reviewer', 'quality-gate']);
  assert.ok(ranked[0].score > ranked[1].score);
});
