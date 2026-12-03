// "Update from GitHub" — fetches the live skills index (and each SKILL.md)
// from the ai-agent-skills repo over HTTPS. The fetch function is injected
// so unit tests can use a fake fetcher and the extension can pass the real
// one. Offline / HTTP errors reject; the caller keeps the old data.
import { get } from 'node:https';
import { mergeFetchedSkills, parseSkillsIndex, stripFrontmatter } from './skills';
import type { FetchedSkill, Skill } from './skills';

export const SKILLS_INDEX_URL =
  'https://raw.githubusercontent.com/tunnabri-ops/ai-agent-skills/main/skills.json';

export function skillMdUrl(name: string): string {
  return `https://raw.githubusercontent.com/tunnabri-ops/ai-agent-skills/main/skills/${name}/SKILL.md`;
}

export type Fetcher = (url: string) => Promise<string>;

/** Minimal HTTPS GET that follows up to 3 redirects. */
export function fetchText(url: string, redirectsLeft = 3): Promise<string> {
  return new Promise((resolve, reject) => {
    const req = get(url, { headers: { 'User-Agent': 's4kx-vscode-extension' } }, (res) => {
      const status = res.statusCode || 0;
      if (status >= 300 && status < 400 && res.headers.location && redirectsLeft > 0) {
        res.resume();
        fetchText(res.headers.location, redirectsLeft - 1).then(resolve, reject);
        return;
      }
      if (status !== 200) {
        res.resume();
        reject(new Error(`GitHub returned HTTP ${status} for ${url}`));
        return;
      }
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk: string) => {
        body += chunk;
      });
      res.on('end', () => resolve(body));
      res.on('error', reject);
    });
    req.on('error', reject);
    req.setTimeout(15000, () => req.destroy(new Error(`Timed out fetching ${url}`)));
  });
}

export interface UpdateResult {
  skills: Skill[];
  fetched: number;
  added: number;
  updated: number;
  /** Upstream index entries that are not part of this bundle — never added. */
  skipped: number;
}

/**
 * Fetch the live index + every matching skill's SKILL.md, merge over
 * `bundled`, and return the merged list. Only index entries whose name is
 * already in the bundle are fetched: the upstream index may list a
 * different skill generation, and auto-adding unknown names would mix two
 * generations into the tree (the old ones have no Bangla description and
 * no category). Unknown upstream names are counted as `skipped`, never
 * added. Rejects on any network/parse failure — the caller must keep the
 * old data in that case.
 */
export async function updateSkillsData(bundled: Skill[], fetcher: Fetcher = fetchText): Promise<UpdateResult> {
  const indexText = await fetcher(SKILLS_INDEX_URL);
  const index = parseSkillsIndex(indexText);
  const bundledNames = new Set(bundled.map((s) => s.name));
  const matched = index.filter((entry) => bundledNames.has(entry.name));
  const skipped = index.length - matched.length;
  const fetched: FetchedSkill[] = [];
  for (const entry of matched) {
    const md = await fetcher(skillMdUrl(entry.name));
    fetched.push({
      name: entry.name,
      description: entry.description,
      instructions: stripFrontmatter(md)
    });
  }
  const merged = mergeFetchedSkills(bundled, fetched);
  return { skills: merged.skills, fetched: fetched.length, added: merged.added, updated: merged.updated, skipped };
}
