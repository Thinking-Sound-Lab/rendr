# Rendr's voiceover and cloud GPU

Read this when the user chose Rendr's voiceover, generated music or effects, or the cloud GPU. These run on Rendr's service, so they need a Rendr monthly plan. The plan is separate from buying this skill, and one plan covers both. It also includes updated and new skills, which this copy doesn't get. Without one, the skill still works with the user's own recording and their own Blender.

## 1. Send the user to subscribe

If `rendr whoami --json` or the `account_status` tool already answers with a plan, skip to step 3.

Otherwise tell them, in your own words, what they chose, that it needs a Rendr plan, and that this skill's price doesn't include it. Give them this link and wait:

**https://rendr.thinkingsoundlab.com/pricing?utm_source=animation-skill**

They sign in with Google and choose a plan there. Never sign up, subscribe or pay for them, and don't quote plan prices from memory. The page has the current ones. If they would rather not subscribe, change the setup line to `voice=own` or `voice=none` and `blender=local`, and go back to SKILL.md.

## 2. Connect this agent

**You can run commands on a Mac or Linux computer.** With the user's agreement:

```sh
curl -fsSL https://rendr.thinkingsoundlab.com/install | sh
rendr login
rendr whoami --json
```

The installer puts the command at `~/.local/bin/rendr`. Use that path if `rendr` isn't found. `rendr login` opens a page where the user approves the sign-in. If it prints a link and a code, show both and run `rendr login` again after they approve.

**You're on Windows, or in a chat that can't run commands.** The user adds `https://rendr.thinkingsoundlab.com/mcp` as a remote MCP server or custom connector named `rendr` in their agent's settings, and approves the sign-in in their browser. The Rendr tools then appear in a new session. This connection can't read files on their computer. Without the rendr command, it does Rendr's voiceover and cloud Blender, so a film that mixes in local files needs the command.

## 3. Follow Rendr's current guide

Rendr's prices, voices and tools change, so read them live. Run `rendr guide animation`, or call `rendr_guide` with mode `animation`. That guide covers every mix of own or Rendr voice with local or cloud Blender. From here, follow it in place of this skill's SKILL.md, with these points:

- Start its production with the setup line the user already chose. Don't ask the two questions again.
- Rendr keeps the film's record from now on. If `PRODUCTION.md` has approved stages, submit them as the handoffs for the same stages. Don't redo them.
- With `blender=cloud`, also read `rendr guide gpu`, or `rendr_guide` with mode `gpu`. To move a scene that already exists on this computer, plan with `rendr project init --from SCENE.blend`.
- With `blender=local`, keep using [local-blender.py](../scripts/local-blender.py). Rendr supplies only the audio.

## 4. Spending

A plan gives monthly credits, and GPU time and audio both use them. A GPU counts from the moment it starts until it stops, idle time included.

- Before each paid step, say what it should cost in credits and get a yes. Choosing Rendr at the start isn't approval to spend.
- Stop the GPU before you wait for the user, and when you finish.
- If credits run out, keep the work and tell the user. They can upgrade under Billing on their Rendr dashboard, wait for the renewal, or finish on their own computer.
