// Unit tests for src/templates.ts — real files written to a temp dir.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { TEMPLATES, getTemplate, writeTemplateFiles } from '../out/templates.js';

test('three templates exist with the required files', () => {
  assert.equal(TEMPLATES.length, 3);
  const mern = getTemplate('mern-starter');
  assert.ok(mern);
  const mernPaths = mern.files.map((f) => f.path);
  assert.ok(mernPaths.includes('server/package.json'));
  assert.ok(mernPaths.includes('server/src/index.js'));
  assert.ok(mernPaths.includes('client/src/App.jsx'));
  assert.ok(mernPaths.includes('README.md'));
  assert.ok(mernPaths.includes('.gitignore'));
  assert.ok(getTemplate('python-cli').files.some((f) => f.path === 'test_main.py'));
  assert.ok(getTemplate('static-site').files.some((f) => f.path === 'script.js'));
});

test('MERN server file is real Express code', () => {
  const mern = getTemplate('mern-starter');
  const server = mern.files.find((f) => f.path === 'server/src/index.js').content;
  assert.ok(server.includes("require('express')"));
  assert.ok(server.includes('/api/health'));
  const pkg = JSON.parse(mern.files.find((f) => f.path === 'server/package.json').content);
  assert.ok(pkg.dependencies.express);
  assert.ok(pkg.dependencies.mongoose);
});

test('Python CLI template is runnable', async () => {
  const dir = mkdtempSync(join(tmpdir(), 's4kx-py-'));
  const result = writeTemplateFiles(getTemplate('python-cli'), dir);
  assert.equal(result.skipped.length, 0);
  assert.ok(result.written.includes('main.py'));
  const { execFileSync } = await import('node:child_process');
  const out = execFileSync('python3', [join(dir, 'main.py'), 'greet', '--name', 'Nahid', '--count', '2'], { encoding: 'utf8' });
  assert.equal(out, 'Hello, Nahid!\nHello, Nahid!\n');
});

test('writeTemplateFiles writes files and never overwrites existing ones', () => {
  const dir = mkdtempSync(join(tmpdir(), 's4kx-static-'));
  const first = writeTemplateFiles(getTemplate('static-site'), dir);
  assert.ok(first.written.length >= 4);
  assert.ok(existsSync(join(dir, 'index.html')));
  assert.ok(readFileSync(join(dir, 'script.js'), 'utf8').includes('dark'));
  const second = writeTemplateFiles(getTemplate('static-site'), dir);
  assert.equal(second.written.length, 0);
  assert.equal(second.skipped.length, first.written.length);
});
