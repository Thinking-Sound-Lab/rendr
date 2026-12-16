/** What the dashboard asks people to paste into their agent. It holds no secret: it's the same for everyone. */
export function agentPrompt(origin: string): string {
  return `Set up Rendr for 3D animation and Blender rendering in this project.

1. Install the rendr command: curl -fsSL ${origin}/install | sh
   It installs to ~/.local/bin/rendr. If \`rendr\` isn't found afterwards, use that path.
2. Run \`rendr login\`. It opens a page in my browser where I approve the sign-in. If it prints a link instead, show me the link and the code, wait until I say I've approved it, then run \`rendr login\` again.
3. Run \`rendr whoami --json\` and summarize my balance and available GPUs.
4. Run \`rendr guide\`. Use rendr-animation for finished films and rendr-gpu for Blender projects. Show me an estimate and ask before spending anything. Stop after setup.`;
}
