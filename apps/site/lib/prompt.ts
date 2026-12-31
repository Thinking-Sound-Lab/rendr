/** Remote MCP clients may interpret a leading slash as an uninstalled command. */
export function shortPrompt(idea: string): string {
  return `Use Rendr to create a vertical 3D Short. ${idea} Ask before spending credits.`;
}

/** The same for a scene with no story or narrator. */
export function scenePrompt(idea: string): string {
  return `Use Rendr to build and render a 3D scene in Blender. ${idea} Ask before spending credits.`;
}

/** The same for the 3D animation skill, which asks its own questions about voice and cost. */
export function skillPrompt(idea: string): string {
  return `Use the rendr-3d-animation skill. ${idea}`;
}

/** The same for the stickman skill. */
export function stickmanPrompt(idea: string): string {
  return `Use the stickman skill. ${idea}`;
}

/** The same for a skill that edits the person's own files, by its folder's name. */
export function localSkillPrompt(skill: string, idea: string): string {
  return `Use the ${skill} skill. ${idea}`;
}

export const previewPrompt = "Use Rendr to estimate the cost of one preview frame from my Blender project. If you need local access to my .blend file, walk me through setup first. Ask before spending credits.";

/** What the dashboard asks people to paste into their agent. It holds no secret: it's the same for everyone. */
export function agentPrompt(origin: string): string {
  return `Set up Rendr on this computer: its stickman, 3D and video editing skills, and Blender rendering.

1. Install the rendr command: curl -fsSL ${origin}/install | sh
   It installs to ~/.local/bin/rendr. If \`rendr\` isn't found afterwards, use that path.
2. Run \`rendr login\`. It opens a page in my browser where I approve the sign-in. If it prints a link instead, show me the link and the code, wait until I say I've approved it, then run \`rendr login\` again.
3. Run \`rendr whoami --json\` and summarize my balance and available GPUs.
4. Run \`rendr guide\`. Use rendr-animation for finished 3D films, rendr-gpu for Blender projects, stickman for stickman stories, and cobalt-reels, crimson-studio-reels or cutalike to edit videos I filmed of myself talking. Show me an estimate and ask before spending anything. Stop after setup.`;
}
