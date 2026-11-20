import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, normalize } from "node:path";

/*
 * The skills every agent in rendr gets, so Claude and Codex know rendr and the video tools without
 * installing anything: rendr's own, plus Remotion's and HyperFrames' official ones. They live in one
 * skills folder, which Codex takes as an extra skills folder and Claude loads through a plugin.
 */

export interface SkillSource {
  /** A GitHub repository, at the commit rendr has checked. Newer versions reach agents only once this moves. */
  repo: string;
  commit: string;
  /** Skill folders in the repository; each becomes a skill of the same name. */
  skills: string[];
}

export const SKILL_SOURCES: SkillSource[] = [
  // Remotion's skills carry no licence, so each user's rendr downloads them rather than rendr shipping a copy.
  { repo: "remotion-dev/skills", commit: "6f55706d1069e512430582ad86e4e57dc07afe1b", skills: ["skills/remotion-best-practices"] },
  // Apache-2.0. The repository is over 500 MB, so only these folders are downloaded.
  {
    repo: "heygen-com/hyperframes",
    commit: "468ab907ee9836e076abdd7d0e0611c475dc1271",
    skills: ["skills/hyperframes", "skills/hyperframes-cli", "skills/hyperframes-registry"],
  },
];

export const TOOLBOX_DIR = join(homedir(), ".rendr", "toolbox");

export interface Toolbox {
  /** A folder of skill folders, for agents that take extra skills folders (Codex). */
  skillsDir: string;
  /** The same skills as a Claude plugin. */
  pluginDir: string;
  /** Skills that couldn't be downloaded this time. Rendr keeps any earlier copy and tries again next time. */
  problems: string[];
}

export interface ToolboxOptions {
  /** Skill folders that come with rendr, by skill name, e.g. { rendr: ".../packages/cli/skill" }. */
  bundled: Record<string, string>;
  dir?: string;
  sources?: SkillSource[];
  /** Reaches GitHub. Tests swap in their own. */
  fetch?: typeof fetch;
}

const PLUGIN = { name: "rendr", description: "rendr's skills: cloud rendering, Remotion and HyperFrames." };
/** What the toolbox was built from, so a launch with nothing new does no work. */
const BUILT_FROM = "built-from.json";

/** Makes sure the toolbox holds the bundled skills and every source's skills, downloading what's new. */
export async function prepareToolbox(options: ToolboxOptions): Promise<Toolbox> {
  const dir = options.dir ?? TOOLBOX_DIR;
  const sources = options.sources ?? SKILL_SOURCES;
  // The plugin is a folder of its own that links to the skills: Codex skips a skills folder beside a Claude plugin.
  const toolbox: Toolbox = { skillsDir: join(dir, "skills"), pluginDir: join(dir, "claude"), problems: [] };
  const wanted = JSON.stringify({ bundled: options.bundled, sources: sources.map(({ repo, commit }) => `${repo}@${commit}`) });
  const builtFrom = join(dir, BUILT_FROM);
  if (existsSync(builtFrom) && readFileSync(builtFrom, "utf8") === wanted) return toolbox;

  // Build the new toolbox beside the old one and swap them, so an agent starting meanwhile never sees half of it.
  mkdirSync(dirname(dir), { recursive: true });
  const next = mkdtempSync(`${dir}-`);
  try {
    mkdirSync(join(next, "skills"));
    mkdirSync(join(next, "claude", ".claude-plugin"), { recursive: true });
    writeFileSync(join(next, "claude", ".claude-plugin", "plugin.json"), `${JSON.stringify(PLUGIN, null, 2)}\n`);
    symlinkSync(join("..", "skills"), join(next, "claude", "skills"));
    for (const [name, path] of Object.entries(options.bundled)) symlinkSync(path, join(next, "skills", name));
    for (const source of sources) {
      try {
        for (const skill of source.skills) await downloadSkill(source, skill, join(next, "skills", basename(skill)), options.fetch ?? fetch);
      } catch (error) {
        toolbox.problems.push(`Couldn't download ${source.repo}'s skills: ${(error as Error).message}`);
        for (const skill of source.skills) {
          const earlier = join(dir, "skills", basename(skill));
          if (existsSync(earlier)) cpSync(earlier, join(next, "skills", basename(skill)), { recursive: true, force: true });
        }
      }
    }
    // After a failed download, the next launch tries again.
    if (toolbox.problems.length === 0) writeFileSync(join(next, BUILT_FROM), wanted);
    rmSync(dir, { recursive: true, force: true });
    renameSync(next, dir);
  } catch (error) {
    rmSync(next, { recursive: true, force: true });
    throw error;
  }
  return toolbox;
}

interface GitTree {
  tree: { path: string; type: string }[];
  truncated: boolean;
}

/** Downloads one skill folder at the source's commit, file by file. */
async function downloadSkill(source: SkillSource, folder: string, into: string, fetcher: typeof fetch): Promise<void> {
  const get = (url: string) => fetcher(url, { signal: AbortSignal.timeout(30_000) });
  const listing = await get(`https://api.github.com/repos/${source.repo}/git/trees/${source.commit}:${folder}?recursive=1`);
  if (!listing.ok) throw new Error(`GitHub answered ${listing.status} for ${folder}`);
  const { tree, truncated } = (await listing.json()) as GitTree;
  const files = tree.filter((entry) => entry.type === "blob").map((entry) => entry.path);
  if (truncated || !files.includes("SKILL.md")) throw new Error(`${folder} isn't a whole skill`);

  const download = async (path: string) => {
    const target = normalize(join(into, path));
    if (!target.startsWith(`${into}/`)) throw new Error(`unsafe path ${path} in ${folder}`);
    const response = await get(encodeURI(`https://raw.githubusercontent.com/${source.repo}/${source.commit}/${folder}/${path}`));
    if (!response.ok) throw new Error(`GitHub answered ${response.status} for ${folder}/${path}`);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, Buffer.from(await response.arrayBuffer()));
  };
  // A few at a time: some skills have over a hundred files.
  for (let i = 0; i < files.length; i += 8) await Promise.all(files.slice(i, i + 8).map(download));
}
