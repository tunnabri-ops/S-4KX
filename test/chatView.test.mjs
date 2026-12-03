// Unit tests for src/chatView.ts — Skill Chat handling + HTML in both languages.
import test from 'node:test';
import assert from 'node:assert/strict';
import { getBundledSkills } from '../out/skills.js';
import { buildSkillChatHtml, escapeHtml, handleSkillChatMessage } from '../out/chatView.js';

const skills = getBundledSkills();

test('Bangla message matches mern-stack, English message matches deploy-free', () => {
  const bn = handleSkillChatMessage('mern app বানাতে চাই', skills, {});
  assert.equal(bn.matches[0].skill.name, 'mern-stack');
  assert.equal(bn.fellBackToFileSuggestions, false);
  assert.ok(bn.reply.includes('mern-stack'));
  const en = handleSkillChatMessage('deploy my app for free', skills, {});
  assert.equal(en.matches[0].skill.name, 'deploy-free');
});

test('unknown words fall back to file-type suggestions and say so', () => {
  const reply = handleSkillChatMessage('zxqv wobble', skills, { fileName: '/work/app/main.py' });
  assert.equal(reply.fellBackToFileSuggestions, true);
  assert.equal(reply.matches[0].skill.name, 'fastapi-stack');
  assert.ok(reply.reply.includes('No skill matched'));
});

test('unknown words with no open file report honestly', () => {
  const reply = handleSkillChatMessage('zxqv wobble', skills, {});
  assert.deepEqual(reply.matches, []);
  assert.equal(reply.fellBackToFileSuggestions, false);
});

test('empty message asks the user to type something', () => {
  const reply = handleSkillChatMessage('   ', skills, {});
  assert.deepEqual(reply.matches, []);
  assert.ok(reply.reply.length > 0);
});

test('at most 3 matches are returned', () => {
  const reply = handleSkillChatMessage('code', skills, {});
  assert.ok(reply.matches.length <= 3);
});

test('chat HTML is self-contained and switches language', () => {
  const bn = buildSkillChatHtml('bn');
  assert.ok(bn.includes('বাংলায়'), 'Bangla hint');
  assert.ok(bn.includes('পাঠাও'), 'Bangla send button');
  const en = buildSkillChatHtml('en');
  assert.ok(en.includes('Ask in Bangla or English'), 'English hint');
  assert.ok(en.includes('>Send<'), 'English send button');
  for (const html of [bn, en]) {
    assert.ok(html.includes('acquireVsCodeApi'));
    assert.ok(!html.includes('src="http'), 'no external scripts');
    assert.ok(html.includes('data-act="insert"'));
    assert.ok(html.includes('data-act="sendToChat"'));
    assert.ok(html.includes('data-act="apply"'));
    assert.ok(html.includes('data-act="copyForAnyAI"'), 'copy for any AI button');
  }
});

test('chat HTML has a voice button with an honest unavailable note', () => {
  const html = buildSkillChatHtml('en');
  assert.ok(html.includes('id="voice"'), 'mic button present');
  assert.ok(html.includes('SpeechRecognition'), 'uses the webview speech API when present');
  assert.ok(html.includes('Voice input is not available in this VS Code'), 'honest fallback text');
  const bn = buildSkillChatHtml('bn');
  assert.ok(bn.includes('ভয়েস ইনপুট পাওয়া যাচ্ছে না'), 'Bangla fallback text');
});

test('escapeHtml neutralises markup', () => {
  assert.equal(escapeHtml('<script>alert(1)</script>'), '&lt;script&gt;alert(1)&lt;/script&gt;');
  assert.equal(escapeHtml('a & b "c"'), 'a &amp; b &quot;c&quot;');
});
