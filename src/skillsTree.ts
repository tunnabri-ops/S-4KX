// Tree view for the S-4KX sidebar: Favorites, Recent, Most used, categories, My Skills.
// Clicking a skill opens its detail view (s4kx.showSkillDetail); Insert /
// Send to Chat / Apply stay on the context menu and the command palette.
import * as vscode from 'vscode';
import { searchSkills } from './skills';
import type { Skill } from './skills';
import { getMostUsed, sortSkillsByUsage } from './usageStats';
import type { UsageStats } from './usageStats';

export type SkillTreeItem =
  | { kind: 'section'; label: string; children: SkillTreeItem[] }
  | { kind: 'skill'; skill: Skill; favorite: boolean };

export class SkillsTreeProvider implements vscode.TreeDataProvider<SkillTreeItem> {
  private readonly onDidChangeTreeDataEmitter = new vscode.EventEmitter<SkillTreeItem | undefined | void>();
  readonly onDidChangeTreeData = this.onDidChangeTreeDataEmitter.event;

  private filter = '';

  constructor(
    private skills: Skill[],
    private favorites: string[],
    private recent: string[],
    private usageStats: UsageStats = {},
    private sortByUsage = false
  ) {}

  refresh(skills: Skill[], favorites: string[], recent: string[], usageStats?: UsageStats, sortByUsage?: boolean): void {
    this.skills = skills;
    this.favorites = favorites;
    this.recent = recent;
    if (usageStats !== undefined) {
      this.usageStats = usageStats;
    }
    if (sortByUsage !== undefined) {
      this.sortByUsage = sortByUsage;
    }
    this.onDidChangeTreeDataEmitter.fire();
  }

  setFilter(query: string): void {
    this.filter = query.trim();
    this.onDidChangeTreeDataEmitter.fire();
  }

  getFilter(): string {
    return this.filter;
  }

  getTreeItem(element: SkillTreeItem): vscode.TreeItem {
    if (element.kind === 'section') {
      const item = new vscode.TreeItem(element.label, vscode.TreeItemCollapsibleState.Expanded);
      item.contextValue = 'section';
      return item;
    }
    const { skill, favorite } = element;
    const label = favorite ? `★ ${skill.name}` : skill.name;
    const item = new vscode.TreeItem(label, vscode.TreeItemCollapsibleState.None);
    // Source badge in the tree line, e.g. "[tunnabri-ops/other-skills] …".
    const sourceBadge = skill.sourceLabel ? `[${skill.sourceLabel}] ` : '';
    item.description = `${sourceBadge}${skill.banglaDescription || skill.category}`;
    const conflictNote =
      skill.conflicts && skill.conflicts.length > 0
        ? `\n\nAlso available in: ${skill.conflicts.join(', ')} — the ${skill.sourceLabel || skill.source || 'bundled'} version is shown.`
        : '';
    item.tooltip = new vscode.MarkdownString(
      `**${skill.name}** — ${skill.category}\n\n${skill.description}\n\n${skill.banglaDescription}\n\nSource: ${skill.sourceLabel || skill.source || 'bundled'}${conflictNote}`
    );
    item.command = {
      command: 's4kx.showSkillDetail',
      title: 'Show Skill Details',
      arguments: [skill.name]
    };
    item.contextValue = skill.custom ? 'customSkill' : 'skill';
    return item;
  }

  getChildren(element?: SkillTreeItem): SkillTreeItem[] {
    const visible = this.filter ? searchSkills(this.skills, this.filter) : this.skills;
    if (element) {
      return element.kind === 'section' ? element.children : [];
    }

    const byName = new Map(visible.map((s) => [s.name, s]));
    const skillItem = (skill: Skill): SkillTreeItem => ({
      kind: 'skill',
      skill,
      favorite: this.favorites.includes(skill.name)
    });

    const sections: SkillTreeItem[] = [];
    if (!this.filter) {
      const favs = this.favorites.map((n) => byName.get(n)).filter((s): s is Skill => !!s);
      if (favs.length > 0) {
        sections.push({ kind: 'section', label: '★ Favorites', children: favs.map(skillItem) });
      }
      const recents = this.recent.map((n) => byName.get(n)).filter((s): s is Skill => !!s);
      if (recents.length > 0) {
        sections.push({ kind: 'section', label: 'Recent', children: recents.map(skillItem) });
      }
      const mostUsed = getMostUsed(this.usageStats, visible, 5);
      if (mostUsed.length > 0) {
        sections.push({
          kind: 'section',
          label: 'Most used',
          children: mostUsed.map(({ skill }) => skillItem(skill))
        });
      }
    }

    const categories = new Map<string, Skill[]>();
    for (const skill of visible) {
      const list = categories.get(skill.category) || [];
      list.push(skill);
      categories.set(skill.category, list);
    }
    // "My Skills" (custom skills) always sorts last so built-ins stay first.
    const ordered = [...categories.entries()].sort(([a], [b]) =>
      a === 'My Skills' ? 1 : b === 'My Skills' ? -1 : a.localeCompare(b)
    );
    for (const [category, list] of ordered) {
      const shown = this.sortByUsage ? sortSkillsByUsage(list, this.usageStats) : list;
      sections.push({ kind: 'section', label: category, children: shown.map(skillItem) });
    }
    return sections;
  }
}
