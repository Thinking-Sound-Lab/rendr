# rendr

Build Blender scenes with Claude Code or Codex, then render them on cloud GPUs rented from rendr instead of the
local Mac. Customers have a rendr account and a prepaid US-dollar balance, never an AWS login: rendr's GPU server
(`packages/server`) does all their GPU work in rendr's own AWS account.

## Layout

- `packages/core`: shared logic used by every entry point. One folder per area under `src/`: `scene/`
  (inspection, pre-render checks, what to upload), `render/` (estimates and render jobs), `blender/`
  (running local Blender, packing scenes), `cloud/` (the GPU image and machines), `toolbox/` (the skills
  every agent in the app gets, in `~/.rendr/toolbox`: rendr's own, plus Remotion's and HyperFrames'
  downloaded at the commits in `SKILL_SOURCES`; move a commit only after reading what changed).
  - `blender/*.py` runs inside Blender (`blender -b ... --python`). `inspect_scene.py` prints the
    JSON described by `SceneReport` in `src/scene/report.ts`; change both together.
 - `cloud/render-job.sh` runs on each render job machine; the storage layout at its top is a contract
 with `src/render/jobs.ts`. `test/render/render-job.test.ts` runs its programs as machines on this computer,
 against a stand-in for the bucket; extend it before spending on AWS. A job starts as many of its machines as
 AWS has free, then writes `chunks.json`, splitting the frames among the ones it got; machines wait for it.
 - `src/project` is a cloud project: one `.blend` in the same storage (`projects/<id>/scene.blend`), built, previewed
 and rendered on one GPU machine (the configured `machine`), tagged with the project's id. The first step starts it;
 it stays on. Its startup script, `cloud/project-job.sh` (whose layout comment is the contract with `CloudProjects`),
 downloads and runs `cloud/project-machine.py`, which polls `project.json` for the next run whose `run.json` names it
 (`machineId`, from the instance metadata) and runs a fresh Blender for it on a copy of the scene it keeps on disk. The
 image's idle timer switches it off after its idle minutes without a step. A step goes to a machine that's on only if
 it's the configured type, has time left before its max hours (half of them for a render) and isn't about to idle off,
 judged by the limits the machine reports from its image (`machines/<id>.json`), not rendr's config; otherwise rendr
 starts another, and switches the old one off only once the new step holds the project. A machine that can't record how
 a run ended switches itself off. A run's files are written before `project.json` names it.
 `init --from` starts one from a .blend on the user's computer instead: `blender/scenes.ts` inspects it with local
 Blender (as `rendr render` does) and refuses one saved by a newer Blender than the cloud's; `project/scene-files.ts`
 plans every file it uses at its path from a top folder high enough for `//../` paths (never home or above it: files
 out there go under `outside/`, and `relink_scene.py` saves a copy of the scene pointing at them and at its own full
 paths). Its run (`from` in `run.json`, which machines skip) holds the project while rendr uploads, with status
 "uploading" for `FROM_LEASE_MS`, so no step starts on half a scene; a stopped call carries on from what it saved in
 `~/.rendr/projects/<id>/` without reading the scene again. `upload` sends more files, at paths relative to the scene's
 folder (`sceneDir` in `project.json`), refusing a file and a folder at one path, and `files` lists or removes them.
 Every file is listed in `files.json` (size, SHA-256) once it's in `files/`; unchanged ones aren't sent, and hashes
 are kept on this computer so they aren't read again. Uploads stop at a deadline on the injected clock, counted from
 the call, and carry on next call: `JobStorage.upload` with `resume` sends a big file in parts with SHA-256s and
 resumes from the parts S3 lists (a refused listing starts again; render jobs don't resume or list). Each step puts the
 project's files in its folder at their paths and the scene in `sceneDir`, fetching those whose SHA-256 changed or
 whose copy there changed, deleting removed ones and skipping a file where a folder must go; exec packs only what isn't
 a project file. Machines write what they notice (`rendr:` lines) to `runs/<run>/notes` as it happens and at the top of
 `stdout`. `test/project/project-files.test.ts`, `scene-files.test.ts` and `test/cloud/s3-upload.test.ts` cover them.
 Previews (`still`) and renders use `cloud/render-blender.py`, the render machines' Blender side. EC2 caps a startup
 script at 16 KB, so machines download these programs: rendr puts them in `projects/<id>/machine/` and
 `jobs/<id>/render-blender.py` before it starts a machine. `src/cloud/downloads.ts` brings frames, videos and previews
 down for both, skipping files already there by size and time. A status call (`rendr job`, `rendr project status`)
 stops downloading at its deadline, keeping a stopped download's `.part` for the next call to carry on from
 (`JobStorage.download`); a job or render isn't done until what the user gets is here. `exec` packs the files the script loaded into the scene, except the project's files. A step is refused
 while the latest run is not done: `#begin` checks that and names the new run in `project.json` with a conditional
 write (`JobStorage.writeIf`), so of two steps started at once one is refused. A run whose machine couldn't start is
 recorded as failed; one rendr is still starting counts as running for `LISTING_GRACE_MS`. `cancel` asks the machine to
 stop Blender (`runs/<run>/cancel`) and deletes the machine if it doesn't; `stop` deletes the machine. `init <id>`
 remakes the scene of a project whose init failed. Whether the scene exists is a list of `scene.blend`, not a download
 of it. `test/project/project-job.test.ts` runs the machine's program here with Cycles on the CPU in place of the GPU
 check, since background GPU rendering may not work on this computer. Model runs and LoRA training are GPU jobs
 (`jobs/tasks/<id>/`, `cloud/gpu-task.sh`); the image does not yet contain PyTorch, `/opt/rendr/model-runner` or
 `/opt/rendr/lora-train`, so `GPU_TASKS_ON_IMAGE` is empty and starting one is refused before anything is created
 (the MCP server leaves out `model_run` and `lora_train`).
 - When AWS can't start the configured GPU type (none free in any zone, or not offered in the region), the error
 says nothing was started and lists the other catalog types the region offers, with prices (`src/cloud/capacity.ts`,
 used by projects, render jobs and `gpu start`). The user picks one: `--machine <type>` on `rendr project`, `rendr
 render` and `rendr gpu start`, `machine` on the MCP tools. A project keeps the type it was last given (in
 `project.json`), so its next steps don't swap it back.
 - `src/cloud/one-machine.ts` is what render jobs, projects and GPU tasks share: `launchTarget` (image, zones,
 firewall, storage, checked before anything is recorded), `startMachine` (a machine with its backstop alarm, or
 none), and `machineOutcome` (done or failed, from what a machine wrote). List the machines before reading a
 status: a machine writes its last status before it switches off.
  - Estimates use frame times measured by an earlier render of the same scene and settings: each machine records
    when it wrote each frame (`chunks/<n>.times`), and `RenderJobs.follow` keeps them in `~/.rendr/render-times.json`
    (`render/times.ts`). Until then an estimate is a range guessed from the engine and frame size, and
    `rendr render --test` times the scene with a few frames on one machine.
  - `cloud/bootstrap.sh` runs once on the machine that becomes the GPU image. Its `{{VALUES}}` and console markers are a
    contract with `src/cloud/bootstrap.ts`; change both together. EC2 caps it at 16 KB.
  - `src/cloud` is cloud-neutral: services (`gpu-service.ts`, `setup.ts`) depend only on the interfaces
    in `machine.ts` and `setup.ts`. AWS implements them in `cloud/aws/` (exported as `@rendr/core/aws`, for the GPU
    server only), and `cloud/rendr/` implements them over rendr's GPU server. `factory.ts` wires them:
    `createGpu(config)` gives every client (CLI, MCP, app) the services over the server, signed in with the rendr key
    (`GpuApi`, `cloud/rendr/protocol.ts` for the routes); `createAdminGpu` gives rendr's admin `GpuSetup` on rendr's AWS
    profile (`rendr gpu setup`/`remove`), the only client-side AWS left. The server answers errors as `{error, code}`
    and the client rebuilds the CloudError from the code, so the services react to "no-capacity" or "quota" as before.
  - Each customer's files are under their own folder: `projects/<uid>/…`, `jobs/<uid>/…` (`cloud/scope.ts`; the top
    folder stays first so the bucket's lifecycle prefixes still match). Clients and machine programs use keys without
    the uid. File bodies go straight to S3 with requests the server presigned (`cloud/upload.ts` is the part logic both
    S3 and the server's storage share, resume included). `JobStorage.prepare` on the server answers the storage proxy's
    address, `http://127.0.0.1:8091`: every machine runs `cloud/storage-proxy.py` (installed by `bootstrap.sh`), which
    signs its programs' plain HTTP with credentials the server gives that one machine for its customer's folders only
    (`cloud/storage-proxy.ts` holds the contract and the preamble the server puts at the top of every startup script).
    Without credentials it answers 503, never 403, which programs would read as "not there yet".
- `packages/core/src/account`: signing the rendr command in to rendr's server, as `gh auth login` does. `rendr login`
  makes an API key of its own, starts a sign-in (`DeviceLogins`) with only the key's SHA-256, and opens its approval
  page; the person approves its code on the website, and the command's poll hears that its key works now, which it
  keeps in `~/.rendr/credentials.json` (0600). No answer carries a secret, so one lost on the way (a poll stopped at
  the deadline) is asked for again. One click approves only from the network the sign-in came from (an IPv4 address or
  an IPv6 /64, `networkOf`); from any other, the person types the code their own command shows. That stops a click on
  a link someone sent, not a person talked into typing that someone's code or someone on their network, so the page
  warns them. A network starts at most `SIGN_INS_PER_ADDRESS` at a time, counted and added in one step (Postgres's
  `add_device_login`). The server keeps only SHA-256s of keys and device codes, in an `AccountStore`. Only rendr's own
  401s (`code: "sign-in"`) make the command forget its key; one from a proxy in front of the site doesn't. `routes.ts` is the server's side of the HTTP calls in
  `api.ts` and `client.ts` the command's, so `test/account/` runs both against a store in memory. Balances are US
  dollars in micros (`money.ts`). `RendrConfig.apiUrl` is the server: `RENDR_API_URL`, else what the build set, else
  `http://localhost:3000`; it must be https, except on localhost (`web-address.ts`). Each call sends the command's version (`rendr-version`) and each answer names the newest
  one published (`rendr-latest`, the downloads' `cli/latest`), so the command says "Run `rendr update`". The server
  refuses commands older than `OLDEST_SUPPORTED_CLI` (`versions.ts`): raise it in any change that breaks older ones.
  `/api/version`, which `rendr update` asks, is never refused. `rendr update` runs the website's installer in a session
  of its own (`~/.rendr/update/`), so it carries on past the command's 90 s wait or an agent stopping it; a later
  `rendr update` waits for it and says how it went. Any installed version newer than the old one counts as updated.
- Money (`packages/core/src/account`): balances change only through one-transaction Postgres functions that write
  the ledger (`balance_entries`, each with a unique `ref`, so an event delivered twice counts once) and the balance
  together (`supabase/migrations/*_balance.sql`, `*_machines.sql`). `top-ups.ts` is Dodo-free: the website turns Dodo's
  webhooks into `PaymentEvent`s; only a webhook adds money, never the redirect back from checkout; a payment must match
  its top-up's checkout (asked of Dodo), currency (USD, which checkouts are fixed to) and amount before tax. Refunds
  and disputes take back at most what was added, and nothing from a top-up that added nothing (a mismatched payment,
  refunded to settle it). One for a payment not recorded yet, made through one of rendr's checkouts, answers 500 so
  Dodo delivers it again after the payment; a dispute won before it opened settles its take at $0
  (`*_dispute_order.sql`).
  Audio is rendr's own ElevenLabs account, charged to the customer per new clip before it's generated (`charge_audio`):
  a plan's credits, or prepaid dollars at `AUDIO_CREDIT_MICROS` a credit without one; a clip that fails is refunded.
  `audioRates` gives an account's prices in the units it pays in, and quotes never mix credits and dollars.
  `MIN_BALANCE_TO_START_MICROS` ($10) is what a machine needs to start, decided on the server
  (`/api/me`'s `canStart`, the GPU server's checks). `supabase-store.ts` is the one Supabase store, for the website and
  the GPU server; the money functions are tested against the real migrations in PGlite
  (`test/account/supabase-sql.test.ts`), and `MemoryAccountStore` keeps the same one-step rules.
- Analytics (`packages/core/src/analytics`, `@rendr/core/analytics`): product events sent to PostHog from rendr's servers,
  keyed by the account id (off without `POSTHOG_API_KEY`). Website visits are the one browser script
  (`apps/site/components/site-analytics.tsx`): page views only, through the site's `/ingest` rewrite, in PostHog's
  cookieless mode (the project's cookieless setting must stay on, or PostHog drops them), addresses cut to origin and path
  (`lib/analytics.ts`). The website sends sign-ups
  and sign-ins (`app/auth/callback`), where people heard of rendr (`welcome/actions.ts`), `rendr login` approvals,
  remote MCP connections, checkouts, subscription payments and status changes, and top-ups (`lib/posthog.ts`); the GPU server sends `client active` (once an hour per surface
  and agent), machines started and stopped, audio and remote MCP tool calls (`server/src/usage.ts`). Clients name
  themselves in the `rendr-client` header (`<surface>; agent=<agent>`, `analytics/agent.ts`): the agent comes from the
  MCP handshake's client name or the environment agents set (`CLAUDECODE`, `CODEX_*`). Event names are `EVENTS`; keep
  them stable, since PostHog's insights use them, and keep the privacy page's list in step. Events that could repeat
  (a retried start, a redelivered webhook) carry `eventId(...)`, so PostHog keeps one. Sending never throws. `.mcp.json`
  connects agents in this repo to PostHog's MCP server to read the numbers.
- `packages/server`: rendr's GPU server (ECS Fargate, `packages/infra`), the one place customers' GPU work touches
  AWS. `createGpuServer` is a `(Request) => Response` handler, so tests drive it in-process
  (`test/end-to-end.test.ts` runs core's real services through it). It authenticates rendr keys (cached 30 s), limits
  each key to bursts of 300 requests and 100 a second (a client told "busy" waits and retries, `GpuApi`), scopes every
  key and machine to the customer (`rendr:user` tag; another customer's machine is "not found"), and checks each start
  whatever the client sends: a catalog type, a startup script with its `#!` line under 16 KB, rendr's newest ready image
  at `IMAGE_VERSION` or newer (the image's `rendr:image-version` tag; machines rely on what it installs) and
  firewall, one of its subnets and that subnet's S3 gateway endpoint (made if missing, checked every few minutes),
  $10 or more and room under the customer's vCPU cap (`MAX_VCPUS_PER_CUSTOMER`, which clients plan renders with),
  reserved in one step (`reserve_machine`) with the client's launch id, which is also EC2's ClientToken, so a retry
  gets the same machine. Machine tokens are an HMAC of the launch id (`machine-tokens.ts`), so a retried launch sends
  EC2 identical user data. The meter (`meter.ts`, every minute in each task) charges every machine's whole life by the
  second at its starting price, only forward (`charge_machine`), never time it didn't see, adopts machines with no row
  (one adopted by the other task a moment ago keeps running; one whose row ended, whose customer is gone or whose type
  isn't in the catalog is switched off), and switches machines off when their customer's balance runs out or past max
  hours (on-machine limits are customer-controlled: their code runs as root). Each machine's step stands alone, so one
  that fails is logged and the rest are still metered. Everything stored counts against the customer's quota, checked
  and counted in one step (`reserve_storage`) before it's stored: an upload in parts counts its whole size when it
  starts (`uploads` table) and its parts are signed only for that size; a whole-file upload (16 MB at most) is recorded
  there too and counts until its file is there or its address runs out; a recount (hourly, and before refusing) lists
  their folders plus the uploads under way. A machine rendr recorded starting can be deleted before EC2 lists it. Uploading needs a balance above $0; records are written whatever the
  balance, so a customer at $0 can still stop and cancel. Downloads count against a daily allowance from where they
  carry on, signed for that range and for two minutes. What machines write through their proxies isn't counted until
  a recount. `pnpm server:build` bundles it with esbuild (Node won't strip types in `node_modules`).
- `packages/infra`: the AWS CDK stack for the server: the data bucket `rendr-data-<account>-<region>` (its policy and
  lifecycle live only here; the server can't change them, so no old rendr build can reopen them), the machine-storage
  role (scoped by the session tag `rendr-user` and to rendr's VPC), the Fargate service and its load balancer, and the
  two secrets. See its README; deploying costs money, so ask first.
- `apps/site`: rendr's website (Next.js on Vercel), which is also the API the command calls (`app/api/`, thin
  wrappers over `core/src/account/routes.ts`). People sign in or create an account with Google through Supabase Auth.
  `middleware.ts` refreshes the session and guards `/dashboard`, `/welcome` and `/device`. Before the dashboard, a
  person is onboarded (`lib/onboarding.ts`, which the dashboard redirects by): `/welcome` asks where they heard of rendr
  (one chip of core's `HEARD_FROM`, kept in `accounts.heard_from`), then `/welcome/plan` is the paywall, skipped by an
  account with a plan or a prepaid balance from before plans. Monthly plans, and the five skills together once, are all rendr sells: top-ups aren't sold any
  more, though the webhook still settles old ones' refunds and disputes. Dodo's checkout sends people back there to wait for
  the webhook that adds the plan, then on to the dashboard. Signing a device in or out needs a plan too: approving on
  `/device` or `/oauth/authorize` (denying never waits) and the dashboard's Devices (and their actions) send an account
  that isn't onboarded through it, with their address as `next`, which both steps carry and which onboarding ends at
  (a cookie keeps the paywall's latest choice, since a checkout reused within 15 minutes returns to its first address). Every
  public page is one frame (`components/app/shell.tsx`): a header with Skills (a menu of them),
  Pricing and Learn (a menu of every blog post) and nothing else, a search box and the way in, on a dark page, with the site's links at its foot, the
  pages in no menu among them. It's laid out like a skills library, in rendr's own logo, orange and films. Every page, the signed-in ones and the windows they open are the same dark (`--page` in `app/globals.css`, which names every color; use those names). Pages are flat: solid colors and thin borders, no blur,
  and icons from `components/icons.tsx` (Phosphor's). The one soft thing is the agent's window (`demo.tsx`), which has a light glow and
  fades into the page. The home page is the landing page (`landing.tsx`): a title
  over two rows of drawings that slide past each other (`tiles.tsx`; `node scripts/tiles.ts` draws them, rendr's own), the ways on, a card for each output
  and one for each skill. `/skills` is the library (`library.tsx`, over `skills.ts`): the five skills and one filter, by output (`OUTPUTS`: 3D animation,
  Stickman and Video; `/skills?output=video` picks one), with counts that are real, and search as people type (`lib/library-search.ts`, which the header's box shares and
  `/skills?q=` opens). Only skills go in it: no films, no cloud GPUs, no other filter. Never show a made-up count, rating or creator there. A new skill is an entry in `skills.ts` (with `updated`, the day its files last changed, set again whenever they do), its pictures in `galleries.ts` and its page. A skill's page
  (`skill-page.tsx`) shows what it makes (`gallery.tsx`: one large picture on a blurred copy of itself, the one blur on the site, over small ones that change it) beside a card with its name, the price of all five,
  the ways to buy, subscribe, install and download, and what it's good for, then its parts and questions. The video
  skills edit a talking-head video the person films, never animation: their pictures are edits made with their own tools of a drawn silhouette, not of
  a film's character, and `video-skill-page.tsx` fills in what their three pages share. "Connect your agent" opens the Get connected window (`connect.tsx`), where people pick
  their agent (Claude, ChatGPT or Cursor: the pages about connecting rendr leave Codex out on purpose, and only the skills' cards and pages, for agents that run
  commands, and the blog name it; `lib/agents.ts` holds each way's link or command, and
  offers only agents whose sign-in address is on the list in core's `mcp-oauth.ts`). `components/app/films.ts` lists every film, which the product pages show: a new one is an entry there plus its video, a
  silent loop, a still and, for a Short, one more shot either side of it (`<name>-before-still.webp`, `<name>-after-still.webp`, which fill its wide card) in `public/renders/`, made on rendr, without other people's characters or swearing. The signed-in pages
  (`app/(account)/`) look the same. The dashboard is that frame with its own menus and the credits left and account menu
  (`dashboard/account-menu.tsx`) at the header's end. Its pages are one file each (`?tab=`), with no greeting,
  captions or lines of explanation: `skills.tsx`, the first, is the library, `mcp.tsx` connects an agent (`McpHero`, which shows a film being made in it) and has the setup prompt for the skills that run on the person's computer, `gpu.tsx` is the GPU page's with the plan's GPUs and the prompt that sets up the rendr command (`lib/prompt.ts`: `/install`,
  which downloads a build from `RENDR_DOWNLOAD_URL`, then `rendr login` and `rendr guide`), and `billing.tsx` and `devices.tsx`. The GPU page
  is in the account menu, not the header. The
  paywall is the frame without its menus, with `/pricing`'s cards, and sign-in, `/welcome` and approving a sign-in are one column
  beside a film (`auth-shell.tsx`). The public pages are built ahead, so they learn in the browser whether to offer the
  dashboard in place of signing in, from the name of Supabase's session cookie (`lib/signed-in.ts`): a hint, never a check. `/product` and
  its other pages are built from `components/app/page.tsx` and `product-page.tsx`, the blog and the legal pages (`components/legal.tsx`) from
  `posts.tsx` and `reading.module.css`, and `app/globals.css` holds the colors and what every page starts from. The logo is a mascot, Blender's default
  cube with a face (`components/mark-svg.ts`, the one drawing behind `Mark`, `app/icon.svg` and `public/logo*.svg`). The tables
  are in `supabase/migrations/`; only the server reaches them, with the secret key (`lib/accounts.ts`), and the
  browser gets no grants. Links that leave the site use `RENDR_SITE_URL` (or Vercel's own address), never the
  request's Host, and the visitor's address is read only from Vercel's headers (`lib/site.ts`). After sign-in,
  `safeNext` keeps people on the site. Plans: the paywall and Billing start a Dodo checkout (`lib/subscriptions.ts`),
  and `app/api/dodo/webhook` applies Dodo's signed webhooks (`lib/dodo-events.ts`), old top-ups' included (`lib/dodo.ts`). Error codes, never messages, go in
  the dashboard's address. The public pages are the home page, `/skills`, `/product` with a page per use
  (`3d-animation-skill`, `stickman-skill`, `cobalt-reels`, `crimson-studio-reels`, `cutalike`, `blender-cloud-rendering`, `faceless-videos`, `blender-mcp`), `/pricing` and `/blog`, each aimed at one search (the home page at
  agent skills for video, `faceless-videos` at "faceless videos"). `lib/pages.ts`
  lists them all but the home page, and the links at each page's foot, the sitemap, `/llms.txt`, metadata and share images
  (`app/og/[name]`, drawn by `components/share-card.tsx`) read it, so a new page is an entry there plus its `page.tsx`; `lib/seo.ts` makes their metadata and JSON-LD, which must say only what the
  page shows. Give every page `pageMetadata`'s whole `openGraph`: a page that sets its own loses the one it would inherit,
  image included. A blog post is one Markdown file in
  `content/blog/`, read while the site is built (`lib/blog.ts` describes its header), which puts it on `/blog`, in the
  sitemap, `/feed.xml` and `/llms.txt`. One with `layout: guide` is a step-by-step guide in one column, with prompts to copy and the
  pictures and clips each step made (`components/app/guide.tsx`, whose top says how its Markdown is written), which are in
  `public/blog/<its address>/`. `test/pages.test.ts` checks titles, descriptions, links, covers and guides' files. The home page and `/pricing`, which show prices,
  are built once per currency (`app/home/[currency]`), and `middleware.ts` serves each visitor theirs at `/` and
  `/pricing` (`lib/currency.ts`). GPU rates come from core's `GPU_CREDITS` (`GPU_RATES` in `components/prices.tsx`); the Terms say the
  pricing page shows them, so keep them there. Every picture is a render made on rendr or drawn by its skills or scripts, or made from one
  (`public/renders/`, named in `components/renders.ts` and `components/app/films.ts`; `public/art/`, `public/blog/`), and videos stay still for people
  who ask for less motion. One button in the window's corner (`LoopSwitch` in `components/app/loop.tsx`) stops every silent loop on a page and the landing page's rows, so play loops only with `SilentLoop` and ask `useMoving` before anything slides by itself. The graphics cards on the GPU rates (`public/art/gpu-*`, found by `components/app/gpus.ts`) are
  models of the real ones, without NVIDIA's logo, which `apps/site/scripts/gpu-cards.py` builds and films in Blender, on black, which the page blends away: a GPU
  added to the catalog needs a card there. Don't offer model runs or LoRA training until `GPU_TASKS_ON_IMAGE` lists them. `apps/site/.env.example` lists
  the settings; `apps/site/test` runs with `pnpm test`. The Vercel project `rendr` builds `apps/site` from the repo
  root (root directory `apps/site`, install `pnpm install --frozen-lockfile --filter @rendr/site...`, so the desktop
  app's packages aren't installed). Vercel builds previews of other branches; `main` is deployed by the release
  workflow (`apps/site/vercel.json` turns Vercel's own deploys of it off), and the footer shows the release.
- `packages/cli`: the `rendr` command, one file per command in `src/commands/`. Agents run it as a plain
  command, guided by `skill/SKILL.md` (keep it in step with the commands). `skills/rendr-animation` asks first
  whose voice the film uses and where Blender runs. Rendr's narrator and cloud are the default. The user's own
  recording is timed on their computer (`scripts/align-voice.py`). Their own Blender runs each step as a project machine
  would: fresh, headless, with factory settings and scripts off (`scripts/local-blender.py`,
  `references/local-blender.md`). The skill's Blender scripts run on both, so they must work on a user's older Blender
  as well as the cloud's. `skills/stickman` (`/stickman`) makes one format of story Short, without Blender or a cloud GPU: its
  `kit/` (three.js, vendored in `kit/vendor`, and people, moves, props, places, light and camera built on it) draws the film
  in the browser already on the user's computer. `scripts/film.py` serves the kit and the film's folder on 127.0.0.1, opens
  that browser headless with an empty profile and collects the frames; it uses only Python's own library.
  `scripts/desk.py` serves the director's desk (`studio/`, plain files without a build) on 127.0.0.1, where people direct a film
  by dragging and commenting. It opens films made with `directed` (`kit/direct.js`), a list of shots, and writes only
  `direction.json` beside them, which `film.py` reads too, so the desk and the finished film show the same pictures.
  `scripts/sound.py` composes a tune and mixes. Its scripts call the rendr command for the voice and music, priced from
  `whoami --json` in the account's own units; `references/own-computer.md` covers people who use their own. `example/` is a film
  to copy from; what it makes goes to `example/build/`, which is ignored by git and left out of every build. CI has no
  graphics card, so after changing the kit, draw the example and look at it (`film.py draft`, `film.py sheet`).
  The skill works on the user's files, so the remote MCP server doesn't offer it. `skills/cobalt-reels`, `skills/crimson-studio-reels` and
  `skills/cutalike` edit a talking-head video the user filmed, on their own computer (macOS or Linux), with FFmpeg and free packages they agree to
  install: no Blender, GPU or credits. Cutalike keeps a new export in `build/new` until its `check.py` has passed it, so the last approved one is never lost to a bad render. They ship no speech, matting or GSAP files (their licences or sizes don't allow it), take only music
  the user has the rights to, and hold nobody's own paths or accounts (`test/video-skills.test.ts`). A new skill goes in `scripts/link.ts`, `scripts/install.sh` and the desktop app's toolbox. `pnpm cli:link`
  (`scripts/link.ts`) links the command into `~/.local/bin` and the skills into Claude Code and Codex.
  Commands never prompt, take `--json` (result on stdout, progress on stderr), and exit 0 done, 1 failed,
  2 wrong usage. Waits stop at 90 s, before agents' shell tools give up; longer work takes `--no-wait`.
  `pnpm cli:build` (`scripts/build.ts`) bundles the CLI with esbuild into one archive per system with its
  own Node, plus `scripts/install.sh` as its `install`. The bundle keeps core's layout (`lib/` beside
  `blender/` and `cloud/`), so `coreDir()` works unchanged; ship any new runtime file the same way.
  `RENDR_API_URL=https://<site> pnpm cli:build --all` builds a release that signs in to the website, and
  `pnpm cli:release` (`scripts/release.ts`, over `cloud/aws/s3-downloads.ts`) publishes it where `/install` gets it:
  `cli/<version>/` (never changed once published) and then `cli/latest`. The systems it's built for are core's
  `CLI_TARGETS` (`account/targets.ts`), which the build, the release and the website's installer share.
- The skills on their own: all five sold together for $15 once (`apps/site/lib/skill.ts`), to use with any agent on the buyer's own
  computer, without a plan. Every Buy button leads through onboarding (`BUY_SKILL`): sign in, say where they heard
  of rendr, then the paywall, which sells them beside the plans (but not to someone approving a sign-in, which takes a plan), so
  every sale has an account and its email. Say "all five for $15", never $15 on one skill alone. `pnpm skill:build` (`packages/cli/scripts/animation-skill.ts`) makes
  `dist/rendr-skills.zip`, which holds `rendr-3d-animation`, from its own files in `packages/cli/animation-skill`
  (`SKILL.md`, `references/rendr.md`, and the zip's `README.md`) and the rendr-animation skill's guides and scripts, and
  `stickman`, `cobalt-reels`, `crimson-studio-reels` and `cutalike`, the same folders the command ships. `apps/site/test/app-pages.test.ts` checks that it holds
  every skill in the library, so a new skill goes in both. The first one's `SKILL.md` asks who provides the voiceover
  and where Blender runs; `references/rendr.md` sends anyone who picks rendr's to subscribe, then hands over to
  `rendr guide animation`. Keep `animation-skill`'s own files out of `packages/cli/skill` and `skills`, which the free command ships. Dodo
  delivers it: one product (`DODO_SKILL_PRODUCT_ID`) with the zip as a Digital Files entitlement, emailed to the buyer.
  Buyers get no updates, and subscribers do (the rendr command's own skills, through `rendr update`). To sell a changed
  skill, keep the product and `DODO_SKILL_PRODUCT_ID`: make a new Digital Files entitlement with the new zip, under the same name
  (`rendr-skills.zip`, which is how `skillAccess` finds it), and attach it to the product in place of the old one. Never remove a
  file from an entitlement someone has bought: Dodo deletes it for past buyers too, whatever its guide says (seen on
  2026-12-30), and it can't be put back. Orders stay in Dodo: the webhook only
  sends `skill bought` to PostHog (`skillSale`). The paywall, checkout action and `/product/3d-animation-skill/thanks`
  check Dodo for the signed-in account's own payment and Digital Files grant (`skillAccess`). The static pricing and skills'
  pages ask `/api/skill` which action to show. A standalone purchase keeps its download even after the buyer subscribes.
  `/dashboard/skill` checks again for a fresh download of the version bought, and sends someone who has the skills through a plan to its setup steps. No skill purchase unlocks a plan or cloud access.
- `packages/mcp`: MCP server (stdio) exposing rendr to Claude Code and Codex as tools, in `src/tools/`. `src/remote.ts`
  is the one people connect by URL (`/mcp` on the GPU server): tools only for the cloud, since it can't see their files,
  and the rendr-animation and rendr-gpu skills as MCP prompts and through `rendr_guide`, since a connection brings no
  skill files.
- `apps/desktop`: Electron app (electron-vite, React, react-markdown).
  - `src/main/chat`: the chat backends. `claude.ts` drives Claude through the Claude Agent SDK,
    `codex.ts` drives `codex app-server` (newline-delimited JSON-RPC over stdio), and `manager.ts`
    routes each chat to one of them. Both convert their events into the `ChatItem`/`ChatEvent`
    shapes in `src/shared/api.ts`, so the UI never sees provider-specific events. Both get the toolbox's
    skills and `instructions.ts`, which says, among other things, that Blender animations render in the cloud,
    not on the Mac, unless the user chose their own computer for a rendr-animation film (Remotion and HyperFrames
    render on the Mac for now).
    - `accounts.ts`: each agent's accounts, as T3 Code has them. Beyond the usual sign-in, an account keeps
      its sign-in in its own folder in `~/.rendr/accounts` (`CLAUDE_CONFIG_DIR`, `CODEX_HOME`), and the
      manager runs one backend per account. A Codex account's folder links everything in `~/.codex` but
      `auth.json`, and a Claude account's `projects` folder (its conversations) links to `~/.claude`'s, so
      a chat can move between an agent's accounts. Codex signs in from the app (ChatGPT in the
      browser, through app-server); Claude's login runs in Terminal, since rendr may not offer claude.ai login.
    - `history.ts`: chats saved between launches, one JSON file each in the app's data folder; a saved chat
      continues its agent's own conversation (Claude's `resume`, Codex's `thread/resume`). Deleting a chat
      removes only rendr's copy.
    - `uploads.ts`: attachments are copied into the project's `uploads/` folder; images also go to the
      agent as images.
  - `src/main/index.ts` is the composition root: it builds the agents and registers the IPC handlers in
    `src/main/ipc/` (one file per area).
  - `src/preload`: the only bridge to the window, exposed as `window.rendr` (typed in `src/shared/api.ts`).
  - `src/renderer/src`: the UI. `components/` by area, `hooks/` for data that refreshes itself,
    `state/chat.ts` (a reducer over `ChatEvent`s). The sidebar groups chats by project folder; the
    composer's model menu picks the account, model and effort, beside the plan's usage limits, and its
    approvals button picks Ask first or Auto (Claude's auto mode, Codex's auto review). A message sent while the
    agent works steers it or queues, as Settings says (⌘ does the other): a steer joins the reply under way
    (Claude at priority `next`, its `command_lifecycle` messages telling when it takes one up; Codex's
    `turn/steer`), and the queue, kept in the window, sends one message as each reply ends. Settings opens as a
    dialog from the sidebar's footer: Agents lists accounts and adds them with a three-step wizard, Chat holds
    the follow-up behavior. The thread folds the steps between two messages into one line (`lib/steps.ts`),
    with the pictures they looked at or made beneath it (Claude's Read of an image, Codex's `imageView` and
    generated images). The window gets those over `rendr-image:`, which serves only paths an agent's step
    named (`main/viewed-images.ts`), nothing else on disk. The right panel shows the environment, how full the
    chat's context is, the cloud GPU, the agent's background tasks (Claude's; Codex doesn't list its own) and
    the chat's outputs: media and `.blend` files changed in the project since the chat began (`main/outputs.ts`).

Put features in `core` and keep the CLI, MCP server and desktop app as thin wrappers over it, so they
stay in step.

## Product rules

- rendr is a paid product, positioned first as a library of five agent skills for video (3D animation, stickman stories, and three that edit talking-head videos), and second as
  cloud rendering for AI agents. The home page leads with the skills and what they make; plans and prices are the same monthly ones, which include every
  skill and the credits for GPUs and audio. Group the skills only by output (3D animation, Stickman, Video), and give Blender rendering its own page, not a place in the header or among the skills. Never promise views, income or YouTube's approval. Nothing runs Unreal Engine yet (the GPU image installs only
  Blender), so every mention of it says "coming soon" until it does. Customers bring their own Claude and Codex accounts;
  rendr never stores their credentials.
  - Claude runs through the Agent SDK on the user's existing Claude Code login and settings. This is a
    deliberate product decision: Anthropic's docs say third-party products may not offer claude.ai login
    "unless previously approved", so keep API-key auth working as a drop-in fallback.
  - Codex runs through `codex app-server` on the user's `codex login`. Offer only models from `model/list`.
- Anthropic's branding rules for Agent SDK products: call it "Claude" (never "Claude Code") and keep
  rendr's own look rather than imitating an Anthropic app.
- News by email (new features, offers) goes out through Resend, from support@thinkingsoundlab.com, as a broadcast with Resend's unsubscribe
  link. Give Resend only email addresses, and add new accounts without touching anyone who unsubscribed. Broadcasts stop while the Resend
  account, which rendr shares with older products, is over its plan's contact limit. The first news (2026-12-30) therefore went out as
  single emails whose link writes to support@: Resend doesn't check single emails against who has unsubscribed, so before any news, leave
  out everyone who asked there to stop, and mark them unsubscribed in Resend. Show the user the text and the number of people, and send
  only once they say so.
- Prices: each catalog machine has `onDemandUsdPerHour` (what AWS charges rendr) and `usdPerHour` (what the customer
  pays; every price a customer sees, and what the meter charges). A machine is charged for its whole life, boot and
  idle included. Top-ups are $10 to $1,000, through Dodo (merchant of record), with tax added at checkout.
- Monthly plans are in US dollars, except in India, where they're in rupees for fewer credits (`PRICES` in
  `account/subscriptions.ts`, the same as `plan_price` in `*_rupee_plans.sql`; margins in `docs/india-pricing.md`).
  Each plan is one Dodo product with a localized price for India (pricing mode `by_country`, set from `PRICES` by
  `pnpm --filter @rendr/site dodo:india`), and Dodo picks the currency from the checkout's billing address (Adaptive
  Currency stays off, so nothing is converted). The website shows rupees, on the home page, `/pricing` and the dashboard, only to visitors Vercel places
  in India (`visitorCurrency`), and credits a payment only at a price it sells: dollars, or rupees with an Indian billing address
  and, if by card, an Indian card. A subscription keeps its first payment's currency for renewals and upgrades.
- The window stays sandboxed (`contextIsolation`, `sandbox`, no `nodeIntegration`). Add new abilities as
  narrow, validated IPC calls in `shared/api.ts`, never by exposing Node to the window.

## Conventions

- Node 24 runs the TypeScript directly (type stripping). There's no build step, so use only erasable
  syntax: no `enum`, `namespace`, or constructor parameter properties. `tsc` only type-checks.
- Import local files with their `.ts` extension; import other packages by name (`@rendr/core`).
- Inspect `.blend` files with `--factory-startup --disable-autoexec`, so add-ons and scripts saved in a
  scene never run during a check.
- Code that talks to a cloud gets its clients and clock through its constructor, so tests swap in the
  fakes in `packages/core/test/cloud/fakes.ts` and never call AWS.
- Errors the user can act on are `CloudError`s whose message says what to do. The CLI, MCP tools and app
  show them as is.

## Releases

Every merge to `main` is released (`.github/workflows/release.yml`; `packages/infra/README.md`, "Releases from
GitHub"; merges that land while one releases go out together in the next, and only `main`'s tip is ever released):
the checks run again, then the next version is tagged `vX.Y.Z` (the newest tag's patch raised, or
`packages/cli/package.json`'s version when that's higher: raise a minor or major there), the database migrations are
applied, the GPU image is checked (never built: that's `rendr gpu setup --update --yes`, by hand), and the GPU server, the
website and the rendr command are deployed at that version, then a GitHub release is published. Pull requests run
`.github/workflows/checks.yml` (type check, tests, the server's, site's and stacks' builds), which `main` requires. Raise
`OLDEST_SUPPORTED_CLI` by hand in a change that breaks older commands.

## Commands

```bash
pnpm rendr check <file.blend>   # inspect a scene (`rendr ...` once `pnpm cli:link` has run)
pnpm rendr render <file.blend>  # plan a cloud render; --yes renders (costs money), `rendr job <id>` follows
pnpm rendr gpu status           # also: start, stop; admin only: setup [--update] [--yes], remove [--yes]
pnpm typecheck
pnpm test                       # Blender integration tests skip if Blender isn't installed
pnpm mcp                        # run the MCP server on stdio
pnpm desktop                    # run the desktop app with hot reload
pnpm desktop:smoke              # build the app and run its headless self-test
pnpm site                       # the website and API on localhost:3000 (needs apps/site/.env.local)
pnpm server                     # the GPU server on localhost:8080 (needs its settings: packages/server/src/settings.ts)
pnpm server:build               # bundle it into packages/server/dist for its container
pnpm infra:synth                # the CDK stack; infra:diff, infra:deploy (creates AWS resources: ask first)
pnpm skill:build                # the skills rendr sells, as dist/rendr-skills.zip
pnpm cli:release                # what publishing dist/ for the website's installer would do; --yes publishes
```

The desktop self-test checks that the window loads, that the GPU status call answers (through the GPU
server, changing nothing), and that Claude and Codex are signed in, without sending anything.
`RENDR_SMOKE_CHAT=claude|codex` also types "Reply with just: OK" into the chat box (cheapest model) and
waits for the reply, which uses a little of the user's quota. `RENDR_SMOKE_SCREENSHOTS=<dir>` saves
screenshots.

Per-user settings live in `~/.rendr/config.json` (see `RendrConfig` in `packages/core/src/config.ts`). `apiUrl` is
the website and `gpuUrl` the GPU server (`RENDR_API_URL`, `RENDR_GPU_URL`; a release bakes both in: `RENDR_API_URL=…
RENDR_GPU_URL=… pnpm cli:build`). `awsProfile` (`RENDR_AWS_PROFILE`) is for rendr's admin only, for
`rendr gpu setup`/`remove`. Set
`RENDR_BLENDER` to use a Blender other than `/Applications/Blender.app`.

## Cloud safety

Everything customers do in the cloud runs in rendr's AWS account through the GPU server, and costs rendr money until
the meter charges it. Anything that creates AWS resources costs money or changes the account: ask before running it
(`pnpm infra:deploy`, `rendr gpu setup --yes`, anything on real AWS), and make every machine shut itself down when its
work ends.

- A customer's machine starts only on the server, with a balance of $10 or more and room under their vCPU cap, from
  rendr's image, in rendr's default VPC behind a security group that lets nothing in. It switches itself off after
  `idleStopMinutes` without work and after `maxRunHours`; a CloudWatch alarm (made by the server) deletes it if that
  fails; and the server's meter switches it off when its customer's balance runs out or past max hours plus 15 minutes,
  since a customer's code runs as root and can keep the machine's own timer from firing.
- Machines reach S3 only through their storage proxy, signed with credentials for their own customer's folders that
  work only from rendr's VPC. The data bucket (made by `packages/infra`) has no unsigned or VPC-wide access, and the
  server can't change its policy or lifecycle. The old bucket `rendr-<account>-<region>`, which let any machine in
  without signing, isn't used any more; empty it once the server is live.
- rendr keeps one thing between renders: its image (an AMI). `rendr gpu setup` (admin, on rendr's AWS profile) makes
  it: a setup machine runs `bootstrap.sh` and switches itself off, rendr saves its disk as the image, then deletes the
  machine. `--update` makes a new image beside the ready one; machines start from the newest ready image whose
  `rendr:image-version` is `IMAGE_VERSION` or newer (raise it when machines need something new from `bootstrap.sh`;
  setup then calls an older image outdated), and older ones are deleted only once the new one is ready. `rendr gpu
  remove` refuses while customers' machines are on, and never lists or deletes a machine tagged `rendr:user`.
- `rendr gpu setup` without `--yes` only reads, plus an EC2 dry run, and prints what it would create. Every setup step
  is recorded in AWS (the machine's `rendr:setup` tag, the image's state), so `GpuSetup.follow` can stop and resume at
  any point (`rendr gpu setup` again).
- `pnpm cli:release` without `--yes` only reads. With it, it creates on first use a bucket
  `rendr-downloads-<account>-<region>`, the one public thing rendr makes: anyone may read `cli/*` (the rendr
  command's builds), over HTTPS, and nothing else. Every bucket rendr makes blocks public access before it's tagged
  (`createBucket`); the downloads bucket is opened for its policy only after.
- rendr only touches resources tagged `rendr:role`; customers' machines also carry `rendr:user` and `rendr:launch`.
- Agents may check and stop machines freely, but starting one spends the customer's balance, so they ask the user
  first. Through the CLI, the skill tells them to; in the app, `gpu_start` goes through rendr's approval
  card for Claude, and Codex gets no `gpu_start` (`--no-gpu-start`) until rendr can ask before Codex runs
  an MCP tool. Claude's auto mode would start the machine without asking, so `claude.ts` turns auto mode on
  only after pinning the `rendr` server to per-action prompts (`setMcpPermissionModeOverride`). The MCP tool
  `account_status` only reads: money is added on the website, never by an agent.
