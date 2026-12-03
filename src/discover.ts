// Discover trending skill repos — a small curated list plus GitHub's
// repository search API (unauthenticated, so it shares the 60 requests /
// hour limit with everything else; results are cached for one hour and a
// 403 is reported as a rate limit, never a crash).
//
// Honest scope note: the public search API cannot search file contents
// without authentication, so Discover searches repository names /
// descriptions for "agent skills" and shows the top-starred matches —
// a repo is only confirmed to contain skills when the user adds it as a
// source and S-4KX reads its SKILL.md files.
import { CURATED_PACKS } from './packs';
import { escapeHtml } from './chatView';

export interface DiscoveredRepo {
  owner: string;
  repo: string;
  /** Stars from the search API; null for curated entries (not fetched). */
  stars: number | null;
  description: string;
  url: string;
}

/** The curated starting list for Discover (same repos as the skill packs). */
export function curatedDiscoverRepos(): DiscoveredRepo[] {
  return CURATED_PACKS.map((p) => ({
    owner: p.source.owner,
    repo: p.source.repo,
    stars: null,
    description: p.description,
    url: `https://github.com/${p.source.owner}/${p.source.repo}`
  }));
}

export const DISCOVER_CACHE_TTL_MS = 60 * 60 * 1000;

/** GitHub repository search URL for a query, top-starred first, 10 results. */
export function buildDiscoverSearchUrl(query: string): string {
  const q = query.trim() || 'agent skills';
  const params = new URLSearchParams({
    q: `${q} in:name,description`,
    sort: 'stars',
    order: 'desc',
    per_page: '10'
  });
  return `https://api.github.com/search/repositories?${params.toString()}`;
}

/** Parse a repository search response. Throws on malformed input. */
export function parseDiscoverSearchResponse(jsonText: string): DiscoveredRepo[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error('GitHub search returned invalid JSON.');
  }
  if (!parsed || typeof parsed !== 'object' || !Array.isArray((parsed as { items?: unknown }).items)) {
    throw new Error('GitHub search returned an unexpected response.');
  }
  const out: DiscoveredRepo[] = [];
  for (const item of (parsed as { items: unknown[] }).items.slice(0, 10)) {
    if (!item || typeof item !== 'object') {
      continue;
    }
    const e = item as { full_name?: unknown; stargazers_count?: unknown; description?: unknown; html_url?: unknown };
    if (typeof e.full_name !== 'string' || !e.full_name.includes('/')) {
      continue;
    }
    const [owner, repo] = e.full_name.split('/');
    out.push({
      owner,
      repo,
      stars: typeof e.stargazers_count === 'number' ? e.stargazers_count : null,
      description: typeof e.description === 'string' ? e.description : '',
      url: typeof e.html_url === 'string' ? e.html_url : `https://github.com/${e.full_name}`
    });
  }
  return out;
}

/** The Discover sidebar webview HTML. Curated repos are rendered in; search results arrive by message. */
export function buildDiscoverHtml(curated: DiscoveredRepo[]): string {
  const curatedRows = curated
    .map(
      (r) =>
        `<div class="card"><h3>${escapeHtml(r.owner)}/${escapeHtml(r.repo)}</h3>` +
        `<p>${escapeHtml(r.description)}</p>` +
        `<div class="actions"><button data-owner="${escapeHtml(r.owner)}" data-repo="${escapeHtml(r.repo)}">Add as Source</button>` +
        `<a href="${escapeHtml(r.url)}">GitHub</a></div></div>`
    )
    .join('\n');
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<style>
  * { box-sizing: border-box; }
  body { margin: 0; padding: 10px; font-family: var(--vscode-font-family, system-ui, sans-serif); font-size: 13px; color: var(--vscode-foreground); background: var(--vscode-sideBar-background); }
  p.hint { color: var(--vscode-descriptionForeground); margin: 0 0 10px; line-height: 1.5; }
  .row { display: flex; gap: 6px; }
  #q { flex: 1; padding: 7px 9px; border: 1px solid var(--vscode-input-border, #555); background: var(--vscode-input-background); color: var(--vscode-input-foreground); border-radius: 4px; font: inherit; }
  button { padding: 7px 12px; border: 1px solid transparent; background: var(--vscode-button-background); color: var(--vscode-button-foreground); border-radius: 4px; cursor: pointer; font: inherit; }
  button:disabled { opacity: 0.5; cursor: default; }
  #status { margin: 10px 0; line-height: 1.5; color: var(--vscode-descriptionForeground); }
  h2 { font-size: 13px; margin: 14px 0 8px; }
  .card { border: 1px solid var(--vscode-panel-border, #444); border-radius: 6px; padding: 10px; margin-bottom: 8px; background: var(--vscode-editor-background); }
  .card h3 { margin: 0 0 4px; font-size: 13px; }
  .card p { margin: 4px 0; line-height: 1.5; }
  .card .stars { color: var(--vscode-descriptionForeground); font-size: 12px; }
  .card .actions { display: flex; gap: 10px; align-items: center; margin-top: 8px; }
  .card .actions button { padding: 4px 9px; font-size: 12px; }
  .card a { color: var(--vscode-textLink-foreground); font-size: 12px; }
</style>
</head>
<body>
<p class="hint">Find skill repos on GitHub. Search looks in repo names and descriptions (the public search API cannot search file contents without a login) — a repo is only confirmed to have skills when you add it and S-4KX reads its SKILL.md files.</p>
<div class="row">
  <input id="q" type="text" placeholder="agent skills…" />
  <button id="search">Search</button>
</div>
<div id="status"></div>
<div id="results"></div>
<h2>Curated</h2>
${curatedRows}
<script>
  const vscode = acquireVsCodeApi();
  const input = document.getElementById('q');
  const searchBtn = document.getElementById('search');
  const statusEl = document.getElementById('status');
  const resultsEl = document.getElementById('results');

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function bindAddButtons(root) {
    root.querySelectorAll('button[data-owner]').forEach((b) => {
      b.addEventListener('click', () => {
        b.disabled = true;
        vscode.postMessage({ type: 'addSource', owner: b.getAttribute('data-owner'), repo: b.getAttribute('data-repo') });
      });
    });
  }

  function doSearch() {
    searchBtn.disabled = true;
    statusEl.textContent = 'Searching GitHub…';
    vscode.postMessage({ type: 'search', query: input.value.trim() });
  }

  searchBtn.addEventListener('click', doSearch);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { doSearch(); } });
  bindAddButtons(document);

  window.addEventListener('message', (event) => {
    const msg = event.data;
    if (msg.type !== 'searchResults') { return; }
    searchBtn.disabled = false;
    if (msg.error) {
      statusEl.textContent = msg.error;
      return;
    }
    statusEl.textContent = (msg.cached ? 'Cached results for "' : 'Top results for "') + msg.query + '"' + (msg.repos.length === 0 ? ' — nothing found.' : '');
    resultsEl.innerHTML = msg.repos.map((r) =>
      '<div class="card"><h3>' + esc(r.owner) + '/' + esc(r.repo) + '</h3>' +
      '<p>' + esc(r.description || '') + '</p>' +
      '<p class="stars">' + (r.stars === null ? '' : '★ ' + r.stars + ' stars · ') + '<a href="' + esc(r.url) + '">GitHub</a></p>' +
      '<div class="actions"><button data-owner="' + esc(r.owner) + '" data-repo="' + esc(r.repo) + '">Add as Source</button></div></div>'
    ).join('');
    bindAddButtons(resultsEl);
  });
</script>
</body>
</html>`;
}
