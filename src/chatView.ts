// Skill Chat webview — the HTML for the "Skill Chat" sidebar view and the
// pure message handling behind it. The webview itself only renders what the
// extension sends it; all matching runs in the extension host through
// matchSkillsForMessage (see chatMatch.ts), so the scoring stays testable
// without VS Code. No external resources, no network calls from the webview.
import { matchSkillsForMessage, rankSkillsForEditor } from './chatMatch';
import type { MatchContext, SkillMatch } from './chatMatch';
import { suggestSkillsForFile } from './skills';
import type { Skill } from './skills';

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface ChatReply {
  matches: SkillMatch[];
  /** Plain-language explanation shown above the matches. */
  reply: string;
  /** True when no keyword matched and file-type suggestions are shown instead. */
  fellBackToFileSuggestions: boolean;
}

/**
 * Handle one user message in Skill Chat. Returns the top 3 matches with
 * their scores and reasons, or — when nothing matches — the file-type
 * suggestions for the open file, clearly labelled as a fallback.
 */
export function handleSkillChatMessage(
  text: string,
  skills: Skill[],
  context: MatchContext = {}
): ChatReply {
  const trimmed = text.trim();
  if (!trimmed) {
    return { matches: [], reply: 'Type what you want to do, for example "mern app বানাতে চাই" or "code review করো".', fellBackToFileSuggestions: false };
  }
  const matches = matchSkillsForMessage(skills, trimmed, context).slice(0, 3);
  if (matches.length > 0) {
    const best = matches[0];
    return {
      matches,
      reply: `Best match: ${best.skill.name} (score ${best.score}). Matching is keyword + file-context scoring — no AI is running here; pick a skill and send it to your AI chat.`,
      fellBackToFileSuggestions: false
    };
  }
  const fileSuggestions = context.fileName ? suggestSkillsForFile(skills, context.fileName) : [];
  if (fileSuggestions.length > 0) {
    const ranked = rankSkillsForEditor(skills, context.fileName!, context.recent || []);
    return {
      matches: ranked.slice(0, 3),
      reply: 'No skill matched those words, so here are the best skills for the file you have open. Try naming a skill, e.g. "mern-stack", "test লেখো", or "deploy করো".',
      fellBackToFileSuggestions: true
    };
  }
  return {
    matches: [],
    reply: 'No skill matched those words. Try naming a skill, e.g. "mern-stack", "code review করো", or "deploy করো".',
    fellBackToFileSuggestions: false
  };
}

export type ChatLanguage = 'bn' | 'en';

const CHAT_STRINGS: Record<ChatLanguage, { hint: string; placeholder: string; send: string; tryLabel: string; matching: string; voice: string; voiceListening: string; voiceUnavailable: string; voiceDenied: string }> = {
  bn: {
    hint: 'বাংলায় বা ইংরেজিতে লিখুন আপনি কী করতে চান। S-4KX সবচেয়ে ভালো স্কিলটি মেলাবে এবং <b>কেন</b> মিলেছে তা দেখাবে — এখানে কোনো AI চলে না, মেলানো হয় কীওয়ার্ড + ফাইল-কনটেক্সট স্কোরিং দিয়ে।',
    placeholder: 'mern app বানাতে চাই… / code review করো…',
    send: 'পাঠাও',
    tryLabel: 'চেষ্টা করুন:',
    matching: 'স্কিল মেলানো হচ্ছে…',
    voice: 'Voice',
    voiceListening: 'শুনছি… আবার চাপ দিলে থামবে',
    voiceUnavailable: 'এই VS Code-এ ভয়েস ইনপুট পাওয়া যাচ্ছে না — লিখে পাঠান।',
    voiceDenied: 'মাইক্রোফোনের অনুমতি দেওয়া হয়নি — লিখে পাঠান।'
  },
  en: {
    hint: 'Ask in Bangla or English what you want to do. S-4KX matches the best skill and shows <b>why</b> it matched — no AI runs here, the matching is keyword + file-context scoring.',
    placeholder: 'I want to build a MERN app… / review my code…',
    send: 'Send',
    tryLabel: 'Try:',
    matching: 'Matching skills…',
    voice: 'Voice',
    voiceListening: 'Listening… press again to stop',
    voiceUnavailable: 'Voice input is not available in this VS Code — type your message instead.',
    voiceDenied: 'Microphone permission was denied — type your message instead.'
  }
};

/** The Skill Chat sidebar webview HTML. Self-contained: inline CSS + JS only. */
export function buildSkillChatHtml(lang: ChatLanguage = 'bn'): string {
  const t = CHAT_STRINGS[lang];
  return `<!DOCTYPE html>
<html lang="${lang}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<style>
  * { box-sizing: border-box; }
  body { margin: 0; padding: 10px; font-family: var(--vscode-font-family, system-ui, sans-serif); font-size: 13px; color: var(--vscode-foreground); background: var(--vscode-sideBar-background); }
  p.hint { color: var(--vscode-descriptionForeground); margin: 0 0 10px; line-height: 1.5; }
  .row { display: flex; gap: 6px; }
  #msg { flex: 1; padding: 7px 9px; border: 1px solid var(--vscode-input-border, #555); background: var(--vscode-input-background); color: var(--vscode-input-foreground); border-radius: 4px; font: inherit; }
  button { padding: 7px 12px; border: 1px solid var(--vscode-button-border, transparent); background: var(--vscode-button-background); color: var(--vscode-button-foreground); border-radius: 4px; cursor: pointer; font: inherit; }
  button.secondary { background: var(--vscode-button-secondaryBackground); color: var(--vscode-button-secondaryForeground); }
  button:disabled { opacity: 0.5; cursor: default; }
  #reply { margin: 12px 0 8px; line-height: 1.5; color: var(--vscode-descriptionForeground); }
  .note { margin: 6px 0 0; line-height: 1.5; color: var(--vscode-descriptionForeground); font-size: 12px; }
  .card { border: 1px solid var(--vscode-panel-border, #444); border-radius: 6px; padding: 10px; margin-bottom: 8px; background: var(--vscode-editor-background); }
  .card h3 { margin: 0 0 4px; font-size: 13px; }
  .card .score { float: right; color: var(--vscode-descriptionForeground); font-weight: normal; }
  .card p { margin: 4px 0; line-height: 1.5; }
  .card .why { color: var(--vscode-descriptionForeground); font-size: 12px; }
  .card .actions { display: flex; gap: 6px; margin-top: 8px; flex-wrap: wrap; }
  .card .actions button { padding: 4px 9px; font-size: 12px; }
  .examples { margin-top: 12px; color: var(--vscode-descriptionForeground); line-height: 1.8; }
  .examples button { background: none; border: 1px solid var(--vscode-panel-border, #444); color: var(--vscode-textLink-foreground); padding: 2px 8px; font-size: 12px; border-radius: 10px; margin: 0 4px 4px 0; }
</style>
</head>
<body>
<p class="hint">${t.hint}</p>
<div class="row">
  <input id="msg" type="text" placeholder="${escapeHtml(t.placeholder)}" />
  <button id="voice" class="secondary" type="button">${escapeHtml(t.voice)}</button>
  <button id="send">${escapeHtml(t.send)}</button>
</div>
<div id="voice-note" class="note"></div>
<div id="reply"></div>
<div id="results"></div>
<div class="examples">${escapeHtml(t.tryLabel)}
  <button data-q="mern app বানাতে চাই">mern app বানাতে চাই</button>
  <button data-q="code review করো">code review করো</button>
  <button data-q="deploy my app for free">deploy my app for free</button>
  <button data-q="write tests for this code">write tests for this code</button>
</div>
<script>
  const vscode = acquireVsCodeApi();
  const input = document.getElementById('msg');
  const sendBtn = document.getElementById('send');
  const voiceBtn = document.getElementById('voice');
  const voiceNote = document.getElementById('voice-note');
  const replyEl = document.getElementById('reply');
  const resultsEl = document.getElementById('results');
  const matchingText = ${JSON.stringify(t.matching)};
  const voiceListeningText = ${JSON.stringify(t.voiceListening)};
  const voiceUnavailableText = ${JSON.stringify(t.voiceUnavailable)};
  const voiceDeniedText = ${JSON.stringify(t.voiceDenied)};
  const voiceLabel = ${JSON.stringify(t.voice)};
  const panelLang = ${JSON.stringify(lang)};

  // Voice input uses the webview's built-in speech recognition where the
  // platform provides it. Where it does not exist, the button says so
  // honestly instead of pretending to transcribe.
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  let recognition = null;
  let listening = false;
  if (!SpeechRecognition) {
    voiceBtn.disabled = true;
    voiceNote.textContent = voiceUnavailableText;
  } else {
    voiceBtn.addEventListener('click', () => {
      if (listening && recognition) {
        recognition.stop();
        return;
      }
      recognition = new SpeechRecognition();
      recognition.lang = panelLang === 'bn' ? 'bn-BD' : 'en-US';
      recognition.interimResults = true;
      recognition.continuous = false;
      recognition.onresult = (event) => {
        let text = '';
        for (let i = 0; i < event.results.length; i++) {
          text += event.results[i][0].transcript;
        }
        input.value = text;
      };
      recognition.onerror = (event) => {
        listening = false;
        voiceBtn.textContent = voiceLabel;
        voiceNote.textContent = event.error === 'not-allowed' ? voiceDeniedText : voiceUnavailableText;
      };
      recognition.onend = () => {
        listening = false;
        voiceBtn.textContent = voiceLabel;
        voiceNote.textContent = '';
      };
      try {
        recognition.start();
        listening = true;
        voiceBtn.textContent = voiceListeningText;
        voiceNote.textContent = '';
      } catch (e) {
        voiceNote.textContent = voiceUnavailableText;
      }
    });
  }

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function send() {
    const text = input.value.trim();
    if (!text) { return; }
    sendBtn.disabled = true;
    replyEl.textContent = matchingText;
    resultsEl.innerHTML = '';
    vscode.postMessage({ type: 'chat', text: text });
  }

  sendBtn.addEventListener('click', send);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { send(); } });
  document.querySelectorAll('.examples button').forEach((b) => {
    b.addEventListener('click', () => { input.value = b.getAttribute('data-q'); send(); });
  });

  window.addEventListener('message', (event) => {
    const msg = event.data;
    if (msg.type !== 'chatReply') { return; }
    sendBtn.disabled = false;
    input.value = '';
    replyEl.textContent = msg.reply || '';
    if (!msg.matches || msg.matches.length === 0) {
      resultsEl.innerHTML = '';
      return;
    }
    resultsEl.innerHTML = msg.matches.map((m, i) => {
      const s = m.skill;
      const why = (m.reasons || []).map(esc).join('<br>');
      return '<div class="card">' +
        '<h3>' + (i + 1) + '. ' + esc(s.name) + '<span class="score">score ' + m.score + '</span></h3>' +
        '<p>' + esc(s.description) + '</p>' +
        '<p>' + esc(s.banglaDescription || '') + '</p>' +
        '<p class="why">Source: ' + esc(s.sourceLabel || s.source || 'bundled') + '<br>' + why + '</p>' +
        '<div class="actions">' +
        '<button data-act="insert" data-name="' + esc(s.name) + '">Insert</button>' +
        '<button data-act="sendToChat" data-name="' + esc(s.name) + '">Send to AI Chat</button>' +
        '<button class="secondary" data-act="apply" data-name="' + esc(s.name) + '">Apply to Selection</button>' +
        '<button class="secondary" data-act="copyForAnyAI" data-name="' + esc(s.name) + '">Copy for any AI</button>' +
        '</div></div>';
    }).join('');
    resultsEl.querySelectorAll('button[data-act]').forEach((b) => {
      b.addEventListener('click', () => {
        vscode.postMessage({ type: b.getAttribute('data-act'), skill: b.getAttribute('data-name') });
      });
    });
  });
</script>
</body>
</html>`;
}
