// Usage dashboard — a local-only stats view. All numbers come from the
// usage stats stored in VS Code globalState by this extension; nothing is
// sent anywhere. Pure HTML builder over DashboardData (see usageStats.ts).
import { escapeHtml } from './chatView';
import type { DashboardData } from './usageStats';

/** Full HTML for the usage dashboard webview panel. */
export function buildUsageDashboardHtml(data: DashboardData): string {
  const maxDay = Math.max(1, ...data.last7Days.map((d) => d.count));
  const rows = data.last7Days
    .map((d) => {
      const width = Math.round((d.count / maxDay) * 100);
      return `<tr><td>${escapeHtml(d.date)}</td><td><div class="bar" style="width:${width}%"></div></td><td>${d.count}</td></tr>`;
    })
    .join('\n');
  const topRows =
    data.top.length > 0
      ? data.top
          .map(
            (t, i) =>
              `<tr><td>${i + 1}</td><td>${escapeHtml(t.name)}</td><td>${t.count}</td><td>${escapeHtml(t.lastUsed.slice(0, 10))}</td></tr>`
          )
          .join('\n')
      : '<tr><td colspan="4">No skills used yet — insert or send a skill and it will show up here.</td></tr>';
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<style>
  body { margin: 0; padding: 16px 20px; font-family: var(--vscode-font-family, system-ui, sans-serif); font-size: 13px; line-height: 1.6; color: var(--vscode-foreground); background: var(--vscode-editor-background); }
  h1 { font-size: 20px; margin: 0 0 4px; } h2 { font-size: 16px; margin-top: 20px; }
  .total { font-size: 28px; font-weight: 700; }
  .note { color: var(--vscode-descriptionForeground); }
  table { border-collapse: collapse; width: 100%; max-width: 640px; }
  td, th { border-bottom: 1px solid var(--vscode-panel-border, #444); padding: 6px 8px; text-align: left; }
  .bar { height: 12px; background: var(--vscode-button-background); border-radius: 2px; min-width: 2px; }
</style>
</head>
<body>
<h1>S-4KX Usage</h1>
<p class="note">Local only — these numbers never leave your machine.</p>
<p><span class="total">${data.totalUses}</span> total skill uses</p>
<h2>Top skills</h2>
<table><tr><th>#</th><th>Skill</th><th>Uses</th><th>Last used</th></tr>
${topRows}
</table>
<h2>Last 7 days</h2>
<table><tr><th>Date</th><th></th><th>Uses</th></tr>
${rows}
</table>
</body>
</html>`;
}
