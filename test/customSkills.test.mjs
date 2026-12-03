// Unit tests for src/customSkills.ts — round-trip through a temp dir.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  isValidSkillName,
  loadCustomSkills,
  saveCustomSkill,
  deleteCustomSkill
} from '../out/customSkills.js';

test('skill name validation', () => {
  assert.ok(isValidSkillName('my-skill'));
  assert.ok(isValidSkillName('a1'));
  assert.ok(!isValidSkillName('My Skill'));
  assert.ok(!isValidSkillName('x'));
  assert.ok(!isValidSkillName('-bad'));
  assert.ok(!isValidSkillName('has space'));
});

test('save -> load -> delete round trip', () => {
  const dir = mkdtempSync(join(tmpdir(), 's4kx-custom-'));
  assert.deepEqual(loadCustomSkills(dir), []);
  const path = saveCustomSkill(dir, {
    name: 'My-Cool-Skill',
    description: 'Use when testing custom skills.',
    banglaDescription: 'কাস্টম স্কিল পরীক্ষার জন্য।',
    instructions: 'Do the thing, then check it twice.'
  });
  assert.ok(path.endsWith('my-cool-skill.json'));
  const loaded = loadCustomSkills(dir);
  assert.equal(loaded.length, 1);
  assert.equal(loaded[0].name, 'my-cool-skill');
  assert.equal(loaded[0].category, 'My Skills');
  assert.equal(loaded[0].custom, true);
  assert.equal(loaded[0].banglaDescription, 'কাস্টম স্কিল পরীক্ষার জন্য।');
  assert.ok(deleteCustomSkill(dir, 'my-cool-skill'));
  assert.deepEqual(loadCustomSkills(dir), []);
  assert.equal(deleteCustomSkill(dir, 'my-cool-skill'), false);
});

test('invalid input is rejected', () => {
  const dir = mkdtempSync(join(tmpdir(), 's4kx-custom-bad-'));
  assert.throws(() => saveCustomSkill(dir, { name: 'Bad Name!', description: 'd', instructions: 'i' }));
  assert.throws(() => saveCustomSkill(dir, { name: 'ok-name', description: '', instructions: 'i' }));
  assert.throws(() => saveCustomSkill(dir, { name: 'ok-name', description: 'd', instructions: '   ' }));
});

test('corrupt JSON files are ignored, good ones still load', () => {
  const dir = mkdtempSync(join(tmpdir(), 's4kx-custom-corrupt-'));
  writeFileSync(join(dir, 'broken.json'), '{not json', 'utf8');
  writeFileSync(join(dir, 'no-fields.json'), JSON.stringify({ name: 'x' }), 'utf8');
  saveCustomSkill(dir, { name: 'good-one', description: 'd', instructions: 'i' });
  const loaded = loadCustomSkills(dir);
  assert.deepEqual(loaded.map((s) => s.name), ['good-one']);
});

test('missing directory loads as empty', () => {
  assert.deepEqual(loadCustomSkills(join(tmpdir(), 's4kx-no-such-dir-xyz')), []);
});

test('saving the same name again overwrites (edit), never duplicates', () => {
  const dir = mkdtempSync(join(tmpdir(), 's4kx-custom-edit-'));
  saveCustomSkill(dir, { name: 'edit-me', description: 'first version', instructions: 'v1' });
  saveCustomSkill(dir, { name: 'edit-me', description: 'second version', instructions: 'v2' });
  const loaded = loadCustomSkills(dir);
  assert.equal(loaded.length, 1);
  assert.equal(loaded[0].description, 'second version');
  assert.equal(loaded[0].instructions, 'v2');
});
