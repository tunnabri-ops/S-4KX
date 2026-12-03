// Skill detail view — renders one skill's full SKILL.md as HTML in a
// VS Code webview panel, with its source, fetched info and action buttons
// (Insert / Send to AI Chat / Apply to Selection / Favorite). The Markdown
// renderer here is deliberately small and safe: it escapes HTML first and
// only supports headings, bold/italic/inline code, fenced code blocks,
// links, lists and paragraphs — enough for real SKILL.md files, with no
// dependency and no script execution from skill content.
import { escapeHtml } from './chatView';
import type { Skill } from './skills';

export interface SkillDetailMeta {
  /** e.g. "fetched 2026-12-04 from tunnabri-ops/ai-agent-skills". */
  fetchedNote?: string;
  /** Bundled data version, e.g. from skills-data.json. */
  version?: string;
}

/** Minimal safe Markdown -> HTML for SKILL.md bodies. */
export function renderMarkdownToHtml(md: string): string {
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  const out: string[] = [];
  let inCode = false;
  let codeLang = '';
  let codeBuf: string[] = [];
  let listOpen = false;
  const closeList = (): void => {
    if (listOpen) {
      out.push('</ul>');
      listOpen = false;
    }
  };
  const inline = (text: string): string => {
    let html = escapeHtml(text);
    html = html.replace(/`([^`]+)`/g, '<code>$1</code>');
    html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    html = html.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
    html = html.replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2">$1</a>');
    return html;
  };
  for (const rawLine of lines) {
    const line = rawLine;
    const fence = line.trim().match(/^```(\S*)\s*$/);
    if (fence) {
      if (inCode) {
        out.push(`<pre><code>${escapeHtml(codeBuf.join('\n'))}</code></pre>`);
        codeBuf = [];
        inCode = false;
      } else {
        closeList();
        inCode = true;
        codeLang = fence[1] || '';
        void codeLang;
      }
      continue;
    }
    if (inCode) {
      codeBuf.push(line);
      continue;
    }
    const heading = line.match(/^(#{1,4})\s+(.*)$/);
    if (heading) {
      closeList();
      const level = heading[1].length;
      out.push(`<h${level}>${inline(heading[2].trim())}</h${level}>`);
      continue;
    }
    const listItem = line.match(/^\s*[-*]\s+(.*)$/);
    if (listItem) {
      if (!listOpen) {
        out.push('<ul>');
        listOpen = true;
      }
      out.push(`<li>${inline(listItem[1])}</li>`);
      continue;
    }
    if (line.trim() === '') {
      closeList();
      continue;
    }
    closeList();
    out.push(`<p>${inline(line.trim())}</p>`);
  }
  if (inCode) {
    out.push(`<pre><code>${escapeHtml(codeBuf.join('\n'))}</code></pre>`);
  }
  closeList();
  return out.join('\n');
}

export interface DetailStrings {
  insert: string;
  sendToChat: string;
  apply: string;
  favorite: string;
  copyForAnyAI: string;
  source: string;
  fetched: string;
  version: string;
}

const DETAIL_STRINGS: Record<'bn' | 'en', DetailStrings> = {
  bn: { insert: 'Insert', sendToChat: 'AI Chat-এ পাঠাও', apply: 'সিলেকশনে প্রয়োগ করো', favorite: 'প্রিয় করো', copyForAnyAI: 'যেকোনো AI-এর জন্য কপি করো', source: 'সোর্স', fetched: 'আনা হয়েছে', version: 'ভার্সন' },
  en: { insert: 'Insert', sendToChat: 'Send to AI Chat', apply: 'Apply to Selection', favorite: 'Favorite', copyForAnyAI: 'Copy for any AI', source: 'Source', fetched: 'Fetched', version: 'Version' }
};

/** Full HTML for the skill detail webview panel. */
export function buildSkillDetailHtml(skill: Skill, meta: SkillDetailMeta = {}, lang: 'bn' | 'en' = 'bn'): string {
  const s = DETAIL_STRINGS[lang];
  const conflictNote =
    skill.conflicts && skill.conflicts.length > 0
      ? `<p class="note">Also available in: ${skill.conflicts.map(escapeHtml).join(', ')} — the ${escapeHtml(skill.sourceLabel || skill.source || 'bundled')} version is shown.</p>`
      : '';
  const fetchedLine = meta.fetchedNote ? `<p class="meta">${escapeHtml(s.fetched)}: ${escapeHtml(meta.fetchedNote)}</p>` : '';
  const versionLine = meta.version ? `<p class="meta">${escapeHtml(s.version)}: ${escapeHtml(meta.version)}</p>` : '';
  return `<!DOCTYPE html>
<html lang="${lang}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<style>
  body { margin: 0; padding: 16px 20px; font-family: var(--vscode-font-family, system-ui, sans-serif); font-size: 13px; line-height: 1.6; color: var(--vscode-foreground); background: var(--vscode-editor-background); }
  h1 { font-size: 20px; margin: 0 0 4px; } h2 { font-size: 16px; margin-top: 20px; } h3, h4 { font-size: 14px; margin-top: 16px; }
  .meta { color: var(--vscode-descriptionForeground); margin: 2px 0; }
  .note { color: var(--vscode-descriptionForeground); }
  .actions { display: flex; gap: 6px; flex-wrap: wrap; margin: 12px 0 16px; }
  button { padding: 6px 12px; border: 1px solid transparent; background: var(--vscode-button-background); color: var(--vscode-button-foreground); border-radius: 4px; cursor: pointer; font: inherit; }
  button.secondary { background: var(--vscode-button-secondaryBackground); color: var(--vscode-button-secondaryForeground); }
  pre { background: var(--vscode-textCodeBlock-background); padding: 10px; border-radius: 6px; overflow: auto; }
  code { font-family: var(--vscode-editor-font-family, monospace); }
  p code { background: var(--vscode-textCodeBlock-background); padding: 1px 4px; border-radius: 3px; }
  a { color: var(--vscode-textLink-foreground); }
</style>
</head>
<body>
<h1>${escapeHtml(skill.name)}</h1>
<p>${escapeHtml(skill.description)}</p>
<p>${escapeHtml(skill.banglaDescription || '')}</p>
<p class="meta">${escapeHtml(s.source)}: ${escapeHtml(skill.sourceLabel || skill.source || 'bundled')} · ${escapeHtml(skill.category)}</p>
${fetchedLine}
${versionLine}
${conflictNote}
<div class="actions">
  <button data-act="insert">${escapeHtml(s.insert)}</button>
  <button data-act="sendToChat">${escapeHtml(s.sendToChat)}</button>
  <button class="secondary" data-act="apply">${escapeHtml(s.apply)}</button>
  <button class="secondary" data-act="copyForAnyAI">${escapeHtml(s.copyForAnyAI)}</button>
  <button class="secondary" data-act="favorite">${escapeHtml(s.favorite)}</button>
</div>
<hr>
${renderMarkdownToHtml(skill.instructions)}
<script>
  const vscode = acquireVsCodeApi();
  document.querySelectorAll('button[data-act]').forEach((b) => {
    b.addEventListener('click', () => {
      vscode.postMessage({ type: b.getAttribute('data-act'), skill: ${JSON.stringify(skill.name)} });
    });
  });
</script>
</body>
</html>`;
}
