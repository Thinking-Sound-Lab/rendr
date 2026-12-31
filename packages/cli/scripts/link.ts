import { existsSync, lstatSync, mkdirSync, unlinkSync, symlinkSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, dirname, join } from "node:path";

/*
 * Makes this checkout's `rendr` usable from any folder: the command in ~/.local/bin, and its skill where
 * Claude Code and Codex look for skills, so agents know how to use it and people can call one by name, like /stickman. Each one is a symlink into this
 * checkout, so code changes apply at once. Run it again after moving the checkout.
 */

const cli = join(import.meta.dirname, "..");
const home = homedir();
const bin = join(home, ".local", "bin");

const links: Array<{ label: string; link: string; target: string; when?: string }> = [
  { label: "rendr command", link: join(bin, "rendr"), target: join(cli, "src", "main.ts") },
];
for (const tool of [".claude", ".codex"]) {
  const dir = join(home, tool);
  for (const name of ["rendr", "rendr-gpu", "rendr-animation", "stickman", "cobalt-reels", "crimson-studio-reels", "cutalike"]) {
    const target = name === "rendr" ? join(cli, "skill") : join(cli, "skills", name);
    links.push({ label: name + " skill", link: join(dir, "skills", name), target, when: dir });
  }
}

function isLink(path: string): boolean | undefined {
  try {
    return lstatSync(path).isSymbolicLink();
  } catch {
    return undefined;
  }
}

for (const { label, link, target, when } of links) {
  if (when && !existsSync(when)) continue;
  const current = isLink(link);
  if (current === false) {
    console.log(`Skipped the ${label}: ${link} exists and isn't a link, so rendr left it alone.`);
    continue;
  }
  mkdirSync(dirname(link), { recursive: true });
  if (current) unlinkSync(link);
  symlinkSync(target, link);
  console.log(`Linked the ${label}: ${link}`);
}

if (!process.env.PATH?.split(delimiter).includes(bin)) console.log(`Add ${bin} to your PATH to run \`rendr\`.`);
