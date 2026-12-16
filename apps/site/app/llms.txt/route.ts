import { PLAN_IDS, PLANS } from "@rendr/core/account";
import { BLENDER, BY_PRICE, IDLE_MINUTES, MAX_GPUS, MAX_HOURS } from "../../components/facts";
import { agentPrompt } from "../../lib/prompt";
import { siteOrigin } from "../../lib/site";

/** rendr in plain words for AI agents and answer engines (llmstxt.org), with the catalog's prices and the set-up prompt. */
export async function GET(): Promise<Response> {
  const origin = await siteOrigin();
  if (process.env.RENDR_SUBSCRIPTIONS === "on") {
    const plans = PLAN_IDS.map(id => {
      const { name, usd, credits, gpus } = PLANS[id];
      return `- ${name} costs $${usd}/month for ${credits} credits and ${gpus === 1 ? "1 GPU" : `up to ${gpus} GPUs`} at once.`;
    }).join("\n");
    return new Response(`# Rendr

Make a 3D animation for YouTube Shorts with Claude or Codex, or render Blender scenes on cloud GPUs.
Connect through MCP at ${origin}/mcp and approve the connection. For local .blend files, use the setup prompt below.

## Monthly plans

${plans}

Prices are in USD before tax. Credits cover GPU time and audio. Unused credits expire each month.
See ${origin}/#pricing for rates. Check account_status or rendr whoami and ask before spending credits.

## Local setup

${agentPrompt(origin)}`, { headers: { "content-type": "text/plain; charset=utf-8" } });
  }
  const prices = BY_PRICE.map((m) => `- NVIDIA ${m.gpu}, ${m.gpuMemoryGb} GB GPU memory, ${m.vcpus} CPUs: $${m.usdPerHour.toFixed(2)} an hour`).join("\n");
  const body = `# rendr

> Cloud GPUs your AI agent can run. rendr rents NVIDIA GPUs in the cloud with Blender ${BLENDER} ready; an agent such as Claude, Codex or Cursor builds, previews and renders Blender scenes on them through the rendr command, and switches them off. Billed by the second from a prepaid balance in US dollars. Use /rendr-animation for a 3D Short or /rendr-gpu for a Blender project.

## How it works

1. Sign in at ${origin}/login and top up at least $10 on the dashboard (Dodo Payments; tax added at checkout).
2. Paste the set-up prompt below into your agent: it installs the rendr command and signs it in through the browser.
3. Ask for a scene or a render. The agent tells you the cost and asks before it starts a GPU, renders on up to ${MAX_GPUS} GPUs at once, and brings the frames and video back.

## Prices (per hour, for the whole machine, billed by the second from start to switch-off)

${prices}

Machines run in AWS us-east-1. A machine needs $10 in the balance to start and switches off when the balance runs out, after ${IDLE_MINUTES} idle minutes, and after ${MAX_HOURS} hours at most.

## Set-up prompt

${agentPrompt(origin)}

## Links

- Home page: ${origin}/
- Prices: ${origin}/#pricing
- Questions: ${origin}/#questions
`;
  return new Response(body, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" } });
}
