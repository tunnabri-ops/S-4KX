# Changelog

## 1.0.0 — 2026-12-04

First release of S-4KX — Universal GitHub Skill Hub for VS Code.

- 30 AI agent skills bundled, working offline, each with a one-line Bangla description.
- Skill sources: load skills from any GitHub repo (`owner/repo`, branch, subfolder), enable/disable/refresh/remove, priority dedupe with source badges and conflict notes.
- Custom skills: add by writing, import from a GitHub raw SKILL.md URL, or import from a local folder; edit by re-saving, delete from the tree.
- Curated skill packs: AI Agent Skills, Anthropic Skills, Superpowers — one-click install with skill count shown first.
- Skill Chat sidebar panel: normal Bangla/English messages, transparent keyword + file-context matching with shown scores and reasons, Insert / Send to AI Chat / Apply to Selection / Copy for any AI buttons, voice input where the platform provides it.
- Auto-activate: status-bar and throttled one-time suggestions on editor change, save, typing pause and file errors; `s4kx.autoActivate` setting.
- Error-triggered suggestions from diagnostics (`bug-hunter` → `code-reviewer` → `quality-gate`).
- Sidebar tree with search, favorites, recent, most-used stats and usage sorting.
- Insert at cursor, apply to selection, send to Copilot Chat, `@s4kx-skills` chat participant, send-to-any-AI clipboard fallback.
- 5 skill chains and 3 project templates (MERN Starter, Python CLI, Static Site).
- Skill detail view with full rendered SKILL.md, source, fetched date / bundled version and conflict note.
- Export/import your whole setup (custom skills + sources) as one JSON pack file.
- Update diff summaries (new / updated / removed) for bundled updates and source refreshes.
- Bangla/English UI toggle (`s4kx.language`).
- Per-project skills via `.vscode/s4kx.json` (project sources + optional `enabledSkills` allow-list).
- Discover view: curated skill repos + GitHub repository search (cached 1 hour), one-click Add as Source.
- Usage dashboard: total uses, top 5 skills, last 7 days — local only.
