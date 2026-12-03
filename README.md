# S-4KX

## Universal GitHub Skill Hub for VS Code

S-4KX — Use any GitHub repo's AI agent skills inside VS Code: bundled skills by default, add any repo or your own skills, chat normally, and auto-activate when you code with any AI.

S-4KX ships with 30 AI agent skills from [ai-agent-skills](https://github.com/tunnabri-ops/ai-agent-skills) bundled in, working offline. You can also load skills from any other GitHub repo, write your own, install curated packs, or share your whole setup as one JSON file. Every skill carries a one-line Bangla description alongside the English one.

## Install

No Marketplace publish is needed to use it:

```bash
git clone https://github.com/tunnabri-ops/S-4KX
cd S-4KX
npm install
```

Then open the folder in VS Code and press **F5** — a new Extension Development Host window opens with S-4KX running.

To install it permanently in your own VS Code:

```bash
npx @vscode/vsce package
# then in VS Code: Extensions view → … → Install from VSIX → pick the .vsix file
```

## What S-4KX can do

1. **Skill sources from any GitHub repo** — `S-4KX: Add Skill Source (Any GitHub Repo)` takes `owner/repo` (or a full github.com URL), a branch (default `main`) and an optional subfolder (e.g. `skills/`). It reads `skills.json` when the repo has one, otherwise scans the folder for `*/SKILL.md`. Sources can be enabled, disabled, refreshed or removed (`S-4KX: Manage Skill Sources`, `S-4KX: Refresh Skill Sources`). Sources are saved in VS Code global state and mirrored to the `s4kx.skillSources` setting. If two sources have a skill with the same name, the highest-priority one wins (your custom skills first, then sources in the order you added them, then the bundled skills) and the detail view notes the other source. A refresh shows a short summary — how many skills are new, updated or removed — instead of silently replacing them. Fetching uses unauthenticated GitHub requests, so the API limit is 60 requests/hour; when the limit is hit, S-4KX reports it and keeps your existing skills. Offline, the last fetched skills are kept.
2. **Bundled skills, offline** — the 30 ai-agent-skills are bundled in the extension and always work with no internet, marked source `bundled`.
3. **Your own skills** — `S-4KX: Add a Custom Skill` (name + description + instructions), `S-4KX: Import Skill from GitHub URL` (a `raw.githubusercontent.com/.../SKILL.md` link) and `S-4KX: Import Skills from Local Folder` (reads `*/SKILL.md`). Custom skills live under "My Skills", can be edited by saving the same name again, and deleted with `S-4KX: Delete a Custom Skill`.
4. **Curated skill packs** — `S-4KX: Install a Curated Skill Pack` offers three one-click packs: AI Agent Skills (the default 30), Anthropic Skills, and Superpowers. Before installing, it shows the pack's skill count and first few skill names and asks for confirmation.
5. **Skill Chat** — the "Skill Chat" view in the S-4KX sidebar. Type normally in Bangla or English ("mern app বানাতে চাই", "code review করো", "deploy my app for free"). S-4KX matches skills by keyword + active-file context scoring and shows each match with its score and the reason it matched (for example `matched "mern" in name (+6)`). Buttons on each match: Insert, Send to AI Chat, Apply to Selection, Copy for any AI. No AI runs in this panel — the matching is transparent scoring, and the panel says so. A microphone button uses the webview's built-in speech recognition where the platform provides it; where it does not, the panel says "Voice input is not available in this VS Code" instead of pretending to transcribe.
6. **Auto-activate while you code** — when you change editor, save, pause after typing, or open Copilot/Claude/Cursor chat, S-4KX suggests the top skill for the file in the status bar and, at most once per file + skill + reason, as a notification with Insert / Send to AI Chat / "Don't suggest again" buttons. It reacts to observable VS Code events only — it cannot see inside Copilot, Claude or Cursor, and it does not claim to. Turn it off with the `s4kx.autoActivate` setting (default on).
7. **Error-triggered suggestion** — when the active file has diagnostics errors, the status bar suggests the debugging skill first (`bug-hunter`, then `code-reviewer`, `quality-gate`), throttled to at most one notification per minute.
8. **Sidebar tree, search, favorites, recent, most used** — the "AI Skills" view groups skills by category with a source badge on every skill (e.g. `[tunnabri-ops/ai-agent-skills]`). Search filters the tree. Star skills to pin them under Favorites; the last 10 used skills appear under Recent; the 5 most used appear under Most used (counts are stored locally only). `S-4KX: Sort Skills by Most Used` toggles sorting inside each category by usage count.
9. **Insert / Apply / Send** — `S-4KX: Insert Skill at Cursor` inserts the skill's full instructions; `S-4KX: Apply Skill to Selected Code` builds a prompt of skill + selected code; `S-4KX: Send Skill to Copilot Chat` opens Copilot Chat with the skill pre-filled (if VS Code does not accept a pre-filled query, the prompt is copied to the clipboard instead). The `@s4kx-skills` chat participant answers in Copilot Chat — type `@s4kx-skills mern-stack`.
10. **Skill chains and project templates** — `S-4KX: Run a Skill Chain` runs one of 5 chains (for example Plan → Build → Test → Ship). `S-4KX: Create Project from Template` scaffolds a real starter: MERN Starter (Express + Mongoose API with a health route, Vite React client), Python CLI (argparse app with real pytest tests), or Static Site (HTML/CSS/JS with a working dark-mode toggle).
11. **Skill detail view** — clicking a skill in the tree opens a panel rendering its full SKILL.md, with its source, category, fetched date (for GitHub sources) or bundled version, a note when another source has the same skill, and Insert / Send to AI Chat / Apply to Selection / Copy for any AI / Favorite buttons.
12. **Export / import your setup as a pack** — `S-4KX: Export My Skills as a Pack` writes one JSON file with your custom skills and your source list; `S-4KX: Import a Skills Pack` reads such a file back. Invalid entries in an imported file are skipped and counted.
13. **Update diff summary** — `S-4KX: Update Skills from GitHub` and `S-4KX: Refresh Skill Sources` both report how many skills are new, updated and removed. The bundled update still skips upstream skill names that are not part of the bundle (the live `skills.json` currently lists an older 16-skill generation, so an update today reports those 16 as skipped and leaves the bundled 30 untouched).
14. **Bangla / English toggle** — the `s4kx.language` setting (`bn` or `en`, default `bn`) switches the Skill Chat panel and skill-detail buttons between Bangla and English. Skill matching works in both languages either way.
15. **Per-project skills** — a workspace can carry its own `.vscode/s4kx.json` with `skillSources` and an optional `enabledSkills` allow-list. Project sources are loaded when VS Code opens the folder, extend the global ones, and win conflicts; `enabledSkills`, when present, limits which project-source skills are used. `S-4KX: Create Project Skills Config (.vscode/s4kx.json)` creates the file for you. A corrupt project file shows one warning and project skills stay off until it is fixed.
16. **Discover trending skill repos** — the "Discover" view lists curated skill repos and can search GitHub's repository search API for "agent skills" (top-starred first, results cached for one hour). Search looks in repo names and descriptions only — the public search API cannot search file contents without a login — and a repo is only confirmed to contain skills when you add it as a source and S-4KX reads its SKILL.md files. Each result has an "Add as Source" button (tries the `skills/` folder, then the repo root).
17. **Send to any AI** — `S-4KX: Send Skill to Any AI` offers Copilot Chat, or "Copy prompt for any AI", which copies the skill (plus selected code, when there is a selection) to the clipboard for pasting into Claude, Cursor, ChatGPT or any AI. VS Code cannot send text directly into other tools' chats, and the message says so.
18. **Usage dashboard** — `S-4KX: Show Usage Dashboard` shows total skill uses, the top 5 skills, and uses per day for the last 7 days. All counts are stored locally in VS Code global state and never leave the machine.

## Commands

Every command is in Ctrl+Shift+P under "S-4KX: …": Browse Skills, Insert Skill at Cursor, Apply Skill to Selected Code, Send Skill to Copilot Chat, Send Skill to Any AI, Show Skill Details, Open Skill Chat, Open Discover, Add Skill Source (Any GitHub Repo), Manage Skill Sources, Refresh Skill Sources, Install a Curated Skill Pack, Import Skill from GitHub URL, Import Skills from Local Folder, Export My Skills as a Pack, Import a Skills Pack, Sort Skills by Most Used, Update Skills from GitHub, Add a Custom Skill, Delete a Custom Skill, Star / Unstar Skill, Run a Skill Chain, Create Project from Template, Create Project Skills Config, Search Skills, Clear Skill Search, Refresh Skills View, Show Skills for This File, Show Usage Dashboard.

## Settings

- `s4kx.autoActivate` (default `true`) — suggest skills when you change editor, save, pause after typing, or when the active file has errors.
- `s4kx.autoSuggest` (default `true`) — show the status-bar suggestion for the active file.
- `s4kx.language` (default `bn`) — `bn` (Bangla) or `en` (English) for the Skill Chat panel and skill-detail buttons.
- `s4kx.skillSources` (default `[]`) — GitHub repos to load skills from. Each entry: `{ owner, repo, branch, subfolder, enabled }`.
- `s4kx.updateOnStartup` (default `false`) — check GitHub for newer skills and refresh enabled sources when VS Code starts (failures are silent; bundled skills are kept).

## Regenerating the bundled skills

The 30 skills are bundled in `src/skills-data.json`. To rebuild it from the ai-agent-skills repo:

```bash
npm run build-skills-data
```

## Tests

```bash
npm test
```

Unit tests (`node:test`, no framework) cover skill loading, search, file-type mapping, chains, templates, custom skills, the GitHub update logic, source parsing/dedupe/diff, chat matching (Bangla and English), auto-suggest and diagnostics scoring, packs, usage stats and the dashboard, pack export/import, project config parsing, Discover search parsing, and the Skill Chat / detail / dashboard HTML — all pure functions, no VS Code needed.

## Honest limits

- **The UI has not been tested in a real VS Code yet.** What was verified here: `tsc` compiles cleanly and the unit tests pass. Press F5 and check the sidebar, Skill Chat, Discover, detail view and dashboard yourself before trusting them.
- **The extension does not run AI itself.** It delivers skill instructions to the editor or to Copilot Chat; the AI work is done by Copilot Chat (or whatever chat tool you paste into).
- **Auto-activate is based on observable editor events** (editor changes, saves, diagnostics, S-4KX's own chat use). It cannot detect what happens inside Copilot, Claude or Cursor.
- **Send to Chat needs GitHub Copilot Chat installed.** The pre-filled query uses VS Code's `workbench.action.chat.open` command — if the running VS Code does not accept the query argument, the prompt is copied to the clipboard instead and chat is opened empty.
- **"Send to any AI" copies to the clipboard.** VS Code cannot push text into Claude, Cursor or ChatGPT chats.
- **Voice input depends on the platform.** If the webview has no speech recognition, the Skill Chat panel says so and typing is the way in.
- **GitHub fetching is unauthenticated and rate-limited** (60 requests/hour). A 403 is reported as a rate limit; offline, the last fetched skills are kept.
- **Discover search is name/description search only.** The public GitHub search API cannot search file contents without a login.
- **Update from GitHub needs internet** and the upstream repo's `skills.json` format to stay the same. If it changes, the update fails loudly and your existing skills are kept.
- **Insert Skill inserts the full skill text** (5–13 KB of Markdown per skill). That is the point — but do not be surprised by the size of the paste.
- **Custom skills, sources, usage stats and the update override live in VS Code's global storage** for this extension; they do not sync across machines. Project skills come from the workspace's `.vscode/s4kx.json` and do travel with the project.

## License

MIT — Copyright (c) 2026 tunnabri-ops
