# rendr

Build Blender scenes with Claude Code or Codex, then render them on cloud GPUs so your computer
stays free.

**Status:** early. The desktop app, `rendr check`, the GPU image and `rendr render` work; so far `rendr render`
has only rendered small test scenes on AWS.

## Desktop app

```bash
pnpm install
pnpm desktop
```

Choose a project folder, then chat with Claude or Codex; pick the agent and model under the message
box. rendr uses your existing logins, so sign in to them first (`claude auth login`, `codex login`).
When an agent wants to run a command or change files, rendr asks you first. The Scene check panel
opens a saved `.blend` and lists anything that would break a cloud render.

## Requirements

- Node 24+ and pnpm
- Blender 5.2 (the cloud machines run 5.2.2)

## Command line

Install the `rendr` command once, so you and your agents can run it from any folder:

```bash
pnpm cli:link    # links ~/.local/bin/rendr, and the Rendr skills for Claude Code and Codex
rendr check ~/path/to/scene.blend
```

(`pnpm rendr ...` also works from inside this repo.)

To package rendr for people without Node or this repo, run `pnpm cli:build` (this computer's system) or
`pnpm cli:build --all` (macOS and Linux, Apple Silicon/ARM and Intel). Each
`dist/rendr-<version>-<system>.tar.gz` holds the command, its own Node and an `install` script: unpack it
and run `./install`, which puts `rendr` in `~/.local/bin` and the skills in Claude Code and Codex.

Commands never prompt: anything that starts a machine (and so spends your rendr balance) needs `--yes`. Add `--json` for machine-readable output. Exit codes: 0 done, 1 failed or not
ready, 2 wrong usage.

`rendr check` opens the scene in background Blender and reports anything that would break a cloud
render: missing textures or fonts, unbaked simulations, no camera, or a Blender version the cloud
can't open. It also estimates the cost and time. It exits with code 1 when something must be fixed.

## Cloud GPU

rendr's GPUs (RTX PRO 6000, L40S, L4, A10G) run in rendr's own cloud, with Blender installed. You need a rendr
account and a balance, never a cloud login of your own: sign in, then top up on the website's dashboard ($10 to
$1,000 at a time, through Dodo Payments). Machines are charged by the second from the balance while they're on,
booting and idle included, and rendr starts one only when the balance is $10 or more.

```bash
rendr login        # approve the sign-in in your browser
rendr whoami       # your balance, and whether it's enough to start a machine
rendr gpu start    # a fresh machine, ready in a few minutes ($5.05/hour for an RTX PRO 6000)
rendr gpu status   # whether it's on, and what this run has cost
rendr gpu stop     # deletes the machine
```

A machine switches itself off (which deletes it) after 15 minutes without a render, after 6 hours in all, and when
your balance runs out. You can also start and stop it from the app's Cloud GPU panel, or let the agents do it after
asking you.

How it works: the rendr command talks to rendr's GPU server (`packages/server`, deployed by `packages/infra` on ECS
Fargate), which starts machines in rendr's AWS account, meters them, and keeps your files in your own folder of
rendr's storage, where no other customer's machine can reach them. rendr's admin makes the image every machine
starts from with `rendr gpu setup` (on rendr's AWS profile).

## Render on the cloud

```bash
rendr render ~/path/to/scene.blend          # checks the scene, shows the plan and a rough cost; starts nothing
rendr render ~/path/to/scene.blend --yes    # renders, downloading the results to renders/<scene>/ beside the .blend
rendr job <id>                              # progress of a job started with --no-wait; --wait follows it
```

rendr packs the scene (textures and other files go inside the .blend; caches, clips and image sequences
Blender can't pack are uploaded beside it), uploads it to your folder of rendr's storage, and starts
GPU machines, each rendering a run of frames. Frames download as they finish, and each
machine deletes itself when its frames are done. `--frames 1-120` and `--machines 2` override the scene's
range and rendr's choice. Job files are deleted from S3 after 7 days.

If the scene saves a video (Output › Media Type: Video), machines render PNG frames and the last one to
finish joins them into the video with Blender's own encoder, using the scene's settings and sound. Only
the video downloads. If making it fails, the frames download instead.

A machine checks for its GPU before rendering. If it can't find one, it stops and reports why rather than
let Blender render on the CPU, which would be far slower on a machine billed by the hour.

Each machine reaches its files through a storage proxy that signs its requests with credentials for your folder
only, so one customer's machine can't read another's files whatever runs on it.

## Use it from Claude Code or Codex

### Connect by URL

Once the remote MCP release is deployed, copy the URL from Dashboard → Home and add it as a
Streamable HTTP server in your agent. The production URL is `https://rendr.thinkingsoundlab.com/mcp`.
Sign in to Rendr in the browser, check the client and return address, and choose **Allow access**.
Revoke the connection under Dashboard → Devices. No local Rendr install is needed for cloud projects.

For Codex, use these commands if your client has no URL field.

```bash
codex mcp add rendr --url https://rendr.thinkingsoundlab.com/mcp
codex mcp login rendr
```

For Claude Code, add the server and use `/mcp` to authenticate.

```bash
claude mcp add --transport http rendr https://rendr.thinkingsoundlab.com/mcp
```

In Claude Code the connection also adds two commands, `/rendr:animation` for a film and `/rendr:gpu` for a Blender
scene or render. Type your request after either one. They load the same guides as the installed skills, with nothing
to install or reload. The name before the colon is the one the connection was given.

Try “Use Rendr to plan a silent 10-second animation of a ticking clock. Show me the GPU rate
and wait for my approval.” The agent reads `rendr_guide`, directs the stages and polls
`project_status` for cloud outputs. Use a client that asks before paid actions. A tool's
`confirmed` field records the agent's assertion of approval. It cannot independently verify consent.
The agent can send Blender scripts and inline assets up to 2 MiB each. Use `download_file` for
two-minute private links to scenes, previews, renders or audio. Keep these links private.
Use the local integration for existing scenes with local dependencies or editing files on your computer.

### Hosting the remote endpoint

Apply `20261216090000_remote_mcp.sql`, build and deploy the GPU server with its `dist/runtime` folder,
and deploy the site. Set the same canonical `RENDR_SITE_URL` on both services. The site's
`RENDR_GPU_URL` points to the GPU service. Use separate origins and databases for previews.
For development set the issuer to `http://localhost:3000` on both services and run `pnpm server`
and `pnpm site`. The site must use the same Supabase project as the GPU server.

The protected resource is the full site URL ending in `/mcp`. The website handles discovery,
public client registration, browser approval and authorization code exchange with S256 PKCE.
Access tokens last one hour. Refresh tokens rotate with a 30-day inactivity limit.
The website derives its registration signing key from its Supabase secret. Rotating the secret
requires clients to register again. The GPU server checks the access token and device at every
request. It accepts remote tokens only on `/mcp`. The regular CLI and stdio server still use Rendr keys.

### Local installation

The installer and `pnpm cli:link` provide seven skills. Use `rendr` for setup, `rendr-gpu` for a Blender
asset, scene or render, `rendr-animation` for an entire video from a prompt, and `stickman` for a story Short with
flat ink-drawn people in a 3D world, drawn in your own browser without Blender. In Claude Code, type `/stickman`.
`cobalt-reels`, `crimson-studio-reels` and `cutalike` edit talking-head videos you filmed yourself. These four run on your
computer, so the remote connection doesn't have them. Try “Use rendr-animation to
make a silent 10-second close-up of a clock mechanism in two shots.” The agent can read the same instructions
with `rendr guide gpu` or `rendr guide animation`.

After `rendr login`, register the local MCP server once in your preferred client. Use an absolute path to
the installed command if the client does not inherit your PATH.

```bash
claude mcp add rendr -- rendr mcp
codex mcp add rendr -- rendr mcp
```

Clients without local skills can call `rendr_guide` with mode `gpu` or `animation`. Use
`rendr mcp --no-gpu-start` in clients without per-tool spending approval. This removes machine-starting
tools from that server. Always confirm the cost before starting a GPU and stop it when finished.

### Directing an animation

The host agent directs the film. It handles research, script, optional narration, storyboard, reviews
and final verification itself. Use one specialist at a time in the order below. The host reuses each
specialist across reviews or performs the role itself when delegation is unavailable.

| Specialist | Work | Director review |
| --- | --- | --- |
| Art | Assets, optional human cast, materials and set | One shared scene |
| Animation and Cinematography | Performance, camera, effects, previews and rendering | Each shot in order, then continuity, then downloaded renders |
| Post-Production | Optional sound mix, editing, grading and export | Final cut |

Read the active brief with `rendr guide animation art`, `rendr guide animation animation` or
`rendr guide animation post-production`. MCP clients call `rendr_guide` with mode `animation` and
the specialist from `next.department`. The [director skill](packages/cli/skills/rendr-animation/SKILL.md)
links to the [reference library](packages/cli/skills/rendr-animation/references) and
[Python helpers](packages/cli/skills/rendr-animation/scripts). Read one through
`rendr guide animation scripts/verify-export.py` or pass `resource` with that relative path to
`rendr_guide` in animation mode. Reading a script never executes it.

1. `production_start` saves the brief in the signed-in account. Keep local files and the id together.
   `production_status` lists ids or resumes a production, including a partially completed department.
2. Claim the current assignment with `production_step`, its revision and `next.stage`. Only one claim
   can win. Work through `next.checkpoints` in order until `next.reviewAt`.
3. Send `submit_group` with the claim and ordered handoffs. Each needs a stage, result and artifact
   reference. The storyboard also needs the shot count. The CLI takes this array through
   `rendr production submit-group <id> <revision> <stage> --claim <token> --file handoffs.json`.
4. Inspect all `pendingCheckpoints` before approving. The group is accepted together. Individual
   checkpoints remain available by name. Revision can reopen a prior checkpoint and clears downstream
   approvals. Release an interrupted claim only after the worker has stopped.

`rendr production --help` lists the CLI equivalents. The coordinator records the director's decisions.
It cannot control an external agent process, inspect an arbitrary artifact on its own, authorize spending
or stop a running GPU. Check project status and stop any idle project machine separately.

### Human characters

With `humans: true`, Art defaults to a semi-realistic cast unless the user requests a different style.
Reuse a suitable licensed rig or follow the [character guide](packages/cli/skills/rendr-animation/references/character-creation.md).
The agent runs `scripts/prepare-human.py` before GPU startup to select the actor's MakeHuman files
from local data or an official cached pack. It uploads the actor folder and runs `scripts/build-human.py`
in the authorized project. That step needs working MPFB and Rigify extensions on the cloud image.
The image attempts MPFB installation during setup. A failed extension check requires a compatible rig
or a clear report to the director. Projects without human characters skip these downloads.

### Audio for animations

Use `production_audio` during a claimed assignment. Rendr sends the spoken text or sound prompt to ElevenLabs with its own server-side credentials. Customers sign in to Rendr only. The director generates narration before locking the storyboard. Post-Production generates requested effects and instrumental music against the approved picture. The local tool returns an MP3 path. Remote MCP returns a cloud MP3 key. Both return narration timing information for the cue sheet.

The director checks `production_voices` for the Eleven v4 profile and prefers `jeremy` for rhythmic shorts. Rendr preserves the script’s line breaks and saves the requested profile with the timed take. Users can request a style in their prompt, e.g. “Use an energetic female narrator.” The agent supplies the style as `voice` on `production_audio` and saves it in the handoff. Direct calls without a style use the server default.

Run `rendr audio voices` to list enabled styles. For a local check, use `rendr audio narration <production-id> --file spoken.txt --voice energetic-female`. Add `--yes` only to generate a take. See [server setup and limits](packages/infra/README.md#managed-audio) and [sound design](packages/cli/skills/rendr-animation/references/sound-design.md).

## Roadmap

1. Cloud speed test: one RTX PRO 6000 machine renders sample frames in EEVEE and Cycles.
2. `rendr render`: split frames across GPU machines, join them into the scene's video, download it.
3. MCP render tools, so agents can start and track renders.
4. Desktop app: render queue, gallery, credits, and handing work between Claude Code and Codex.

## Website sign-in

Google handles both sign-up and sign-in through Supabase Auth. Existing users should choose
the Google account with the same email address they used for rendr so Supabase can
[link their identities](https://supabase.com/docs/guides/auth/auth-identity-linking).

Before deploying the Google-only site, configure each hosted Supabase project separately.
The release workflow applies database migrations only, leaving hosted Auth settings unchanged.

1. Create a [Google web OAuth client](https://supabase.com/docs/guides/auth/social-sign-in/auth-google).
   Register the callback shown by Supabase, typically `https://<project-ref>.supabase.co/auth/v1/callback`,
   as the authorized redirect URI. Enter the client ID and secret in Supabase Auth's Google provider and enable it.
2. Keep new user signups enabled. In Supabase Auth URL Configuration, set the Site URL to the site's
   origin and allow `https://<site-host>/auth/callback?next=**` for the return to rendr.
3. Check a new sign-up and a returning user's dashboard and device approval before disabling
   the Email provider in Supabase. Users without a matching Google address need an account
   migration plan before the switch.

For local Supabase, export `SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID` and
`SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET` before starting the stack. Register
`http://127.0.0.1:54321/auth/v1/callback` in Google and use `http://localhost:3000`
for the website. Google credentials belong to Supabase, never the browser.

## Monthly subscriptions

Rendr sells monthly plans. A new account answers where it heard of Rendr, then subscribes, before it reaches the
dashboard (`apps/site/lib/onboarding.ts`). Top-ups are no longer sold. Accounts that still have a prepaid balance keep
it, can skip the plan step, and their old top-ups' refunds and disputes still go through the webhook.

| Plan | Monthly USD before tax | Credits | Concurrent GPUs | Eligible GPUs |
| --- | ---: | ---: | ---: | --- |
| Creator | $19 | 400 | 1 | L4 |
| Pro | $49 | 1,200 | 2 | L4, L40S |
| Studio | $119 | 3,000 | 4 | L4, L40S, A10G, RTX PRO 6000 |

GPU rates per machine-hour are 60 credits for L4, 75 for A10G, 140 for L40S and 255 for RTX PRO 6000.
The meter includes boot and idle seconds. The same allowance covers Rendr audio. A new clip costs
5 credits per 600 characters of narration, 1 per 5 seconds of effects or 6 per 30 seconds of music,
rounded up per clip. The existing audio request limits still apply. Cached clips are free.
An account without a plan pays for the same clips from its prepaid balance, at $0.02 per credit.
The site uses 100 credits per 30-second Short as an illustration. Actual GPU time, retries and audio vary.

Run `rendr whoami --json` or use `account_status` before a job. Pick a listed GPU explicitly,
for example `--machine g6.xlarge` on Creator. For four simultaneous Blackwell machines, set
`vcpuQuota` to 32 in the client's config. Quotas apply across all projects and jobs. Availability depends on AWS.
The server enforces plan limits independently of the client. No overages or rollover. Existing prepaid dollars
remain separate while subscribed. They are available for new work after cancellation takes effect.
An upgrade charges the full price difference and adds the credit difference for the current period.

### Enabling checkout

1. Apply `supabase/migrations/20261215180000_subscriptions.sql` before releasing the GPU server and site.
   Leave sales disabled until the new meter is running. Keep old payment and webhook settings for outstanding checkouts.
2. In Dodo test mode, configure three monthly, fixed USD, tax-exclusive products at the prices above.
   Use quantity one, no trials, discounts, usage pricing or add-ons. In the customer portal enable billing management
   and cancellation at period end. Keep plan changes in Rendr so users confirm the amount first.
3. Set the three product IDs and server-only Dodo settings in `apps/site/.env.example` in the site environment.
   Use matching test credentials and a separate test database. Configure signed delivery to `/api/dodo/webhook` for
   `payment.succeeded`, subscription lifecycle events including `subscription.renewed`, `refund.succeeded` and dispute events.
   Keep the managed ElevenLabs key on the GPU server. Never put provider keys into the CLI or MCP.
4. Build and run the test site. Sign up as a new account, answer the question and complete a Creator checkout, replay the signed payment,
   upgrade to Pro, renew, cancel, and test failed payments, partial refunds and disputes. Verify one grant per payment
   in `subscription_payments` and metering in `credit_entries`. A browser redirect alone must never issue credits.
   Inspect any logged mismatch or conflicting second subscription against Dodo before resolving or refunding it.
5. Only after test-mode verification, configure matching live products, keys and webhook secret. Keep product mappings
   and webhooks active for existing accounts. Reconcile active subscriptions before retiring the meter or reverting migrations.

See the [Dodo subscription guide](https://docs.dodopayments.com/developer-resources/subscription-integration-guide)
and [plan changes](https://docs.dodopayments.com/developer-resources/subscription-upgrade-downgrade).
