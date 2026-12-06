/** What the dashboard asks people to paste into their agent. It holds no secret: it's the same for everyone. */
export function agentPrompt(origin: string): string {
  return `Set up rendr for me. rendr gives you cloud GPUs: today you can build Blender scenes and render them there.

1. Install the rendr command: curl -fsSL ${origin}/install | sh
   It installs to ~/.local/bin/rendr. If \`rendr\` isn't found afterwards, use that path.
2. Run \`rendr login\`. It opens a page in my browser where I approve the sign-in. If it prints a link instead, show me the link and the code, wait until I say I've approved it, then run \`rendr login\` again.
3. Run \`rendr whoami\` and tell me which account you're signed in as, and my balance.
4. Run \`rendr guide\` and follow it whenever I ask you to make or render something in Blender.`;
}
