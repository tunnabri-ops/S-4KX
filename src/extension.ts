// S-4KX — Universal GitHub Skill Hub for VS Code.
// Entry point: sidebar tree + Skill Chat webview + Discover view, all
// commands, status-bar auto-suggest (file type + diagnostics errors), the
// @s4kx-skills chat participant, skill sources from any GitHub repo,
// curated packs, per-project skills, usage stats + dashboard, pack
// export/import and the skill detail view.
//
// Honest auto-activation note: the extension cannot see inside Copilot,
// Claude or Cursor — it reacts to observable VS Code events (active editor
// changes, saves, diagnostics, and its own send-to-chat / chat-participant
// use) and suggests skills from those. That is what "auto-activate" means
// here, and the README says so.
import * as vscode from 'vscode';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  addToRecent,
  buildChainPrompt,
  buildInsertText,
  buildSelectionPrompt,
  getBundledSkills,
  getBundledVersion,
  getChains,
  getSkillByName,
  suggestSkillsForFile,
  toggleFavorite
} from './skills';
import type { Skill } from './skills';
import { deleteCustomSkill, loadCustomSkills, saveCustomSkill } from './customSkills';
import type { CustomSkillInput } from './customSkills';
import { getTemplate, TEMPLATES, writeTemplateFiles } from './templates';
import { fetchText, updateSkillsData } from './update';
import { SkillsTreeProvider } from './skillsTree';
import {
  dedupeSkills,
  diffSkillSets,
  fetchSourceSkills,
  importSkillsFromFolder,
  parseRawSkillUrl,
  parseSkillMarkdown,
  parseSkillSourceInput,
  skillSourceLabel
} from './sources';
import type { SkillSource } from './sources';
import { CURATED_PACKS } from './packs';
import { buildUsageDashboardData, recordUse } from './usageStats';
import type { UsageStats } from './usageStats';
import { buildPackExport, parsePackImport, serializePackExport } from './packExport';
import { buildSkillChatHtml, handleSkillChatMessage } from './chatView';
import type { ChatLanguage } from './chatView';
import { buildSkillDetailHtml } from './skillDetail';
import { matchSkillsForMessage, rankSkillsForDiagnostics, rankSkillsForEditor } from './chatMatch';
import { filterProjectSkills, loadProjectConfig, projectConfigTemplate } from './projectConfig';
import {
  buildDiscoverHtml,
  buildDiscoverSearchUrl,
  curatedDiscoverRepos,
  parseDiscoverSearchResponse,
  DISCOVER_CACHE_TTL_MS
} from './discover';
import type { DiscoveredRepo } from './discover';
import { buildUsageDashboardHtml } from './dashboard';

const FAVORITES_KEY = 's4kx.favorites';
const RECENT_KEY = 's4kx.recent';
const SOURCES_KEY = 's4kx.skillSources';
const SOURCE_SKILLS_KEY = 's4kx.sourceSkillsCache';
const SOURCE_META_KEY = 's4kx.sourceMeta';
const USAGE_KEY = 's4kx.usageStats';
const SORT_KEY = 's4kx.sortByUsage';
const DISCOVER_CACHE_KEY = 's4kx.discoverCache';
const OVERRIDE_FILE = 'skills-override.json';
const CUSTOM_SKILLS_DIR = 'my-skills';

interface QuickPickSkill extends vscode.QuickPickItem {
  skill: Skill;
}

interface SourceMeta {
  fetchedAt: string;
  skillCount: number;
}

function getConfig(): vscode.WorkspaceConfiguration {
  return vscode.workspace.getConfiguration('s4kx');
}

function getLanguage(): ChatLanguage {
  return getConfig().get<string>('language', 'bn') === 'en' ? 'en' : 'bn';
}

function diffSummary(diff: { added: string[]; updated: string[]; removed: string[] }): string {
  const parts: string[] = [];
  if (diff.added.length > 0) {
    parts.push(`${diff.added.length} new`);
  }
  if (diff.updated.length > 0) {
    parts.push(`${diff.updated.length} updated`);
  }
  if (diff.removed.length > 0) {
    parts.push(`${diff.removed.length} removed`);
  }
  return parts.length > 0 ? parts.join(', ') : 'no changes';
}

export function activate(context: vscode.ExtensionContext): void {
  let skills: Skill[] = getBundledSkills();

  // A previous "Update from GitHub" may have saved a merged override.
  const overridePath = join(context.globalStorageUri.fsPath, OVERRIDE_FILE);
  try {
    if (existsSync(overridePath)) {
      const parsed = JSON.parse(readFileSync(overridePath, 'utf8')) as { skills?: Skill[] };
      if (Array.isArray(parsed.skills) && parsed.skills.length > 0) {
        skills = parsed.skills;
      }
    }
  } catch {
    // Corrupt override: fall back to the bundled skills.
    skills = getBundledSkills();
  }

  const customDir = join(context.globalStorageUri.fsPath, CUSTOM_SKILLS_DIR);

  // --- Skill sources ------------------------------------------------------
  // Sources live in globalState (source of truth) and are mirrored to the
  // `s4kx.skillSources` setting so users can edit them in settings.json.
  let sources: SkillSource[] = context.globalState.get<SkillSource[]>(SOURCES_KEY, []);
  const configuredSources = getConfig().get<unknown>('skillSources', []);
  if (Array.isArray(configuredSources) && configuredSources.length > 0) {
    const byId = new Map(sources.map((s) => [s.id, s]));
    for (const raw of configuredSources) {
      try {
        const e = raw as { owner?: unknown; repo?: unknown; branch?: unknown; subfolder?: unknown; enabled?: unknown };
        if (typeof e.owner !== 'string' || typeof e.repo !== 'string') {
          continue;
        }
        const parsed = parseSkillSourceInput(
          `${e.owner}/${e.repo}`,
          typeof e.branch === 'string' ? e.branch : 'main',
          typeof e.subfolder === 'string' ? e.subfolder : ''
        );
        parsed.enabled = e.enabled !== false;
        byId.set(parsed.id, parsed);
      } catch {
        // One bad settings entry must never break startup.
        continue;
      }
    }
    sources = [...byId.values()];
  }
  // Cached skills from sources (offline fallback until a refresh succeeds).
  let sourceSkills: Skill[] = context.globalState.get<Skill[]>(SOURCE_SKILLS_KEY, []);
  let sourceMeta: Record<string, SourceMeta> = context.globalState.get<Record<string, SourceMeta>>(SOURCE_META_KEY, {});

  const persistSources = async (): Promise<void> => {
    await context.globalState.update(SOURCES_KEY, sources);
    await context.globalState.update(SOURCE_SKILLS_KEY, sourceSkills);
    await context.globalState.update(SOURCE_META_KEY, sourceMeta);
    try {
      await getConfig().update('skillSources', sources, vscode.ConfigurationTarget.Global);
    } catch {
      // Settings write can fail on restricted setups; globalState is the truth.
    }
  };

  const enabledSourceSkills = (): Skill[] =>
    sourceSkills.filter((s) => {
      const source = sources.find((src) => skillSourceLabel(src) === s.sourceLabel);
      return source ? source.enabled : true;
    });

  // --- Per-project skills (.vscode/s4kx.json) ------------------------------
  // Project sources extend the global ones and win conflicts (dedupe
  // order: project first). Fetched in the background on activation; a
  // missing file means no project skills, a corrupt file warns once.
  let projectSources: SkillSource[] = [];
  let projectSkills: Skill[] = [];
  let projectEnabledSkills: string[] | undefined;
  const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
  if (workspaceFolder) {
    try {
      const projectConfig = loadProjectConfig(workspaceFolder.uri.fsPath);
      if (projectConfig) {
        projectSources = projectConfig.skillSources.filter((s) => s.enabled);
        projectEnabledSkills = projectConfig.enabledSkills;
      }
    } catch (err) {
      void vscode.window.showWarningMessage(
        `S-4KX: could not read .vscode/s4kx.json (${err instanceof Error ? err.message : 'invalid file'}). Project skills are off until it is fixed.`
      );
    }
  }

  const loadAll = (): Skill[] =>
    dedupeSkills([...projectSkills, ...loadCustomSkills(customDir), ...enabledSourceSkills(), ...skills]);

  const refreshProjectSkills = async (): Promise<void> => {
    if (projectSources.length === 0) {
      return;
    }
    const fetched: Skill[] = [];
    for (const source of projectSources) {
      try {
        const result = await fetchSourceSkills(source, fetchText);
        fetched.push(...result.skills);
      } catch {
        // Offline or bad project source: keep whatever was loaded before.
        continue;
      }
    }
    projectSkills = filterProjectSkills(fetched, projectEnabledSkills);
    refreshTree();
  };

  /** Fetch a source, confirm its skill count, then save it as a source. Used by Discover's one-click add. */
  const addSourceWithConfirm = async (source: SkillSource): Promise<boolean> => {
    if (sources.some((s) => s.id === source.id)) {
      void vscode.window.showInformationMessage(`Source ${skillSourceLabel(source)} is already added.`);
      return false;
    }
    const result = await fetchSourceSkills(source, fetchText);
    if (result.fetched === 0) {
      return false;
    }
    const yes = await vscode.window.showInformationMessage(
      `Found ${result.fetched} skill(s) in ${skillSourceLabel(source)}. Add this source?`,
      { modal: true },
      'Add source'
    );
    if (yes !== 'Add source') {
      return false;
    }
    sources = [...sources, source];
    sourceSkills = [...sourceSkills.filter((s) => s.sourceLabel !== skillSourceLabel(source)), ...result.skills];
    sourceMeta[source.id] = { fetchedAt: new Date().toISOString(), skillCount: result.fetched };
    await persistSources();
    refreshTree();
    void vscode.window.showInformationMessage(`S-4KX added source ${skillSourceLabel(source)} (${result.fetched} skills).`);
    return true;
  };

  let favorites: string[] = context.globalState.get<string[]>(FAVORITES_KEY, []);
  let recent: string[] = context.globalState.get<string[]>(RECENT_KEY, []);
  let usageStats: UsageStats = context.globalState.get<UsageStats>(USAGE_KEY, {});
  let sortByUsage: boolean = context.globalState.get<boolean>(SORT_KEY, false);

  const provider = new SkillsTreeProvider(loadAll(), favorites, recent, usageStats, sortByUsage);
  const treeView = vscode.window.createTreeView('s4kxSkillsView', { treeDataProvider: provider });
  context.subscriptions.push(treeView);

  const refreshTree = (): void => provider.refresh(loadAll(), favorites, recent, usageStats, sortByUsage);

  const rememberUse = (name: string): void => {
    recent = addToRecent(recent, name);
    usageStats = recordUse(usageStats, name);
    void context.globalState.update(RECENT_KEY, recent);
    void context.globalState.update(USAGE_KEY, usageStats);
    refreshTree();
  };

  const pickSkill = async (placeHolder: string, list?: Skill[]): Promise<Skill | undefined> => {
    const items: QuickPickSkill[] = (list || loadAll()).map((skill) => ({
      label: skill.custom ? `${skill.name} (custom)` : skill.name,
      description: `[${skill.sourceLabel || skill.source || 'bundled'}] ${skill.category}`,
      detail: `${skill.banglaDescription} — ${skill.description}`,
      skill
    }));
    const picked = await vscode.window.showQuickPick(items, {
      placeHolder,
      matchOnDescription: true,
      matchOnDetail: true
    });
    return picked?.skill;
  };

  const resolveSkillArg = async (arg: unknown, placeHolder: string): Promise<Skill | undefined> => {
    if (typeof arg === 'string') {
      return getSkillByName(loadAll(), arg);
    }
    return pickSkill(placeHolder);
  };

  const insertAtCursor = async (skill: Skill): Promise<void> => {
    const editor = vscode.window.activeTextEditor;
    if (!editor) {
      await vscode.env.clipboard.writeText(buildInsertText(skill));
      void vscode.window.showInformationMessage(
        `No editor open — the "${skill.name}" skill was copied to the clipboard instead.`
      );
      return;
    }
    await editor.edit((edit) => {
      edit.insert(editor.selection.active, buildInsertText(skill));
    });
    rememberUse(skill.name);
  };

  const sendToChat = async (skill: Skill): Promise<void> => {
    const prompt = `@s4kx-skills ${skill.name}\n\n${skill.description}\n\n${skill.instructions}`;
    try {
      await vscode.commands.executeCommand('workbench.action.chat.open', { query: prompt });
      rememberUse(skill.name);
    } catch {
      await vscode.env.clipboard.writeText(prompt);
      await vscode.commands.executeCommand('workbench.action.chat.open');
      void vscode.window.showInformationMessage(
        'This VS Code did not accept a pre-filled chat query — the skill prompt was copied to the clipboard instead. Paste it into Copilot Chat.'
      );
      rememberUse(skill.name);
    }
  };

  const applyToSelection = async (skill: Skill): Promise<void> => {
    const editor = vscode.window.activeTextEditor;
    const selection = editor?.document.getText(editor.selection) || '';
    if (!selection) {
      void vscode.window.showWarningMessage('Select some code first, then apply a skill to it.');
      return;
    }
    const prompt = buildSelectionPrompt(skill, selection, editor!.document.languageId);
    await editor!.edit((edit) => {
      edit.insert(editor!.selection.active, prompt + '\n');
    });
    rememberUse(skill.name);
  };

  /**
   * Copy a skill prompt for ANY AI (Claude, Cursor, ChatGPT, …). VS Code
   * cannot force-send text into another tool's chat, so this copies the
   * prompt — skill + selected code when there is a selection — and says
   * so plainly instead of pretending the send happened.
   */
  const copyPromptForAnyAI = async (skill: Skill): Promise<void> => {
    const editor = vscode.window.activeTextEditor;
    const selection = editor?.document.getText(editor.selection) || '';
    const prompt = selection
      ? buildSelectionPrompt(skill, selection, editor!.document.languageId)
      : `@s4kx-skills ${skill.name}\n\n${skill.description}\n\n${skill.instructions}`;
    await vscode.env.clipboard.writeText(prompt);
    rememberUse(skill.name);
    void vscode.window.showInformationMessage(
      `Copied the "${skill.name}" prompt — paste it into Claude, Cursor, ChatGPT or any AI. VS Code cannot send directly into other tools' chats.`
    );
  };

  const skillDetailMeta = (skill: Skill): { fetchedNote?: string; version?: string } => {
    if (skill.source === 'bundled') {
      const version = getBundledVersion();
      return version ? { version } : {};
    }
    if (skill.source === 'github') {
      const source = sources.find((s) => skillSourceLabel(s) === skill.sourceLabel);
      const meta = source ? sourceMeta[source.id] : undefined;
      return meta
        ? { fetchedNote: `${meta.fetchedAt.slice(0, 10)} from ${skill.sourceLabel} (${meta.skillCount} skills in source)` }
        : { fetchedNote: `from ${skill.sourceLabel}` };
    }
    return { fetchedNote: 'your own skill, stored locally' };
  };

  const showSkillDetail = (skill: Skill): void => {
    const panel = vscode.window.createWebviewPanel(
      's4kxSkillDetail',
      `S-4KX: ${skill.name}`,
      vscode.ViewColumn.Beside,
      { enableScripts: true }
    );
    panel.webview.html = buildSkillDetailHtml(skill, skillDetailMeta(skill), getLanguage());
    panel.webview.onDidReceiveMessage(async (message: { type?: string; skill?: string }) => {
      const target = message.skill ? getSkillByName(loadAll(), message.skill) : undefined;
      if (!target) {
        return;
      }
      if (message.type === 'insert') {
        await insertAtCursor(target);
      } else if (message.type === 'sendToChat') {
        await sendToChat(target);
      } else if (message.type === 'apply') {
        await applyToSelection(target);
      } else if (message.type === 'copyForAnyAI') {
        await copyPromptForAnyAI(target);
      } else if (message.type === 'favorite') {
        favorites = toggleFavorite(favorites, target.name);
        await context.globalState.update(FAVORITES_KEY, favorites);
        refreshTree();
        void vscode.window.showInformationMessage(
          favorites.includes(target.name) ? `"${target.name}" starred.` : `"${target.name}" unstarred.`
        );
      }
    });
  };

  // --- Skill Chat webview (sidebar) ---------------------------------------
  let chatWebview: vscode.Webview | undefined;
  const chatProvider: vscode.WebviewViewProvider = {
    resolveWebviewView(view) {
      chatWebview = view.webview;
      view.webview.options = { enableScripts: true };
      view.webview.html = buildSkillChatHtml(getLanguage());
      view.webview.onDidReceiveMessage(async (message: { type?: string; text?: string; skill?: string }) => {
        if (message.type === 'chat' && typeof message.text === 'string') {
          const editor = vscode.window.activeTextEditor;
          const reply = handleSkillChatMessage(message.text, loadAll(), {
            languageId: editor?.document.languageId,
            fileName: editor?.document.fileName,
            recent
          });
          void view.webview.postMessage({
            type: 'chatReply',
            reply: reply.reply,
            matches: reply.matches.map((m) => ({
              skill: {
                name: m.skill.name,
                description: m.skill.description,
                banglaDescription: m.skill.banglaDescription,
                source: m.skill.source,
                sourceLabel: m.skill.sourceLabel
              },
              score: m.score,
              reasons: m.reasons
            }))
          });
          return;
        }
        const target = message.skill ? getSkillByName(loadAll(), message.skill) : undefined;
        if (!target) {
          return;
        }
        if (message.type === 'insert') {
          await insertAtCursor(target);
        } else if (message.type === 'sendToChat') {
          await sendToChat(target);
        } else if (message.type === 'apply') {
          await applyToSelection(target);
        } else if (message.type === 'copyForAnyAI') {
          await copyPromptForAnyAI(target);
        }
      });
      view.onDidDispose(() => {
        chatWebview = undefined;
      });
    }
  };
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider('s4kxSkillChatView', chatProvider)
  );

  // --- Discover view (sidebar): trending skill repos ----------------------
  const discoverProvider: vscode.WebviewViewProvider = {
    resolveWebviewView(view) {
      view.webview.options = { enableScripts: true };
      view.webview.html = buildDiscoverHtml(curatedDiscoverRepos());
      view.webview.onDidReceiveMessage(async (message: { type?: string; query?: string; owner?: string; repo?: string }) => {
        if (message.type === 'search') {
          const query = (message.query || '').trim() || 'agent skills';
          const cached = context.globalState.get<{ at: number; query: string; repos: DiscoveredRepo[] } | undefined>(DISCOVER_CACHE_KEY);
          if (cached && cached.query === query && Date.now() - cached.at < DISCOVER_CACHE_TTL_MS) {
            void view.webview.postMessage({ type: 'searchResults', query, repos: cached.repos, cached: true });
            return;
          }
          try {
            const json = await fetchText(buildDiscoverSearchUrl(query));
            const repos = parseDiscoverSearchResponse(json);
            await context.globalState.update(DISCOVER_CACHE_KEY, { at: Date.now(), query, repos });
            void view.webview.postMessage({ type: 'searchResults', query, repos, cached: false });
          } catch (err) {
            const text = err instanceof Error ? err.message : 'unknown error';
            void view.webview.postMessage({
              type: 'searchResults',
              query,
              repos: [],
              error: /HTTP 403/.test(text)
                ? 'GitHub search rate limit reached (60/hour unauthenticated). Try again later — the curated list below still works.'
                : `GitHub search failed: ${text}`
            });
          }
          return;
        }
        if (message.type === 'addSource' && message.owner && message.repo) {
          // Skill folders are usually under "skills/"; fall back to the repo root when that finds nothing.
          const candidates = [
            parseSkillSourceInput(`${message.owner}/${message.repo}`, 'main', 'skills'),
            parseSkillSourceInput(`${message.owner}/${message.repo}`, 'main', '')
          ];
          let added = false;
          for (const candidate of candidates) {
            try {
              added = await addSourceWithConfirm(candidate);
            } catch {
              added = false;
            }
            if (added) {
              break;
            }
          }
          if (!added) {
            void vscode.window.showWarningMessage(
              `No skills found in ${message.owner}/${message.repo} (tried the "skills" folder and the repo root). Use "S-4KX: Add Skill Source" to point at the exact folder.`
            );
          }
        }
      });
    }
  };
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider('s4kxDiscoverView', discoverProvider)
  );

  // --- Commands -----------------------------------------------------------

  context.subscriptions.push(
    vscode.commands.registerCommand('s4kx.browseSkills', async () => {
      const skill = await pickSkill('Pick a skill to insert at the cursor');
      if (skill) {
        await insertAtCursor(skill);
      }
    }),

    vscode.commands.registerCommand('s4kx.insertSkill', async (arg?: unknown) => {
      const skill = await resolveSkillArg(arg, 'Pick a skill to insert at the cursor');
      if (skill) {
        await insertAtCursor(skill);
      }
    }),

    vscode.commands.registerCommand('s4kx.applyToSelection', async (arg?: unknown) => {
      const skill = await resolveSkillArg(arg, 'Pick a skill to apply to the selected code');
      if (skill) {
        await applyToSelection(skill);
      }
    }),

    vscode.commands.registerCommand('s4kx.sendToChat', async (arg?: unknown) => {
      const skill = await resolveSkillArg(arg, 'Pick a skill to send to Copilot Chat');
      if (skill) {
        await sendToChat(skill);
      }
    }),

    vscode.commands.registerCommand('s4kx.showSkillDetail', async (arg?: unknown) => {
      const skill = await resolveSkillArg(arg, 'Pick a skill to view in detail');
      if (skill) {
        showSkillDetail(skill);
      }
    }),

    vscode.commands.registerCommand('s4kx.openSkillChat', async () => {
      await vscode.commands.executeCommand('s4kxSkillChatView.focus');
    }),

    vscode.commands.registerCommand('s4kx.openDiscover', async () => {
      await vscode.commands.executeCommand('s4kxDiscoverView.focus');
    }),

    vscode.commands.registerCommand('s4kx.sendToAnyAI', async (arg?: unknown) => {
      const skill = await resolveSkillArg(arg, 'Pick a skill to send to an AI');
      if (!skill) {
        return;
      }
      const choice = await vscode.window.showQuickPick(
        [
          { label: 'Send to Copilot Chat', detail: 'Opens Copilot Chat with the skill pre-filled', action: 'copilot' },
          { label: 'Copy prompt for any AI', detail: 'Copies skill + selected code to the clipboard — paste into Claude, Cursor, ChatGPT or any AI', action: 'copy' }
        ],
        { placeHolder: 'Where should this skill go?' }
      );
      if (!choice) {
        return;
      }
      if (choice.action === 'copilot') {
        await sendToChat(skill);
      } else {
        await copyPromptForAnyAI(skill);
      }
    }),

    vscode.commands.registerCommand('s4kx.showUsageDashboard', async () => {
      const panel = vscode.window.createWebviewPanel(
        's4kxUsageDashboard',
        'S-4KX Usage',
        vscode.ViewColumn.Beside,
        { enableScripts: false }
      );
      panel.webview.html = buildUsageDashboardHtml(buildUsageDashboardData(usageStats));
    }),

    vscode.commands.registerCommand('s4kx.createProjectConfig', async () => {
      const folder = vscode.workspace.workspaceFolders?.[0];
      if (!folder) {
        void vscode.window.showInformationMessage('Open a project folder first — per-project skills live in that folder’s .vscode/s4kx.json.');
        return;
      }
      const configPath = join(folder.uri.fsPath, '.vscode', 's4kx.json');
      if (existsSync(configPath)) {
        const doc = await vscode.workspace.openTextDocument(configPath);
        await vscode.window.showTextDocument(doc);
        return;
      }
      mkdirSync(join(folder.uri.fsPath, '.vscode'), { recursive: true });
      writeFileSync(configPath, projectConfigTemplate(), 'utf8');
      const doc = await vscode.workspace.openTextDocument(configPath);
      await vscode.window.showTextDocument(doc);
      void vscode.window.showInformationMessage('Created .vscode/s4kx.json — edit the owner/repo, then reload the window to load the project skills.');
    }),

    vscode.commands.registerCommand('s4kx.toggleUsageSort', async () => {
      sortByUsage = !sortByUsage;
      await context.globalState.update(SORT_KEY, sortByUsage);
      refreshTree();
      void vscode.window.showInformationMessage(
        sortByUsage ? 'S-4KX skills are now sorted by most used.' : 'S-4KX skills are back to alphabetical order.'
      );
    }),

    vscode.commands.registerCommand('s4kx.updateFromGitHub', async () => {
      await vscode.window.withProgress(
        { location: vscode.ProgressLocation.Notification, title: 'S-4KX: updating skills from GitHub…' },
        async () => {
          try {
            const before = skills;
            const result = await updateSkillsData(getBundledSkills());
            const diff = diffSkillSets(before, result.skills);
            skills = result.skills;
            mkdirSync(context.globalStorageUri.fsPath, { recursive: true });
            writeFileSync(overridePath, JSON.stringify({ skills: result.skills }, null, 2), 'utf8');
            refreshTree();
            void vscode.window.showInformationMessage(
              `S-4KX updated: ${result.fetched} skills fetched from GitHub (${result.updated} updated, ${result.added} new)` +
                (result.skipped > 0
                  ? ` — ${result.skipped} upstream skill(s) skipped (not part of this bundle).`
                  : '.') +
                ` Changes: ${diffSummary(diff)}.`
            );
          } catch (err) {
            void vscode.window.showErrorMessage(
              `S-4KX could not update from GitHub (${err instanceof Error ? err.message : 'unknown error'}). Your existing skills were kept.`
            );
          }
        }
      );
    }),

    vscode.commands.registerCommand('s4kx.addSkillSource', async () => {
      const input = await vscode.window.showInputBox({
        prompt: 'GitHub repo to load skills from (owner/repo or full github.com URL)',
        placeHolder: 'owner/repo — e.g. tunnabri-ops/ai-agent-skills'
      });
      if (!input) {
        return;
      }
      const branch = await vscode.window.showInputBox({
        prompt: 'Branch (leave empty for main)',
        placeHolder: 'main'
      });
      const subfolder = await vscode.window.showInputBox({
        prompt: 'Subfolder holding the skills (leave empty for the repo root)',
        placeHolder: 'skills'
      });
      let source: SkillSource;
      try {
        source = parseSkillSourceInput(input, branch || 'main', subfolder || '');
      } catch (err) {
        void vscode.window.showErrorMessage(err instanceof Error ? err.message : 'That source is not valid.');
        return;
      }
      if (sources.some((s) => s.id === source.id)) {
        void vscode.window.showInformationMessage(`Source ${skillSourceLabel(source)} is already added — use "S-4KX: Refresh Skill Sources" to update it.`);
        return;
      }
      await vscode.window.withProgress(
        { location: vscode.ProgressLocation.Notification, title: `S-4KX: loading skills from ${skillSourceLabel(source)}…` },
        async () => {
          try {
            const result = await fetchSourceSkills(source, fetchText);
            const yes = await vscode.window.showInformationMessage(
              `Found ${result.fetched} skill(s) in ${skillSourceLabel(source)}${result.skipped > 0 ? ` (${result.skipped} folder(s) skipped — no SKILL.md)` : ''}. Add this source?`,
              { modal: true },
              'Add source'
            );
            if (yes !== 'Add source') {
              return;
            }
            sources = [...sources, source];
            sourceSkills = [...sourceSkills.filter((s) => s.sourceLabel !== skillSourceLabel(source)), ...result.skills];
            sourceMeta[source.id] = { fetchedAt: new Date().toISOString(), skillCount: result.fetched };
            await persistSources();
            refreshTree();
            void vscode.window.showInformationMessage(`S-4KX added source ${skillSourceLabel(source)} (${result.fetched} skills).`);
          } catch (err) {
            void vscode.window.showErrorMessage(err instanceof Error ? err.message : 'Could not load that source.');
          }
        }
      );
    }),

    vscode.commands.registerCommand('s4kx.manageSkillSources', async () => {
      if (sources.length === 0) {
        void vscode.window.showInformationMessage('No skill sources yet — use "S-4KX: Add Skill Source" or install a curated pack.');
        return;
      }
      const picked = await vscode.window.showQuickPick(
        sources.map((s) => ({
          label: `${s.enabled ? '●' : '○'} ${skillSourceLabel(s)}`,
          description: `branch ${s.branch}${s.subfolder ? ` · folder ${s.subfolder}` : ''}`,
          detail: sourceMeta[s.id] ? `${sourceMeta[s.id].skillCount} skills, fetched ${sourceMeta[s.id].fetchedAt.slice(0, 10)}` : 'not fetched yet',
          source: s
        })),
        { placeHolder: 'Pick a skill source to manage' }
      );
      if (!picked) {
        return;
      }
      const action = await vscode.window.showQuickPick(
        [
          picked.source.enabled ? 'Disable' : 'Enable',
          'Refresh now',
          'Remove'
        ],
        { placeHolder: `${skillSourceLabel(picked.source)} — what do you want to do?` }
      );
      if (!action) {
        return;
      }
      if (action === 'Remove') {
        const yes = await vscode.window.showWarningMessage(
          `Remove source ${skillSourceLabel(picked.source)}? Its skills will disappear from the tree (bundled and custom skills stay).`,
          { modal: true },
          'Remove'
        );
        if (yes !== 'Remove') {
          return;
        }
        sources = sources.filter((s) => s.id !== picked.source.id);
        sourceSkills = sourceSkills.filter((s) => s.sourceLabel !== skillSourceLabel(picked.source));
        delete sourceMeta[picked.source.id];
        await persistSources();
        refreshTree();
        void vscode.window.showInformationMessage(`Source ${skillSourceLabel(picked.source)} removed.`);
      } else if (action === 'Enable' || action === 'Disable') {
        picked.source.enabled = action === 'Enable';
        await persistSources();
        refreshTree();
        void vscode.window.showInformationMessage(`Source ${skillSourceLabel(picked.source)} ${action === 'Enable' ? 'enabled' : 'disabled'}.`);
      } else {
        await vscode.commands.executeCommand('s4kx.refreshSkillSources');
      }
    }),

    vscode.commands.registerCommand('s4kx.refreshSkillSources', async () => {
      const enabled = sources.filter((s) => s.enabled);
      if (enabled.length === 0) {
        void vscode.window.showInformationMessage('No enabled skill sources to refresh.');
        return;
      }
      await vscode.window.withProgress(
        { location: vscode.ProgressLocation.Notification, title: 'S-4KX: refreshing skill sources…' },
        async () => {
          const lines: string[] = [];
          for (const source of enabled) {
            const label = skillSourceLabel(source);
            const before = sourceSkills.filter((s) => s.sourceLabel === label);
            try {
              const result = await fetchSourceSkills(source, fetchText);
              const diff = diffSkillSets(before, result.skills);
              sourceSkills = [...sourceSkills.filter((s) => s.sourceLabel !== label), ...result.skills];
              sourceMeta[source.id] = { fetchedAt: new Date().toISOString(), skillCount: result.fetched };
              lines.push(`${label}: ${diffSummary(diff)} (${result.fetched} skills)`);
            } catch (err) {
              lines.push(`${label}: failed — ${err instanceof Error ? err.message : 'unknown error'} (old skills kept)`);
            }
          }
          await persistSources();
          refreshTree();
          void vscode.window.showInformationMessage(`S-4KX sources refreshed:\n${lines.join('\n')}`);
        }
      );
    }),

    vscode.commands.registerCommand('s4kx.installSkillPack', async () => {
      const picked = await vscode.window.showQuickPick(
        CURATED_PACKS.map((p) => ({
          label: p.name,
          description: `${p.source.owner}/${p.source.repo}`,
          detail: `${p.banglaDescription} — ${p.description}`,
          pack: p
        })),
        { placeHolder: 'Pick a curated skill pack to install', matchOnDetail: true }
      );
      if (!picked) {
        return;
      }
      const pack = picked.pack;
      if (sources.some((s) => s.id === pack.source.id)) {
        void vscode.window.showInformationMessage(`Pack "${pack.name}" is already installed — use "S-4KX: Refresh Skill Sources" to update it.`);
        return;
      }
      await vscode.window.withProgress(
        { location: vscode.ProgressLocation.Notification, title: `S-4KX: checking pack "${pack.name}"…` },
        async () => {
          try {
            const result = await fetchSourceSkills(pack.source, fetchText);
            const names = result.skills.slice(0, 8).map((s) => s.name).join(', ');
            const yes = await vscode.window.showInformationMessage(
              `Pack "${pack.name}" has ${result.fetched} skill(s): ${names}${result.fetched > 8 ? ', …' : ''}. Install it as a skill source?`,
              { modal: true },
              'Install pack'
            );
            if (yes !== 'Install pack') {
              return;
            }
            sources = [...sources, pack.source];
            sourceSkills = [...sourceSkills.filter((s) => s.sourceLabel !== skillSourceLabel(pack.source)), ...result.skills];
            sourceMeta[pack.source.id] = { fetchedAt: new Date().toISOString(), skillCount: result.fetched };
            await persistSources();
            refreshTree();
            void vscode.window.showInformationMessage(`S-4KX installed pack "${pack.name}" (${result.fetched} skills).`);
          } catch (err) {
            void vscode.window.showErrorMessage(
              `Could not install pack "${pack.name}" (${err instanceof Error ? err.message : 'unknown error'}). Your existing skills were kept.`
            );
          }
        }
      );
    }),

    vscode.commands.registerCommand('s4kx.importSkillFromUrl', async () => {
      const url = await vscode.window.showInputBox({
        prompt: 'Raw GitHub URL of a SKILL.md file',
        placeHolder: 'https://raw.githubusercontent.com/owner/repo/main/skills/my-skill/SKILL.md'
      });
      if (!url) {
        return;
      }
      const parsedUrl = parseRawSkillUrl(url);
      if (!parsedUrl) {
        void vscode.window.showErrorMessage('That is not a raw.githubusercontent.com SKILL.md URL.');
        return;
      }
      try {
        const md = await fetchText(url.trim());
        const parsed = parseSkillMarkdown(md, parsedUrl.path.split('/').slice(-2, -1)[0] || 'skill');
        saveCustomSkill(customDir, {
          name: parsed.name,
          description: parsed.description,
          banglaDescription: '',
          instructions: parsed.instructions
        });
        refreshTree();
        void vscode.window.showInformationMessage(`Imported skill "${parsed.name}" as a custom skill (editable under My Skills).`);
      } catch (err) {
        void vscode.window.showErrorMessage(err instanceof Error ? err.message : 'Could not import that skill.');
      }
    }),

    vscode.commands.registerCommand('s4kx.importSkillFromFolder', async () => {
      const folders = await vscode.window.showOpenDialog({
        canSelectFiles: false,
        canSelectFolders: true,
        canSelectMany: false,
        openLabel: 'Import skills from this folder'
      });
      if (!folders || folders.length === 0) {
        return;
      }
      const imported = importSkillsFromFolder(folders[0].fsPath);
      if (imported.length === 0) {
        void vscode.window.showWarningMessage('No SKILL.md files found in that folder (looked for */SKILL.md and SKILL.md).');
        return;
      }
      let saved = 0;
      for (const skill of imported) {
        try {
          saveCustomSkill(customDir, {
            name: skill.name,
            description: skill.description,
            banglaDescription: skill.banglaDescription,
            instructions: skill.instructions
          });
          saved++;
        } catch {
          // One bad name must not block the rest.
          continue;
        }
      }
      refreshTree();
      void vscode.window.showInformationMessage(`S-4KX imported ${saved} skill(s) from the folder as custom skills.`);
    }),

    vscode.commands.registerCommand('s4kx.exportMySkills', async () => {
      const file = await vscode.window.showSaveDialog({
        defaultUri: vscode.Uri.file('s4kx-skills-pack.json'),
        filters: { 'S-4KX skill pack': ['json'] },
        saveLabel: 'Export skills pack'
      });
      if (!file) {
        return;
      }
      const customInputs: CustomSkillInput[] = loadCustomSkills(customDir).map((s) => ({
        name: s.name,
        description: s.description,
        banglaDescription: s.banglaDescription,
        instructions: s.instructions
      }));
      const pack = buildPackExport(sources, customInputs);
      writeFileSync(file.fsPath, serializePackExport(pack), 'utf8');
      void vscode.window.showInformationMessage(
        `Exported ${pack.customSkills.length} custom skill(s) and ${pack.sources.length} source(s) to ${file.fsPath}.`
      );
    }),

    vscode.commands.registerCommand('s4kx.importPack', async () => {
      const files = await vscode.window.showOpenDialog({
        canSelectFiles: true,
        canSelectFolders: false,
        canSelectMany: false,
        filters: { 'S-4KX skill pack': ['json'] },
        openLabel: 'Import skills pack'
      });
      if (!files || files.length === 0) {
        return;
      }
      try {
        const parsed = parsePackImport(readFileSync(files[0].fsPath, 'utf8'));
        let addedSources = 0;
        for (const source of parsed.sources) {
          if (!sources.some((s) => s.id === source.id)) {
            sources = [...sources, source];
            addedSources++;
          }
        }
        let addedSkills = 0;
        for (const input of parsed.customSkills) {
          try {
            saveCustomSkill(customDir, input);
            addedSkills++;
          } catch {
            continue;
          }
        }
        await persistSources();
        refreshTree();
        void vscode.window.showInformationMessage(
          `Imported pack: ${addedSources} new source(s), ${addedSkills} custom skill(s)` +
            (parsed.skippedSources + parsed.skippedSkills > 0
              ? ` — ${parsed.skippedSources + parsed.skippedSkills} invalid entr(ies) skipped.`
              : '.') +
            ' Refresh sources to fetch the new sources’ skills.'
        );
      } catch (err) {
        void vscode.window.showErrorMessage(err instanceof Error ? err.message : 'Could not import that pack file.');
      }
    }),

    vscode.commands.registerCommand('s4kx.addCustomSkill', async () => {
      const name = await vscode.window.showInputBox({
        prompt: 'Custom skill name (lower-case letters, digits, dashes)',
        placeHolder: 'my-skill'
      });
      if (!name) {
        return;
      }
      const description = await vscode.window.showInputBox({
        prompt: 'One-line English description',
        placeHolder: 'Use when…'
      });
      if (!description) {
        return;
      }
      const bangla = await vscode.window.showInputBox({
        prompt: 'One-line Bangla description (optional)',
        placeHolder: 'বাংলায় এক লাইনে'
      });
      const instructions = await vscode.window.showInputBox({
        prompt: 'Full instructions for the skill',
        placeHolder: 'Write the instructions an agent should follow…'
      });
      if (!instructions) {
        return;
      }
      try {
        saveCustomSkill(customDir, { name, description, banglaDescription: bangla || '', instructions });
        refreshTree();
        void vscode.window.showInformationMessage(`Custom skill "${name.trim().toLowerCase()}" added under My Skills.`);
      } catch (err) {
        void vscode.window.showErrorMessage(err instanceof Error ? err.message : 'Could not save the custom skill.');
      }
    }),

    vscode.commands.registerCommand('s4kx.deleteCustomSkill', async (arg?: unknown) => {
      let name: string | undefined;
      if (typeof arg === 'string') {
        name = arg;
      } else {
        const custom = loadCustomSkills(customDir);
        if (custom.length === 0) {
          void vscode.window.showInformationMessage('You have no custom skills to delete.');
          return;
        }
        const picked = await vscode.window.showQuickPick(custom.map((s) => s.name), {
          placeHolder: 'Pick a custom skill to delete'
        });
        name = picked;
      }
      if (!name) {
        return;
      }
      const yes = await vscode.window.showWarningMessage(
        `Delete custom skill "${name}"?`,
        { modal: true },
        'Delete'
      );
      if (yes === 'Delete' && deleteCustomSkill(customDir, name)) {
        refreshTree();
        void vscode.window.showInformationMessage(`Custom skill "${name}" deleted.`);
      }
    }),

    vscode.commands.registerCommand('s4kx.toggleFavorite', async (arg?: unknown) => {
      let name: string | undefined;
      if (typeof arg === 'string') {
        name = arg;
      } else {
        const skill = await pickSkill('Pick a skill to star / unstar');
        name = skill?.name;
      }
      if (!name) {
        return;
      }
      favorites = toggleFavorite(favorites, name);
      await context.globalState.update(FAVORITES_KEY, favorites);
      refreshTree();
    }),

    vscode.commands.registerCommand('s4kx.runChain', async () => {
      const chains = getChains();
      const picked = await vscode.window.showQuickPick(
        chains.map((c) => ({ label: c.name, description: c.steps.join(' → '), detail: c.banglaDescription, chain: c })),
        { placeHolder: 'Pick a skill chain to run', matchOnDetail: true }
      );
      if (!picked) {
        return;
      }
      const prompt = buildChainPrompt(picked.chain, loadAll());
      const editor = vscode.window.activeTextEditor;
      if (editor) {
        await editor.edit((edit) => {
          edit.insert(editor.selection.active, prompt + '\n');
        });
      } else {
        await vscode.env.clipboard.writeText(prompt);
        void vscode.window.showInformationMessage('No editor open — the chain prompt was copied to the clipboard.');
      }
      for (const step of picked.chain.steps) {
        rememberUse(step);
      }
    }),

    vscode.commands.registerCommand('s4kx.createProject', async () => {
      const picked = await vscode.window.showQuickPick(
        TEMPLATES.map((t) => ({ label: t.name, description: t.description, detail: t.banglaDescription, template: t })),
        { placeHolder: 'Pick a project template', matchOnDetail: true }
      );
      if (!picked) {
        return;
      }
      const folders = await vscode.window.showOpenDialog({
        canSelectFiles: false,
        canSelectFolders: true,
        canSelectMany: false,
        openLabel: 'Create project here'
      });
      if (!folders || folders.length === 0) {
        return;
      }
      const template = getTemplate(picked.template.id)!;
      const result = writeTemplateFiles(template, folders[0].fsPath);
      void vscode.window.showInformationMessage(
        `S-4KX created ${template.name}: ${result.written.length} files written` +
          (result.skipped.length > 0 ? `, ${result.skipped.length} skipped (already exist)` : '') +
          `.`
      );
    }),

    vscode.commands.registerCommand('s4kx.searchSkills', async () => {
      const query = await vscode.window.showInputBox({
        prompt: 'Search skills (name, category, English or Bangla description)',
        value: provider.getFilter()
      });
      if (query !== undefined) {
        provider.setFilter(query);
      }
    }),

    vscode.commands.registerCommand('s4kx.clearSearch', () => {
      provider.setFilter('');
    }),

    vscode.commands.registerCommand('s4kx.refreshSkills', () => {
      refreshTree();
    }),

    vscode.commands.registerCommand('s4kx.showSuggestedSkills', async () => {
      const file = vscode.window.activeTextEditor?.document.fileName;
      if (!file) {
        void vscode.window.showInformationMessage('Open a file first — suggestions depend on the file type.');
        return;
      }
      const suggested = suggestSkillsForFile(loadAll(), file);
      const skill = await pickSkill(`Skills for ${file.split(/[\\/]/).pop()}`, suggested);
      if (skill) {
        await insertAtCursor(skill);
      }
    })
  );

  // --- Status bar + auto-activate -----------------------------------------
  // Suggestions come from observable editor events only: active-editor
  // changes, saves, diagnostics, and S-4KX's own chat use. The extension
  // does not (and cannot) inspect Copilot/Claude/Cursor internals.
  const statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  statusBar.command = 's4kx.showSuggestedSkills';
  context.subscriptions.push(statusBar);

  let lastNotifiedKey = '';
  let lastDiagNotifyAt = 0;
  let editDebounce: NodeJS.Timeout | undefined;

  const autoActivateEnabled = (): boolean => getConfig().get<boolean>('autoActivate', true);

  const maybeNotify = (skill: Skill, why: string): void => {
    if (!autoActivateEnabled()) {
      return;
    }
    const editor = vscode.window.activeTextEditor;
    const key = `${editor?.document.uri.toString() || ''}|${skill.name}|${why}`;
    if (key === lastNotifiedKey) {
      return; // once per file + skill + reason; a new file or reason re-arms it
    }
    lastNotifiedKey = key;
    void vscode.window
      .showInformationMessage(
        `S-4KX suggests "${skill.name}" — ${why} (${skill.banglaDescription})`,
        'Insert',
        'Send to AI Chat',
        'Don’t suggest again'
      )
      .then(async (choice) => {
        if (choice === 'Insert') {
          await insertAtCursor(skill);
        } else if (choice === 'Send to AI Chat') {
          await sendToChat(skill);
        } else if (choice === 'Don’t suggest again') {
          await getConfig().update('autoActivate', false, vscode.ConfigurationTarget.Global);
          statusBar.hide();
        }
      });
  };

  const updateStatusBar = (): void => {
    if (!getConfig().get<boolean>('autoSuggest', true)) {
      statusBar.hide();
      return;
    }
    const editor = vscode.window.activeTextEditor;
    if (!editor) {
      statusBar.hide();
      return;
    }
    const all = loadAll();
    const diagnostics = vscode.languages.getDiagnostics(editor.document.uri);
    const hasErrors = diagnostics.some((d) => d.severity === vscode.DiagnosticSeverity.Error);
    if (hasErrors) {
      const ranked = rankSkillsForDiagnostics(all, true);
      if (ranked.length > 0) {
        statusBar.text = `$(warning) S-4KX: ${ranked[0].skill.name} (fix this file)`;
        statusBar.tooltip = `This file has errors — suggested skill:\n${ranked.map((r) => `• ${r.skill.name} — ${r.skill.banglaDescription}`).join('\n')}\n\nClick to pick one.`;
        statusBar.show();
        return;
      }
    }
    const ranked = rankSkillsForEditor(all, editor.document.fileName, recent);
    if (ranked.length === 0) {
      statusBar.hide();
      return;
    }
    statusBar.text = `$(sparkle) S-4KX: ${ranked[0].skill.name} +${ranked.length - 1}`;
    statusBar.tooltip = `Best S-4KX skills for this file:\n${ranked.map((r) => `• ${r.skill.name} — ${r.skill.banglaDescription}`).join('\n')}\n\nClick to pick one.`;
    statusBar.show();
  };

  const onEditorChanged = (): void => {
    updateStatusBar();
    const editor = vscode.window.activeTextEditor;
    if (!editor || !autoActivateEnabled()) {
      return;
    }
    const all = loadAll();
    const diagnostics = vscode.languages.getDiagnostics(editor.document.uri);
    if (diagnostics.some((d) => d.severity === vscode.DiagnosticSeverity.Error)) {
      const ranked = rankSkillsForDiagnostics(all, true);
      if (ranked.length > 0) {
        maybeNotify(ranked[0].skill, 'this file has errors');
        return;
      }
    }
    const ranked = rankSkillsForEditor(all, editor.document.fileName, recent);
    if (ranked.length > 0) {
      maybeNotify(ranked[0].skill, 'best skill for this file');
    }
  };

  context.subscriptions.push(vscode.window.onDidChangeActiveTextEditor(onEditorChanged));
  context.subscriptions.push(
    vscode.workspace.onDidSaveTextDocument(() => {
      updateStatusBar();
      onEditorChanged();
    })
  );
  context.subscriptions.push(
    vscode.languages.onDidChangeDiagnostics((e) => {
      const editor = vscode.window.activeTextEditor;
      if (!editor || !e.uris.some((u) => u.toString() === editor.document.uri.toString())) {
        return;
      }
      updateStatusBar();
      // Throttled: at most one diagnostics notification per minute.
      const now = Date.now();
      if (now - lastDiagNotifyAt < 60_000 || !autoActivateEnabled()) {
        return;
      }
      const diagnostics = vscode.languages.getDiagnostics(editor.document.uri);
      if (!diagnostics.some((d) => d.severity === vscode.DiagnosticSeverity.Error)) {
        return;
      }
      const ranked = rankSkillsForDiagnostics(loadAll(), true);
      if (ranked.length > 0) {
        lastDiagNotifyAt = now;
        maybeNotify(ranked[0].skill, 'this file has errors');
      }
    })
  );
  context.subscriptions.push(
    vscode.workspace.onDidChangeTextDocument(() => {
      // Typing: debounced — suggest once the user pauses, not per keystroke.
      if (editDebounce) {
        clearTimeout(editDebounce);
      }
      editDebounce = setTimeout(() => {
        onEditorChanged();
      }, 15_000);
    })
  );
  context.subscriptions.push(
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration('s4kx.autoSuggest') || e.affectsConfiguration('s4kx.autoActivate')) {
        updateStatusBar();
      }
      if (e.affectsConfiguration('s4kx.language') && chatWebview) {
        chatWebview.html = buildSkillChatHtml(getLanguage());
      }
    })
  );
  updateStatusBar();

  // Load per-project skills in the background (silent when offline).
  void refreshProjectSkills();

  // --- Chat participant: @s4kx-skills ---------------------------------------

  const participant = vscode.chat.createChatParticipant('s4kx-skills', async (request, _context, stream, _token) => {
    const prompt = request.prompt.trim();
    const all = loadAll();
    let skill =
      getSkillByName(all, prompt) ||
      all.find((s) => prompt.toLowerCase().includes(s.name.toLowerCase()));
    if (!skill) {
      const matches = matchSkillsForMessage(all, prompt, { recent });
      if (matches.length === 1) {
        skill = matches[0].skill;
      } else if (matches.length > 1) {
        stream.markdown(
          `I found ${matches.length} skills matching "${prompt}":\n\n${matches
            .map((m) => `- **${m.skill.name}** (score ${m.score}) — ${m.skill.description}\n  ${m.reasons.join('; ')}`)
            .join('\n')}\n\nType \`@s4kx-skills <skill name>\` with one of these names.`
        );
        return {};
      }
    }
    if (!skill) {
      stream.markdown(
        `I could not find a skill matching "${prompt}".\n\nAvailable skills include: ${all
          .slice(0, 10)
          .map((s) => s.name)
          .join(', ')}, and ${all.length - 10} more.\n\nTry \`@s4kx-skills mern-stack\` or browse the S-4KX sidebar.`
      );
      return {};
    }
    stream.progress(`Using the ${skill.name} skill…`);
    stream.markdown(`## ${skill.name}\n\n${skill.description}\n\n${skill.banglaDescription}\n\nSource: ${skill.sourceLabel || skill.source || 'bundled'}\n\n${skill.instructions}`);
    rememberUse(skill.name);
    return {};
  });
  context.subscriptions.push(participant);

  // Optional: refresh sources + bundled skills on startup if enabled.
  if (getConfig().get<boolean>('updateOnStartup', false)) {
    void (async () => {
      try {
        const result = await updateSkillsData(getBundledSkills());
        skills = result.skills;
        mkdirSync(context.globalStorageUri.fsPath, { recursive: true });
        writeFileSync(overridePath, JSON.stringify({ skills: result.skills }, null, 2), 'utf8');
      } catch {
        // Silent on startup: offline is normal, bundled skills stay in place.
      }
      for (const source of sources.filter((s) => s.enabled)) {
        try {
          const result = await fetchSourceSkills(source, fetchText);
          sourceSkills = [...sourceSkills.filter((s) => s.sourceLabel !== skillSourceLabel(source)), ...result.skills];
          sourceMeta[source.id] = { fetchedAt: new Date().toISOString(), skillCount: result.fetched };
        } catch {
          // Keep the cached skills for this source.
          continue;
        }
      }
      await persistSources();
      refreshTree();
    })();
  }
}

export function deactivate(): void {
  // Nothing to clean up — VS Code disposes the registered items.
}
