import { BLENDER, BY_PRICE, IDLE_MINUTES, MAX_GPUS, MAX_HOURS } from "../../components/facts";
import { agentPrompt } from "../../lib/prompt";
import { siteOrigin } from "../../lib/site";

/** rendr in plain words for AI agents and answer engines (llmstxt.org), with the catalog's prices and the set-up prompt. */
export async function GET(): Promise<Response> {
  const origin = await siteOrigin();
  if (process.env.RENDR_SUBSCRIPTIONS === "on") {
    return new Response(`# rendr

Cloud GPU rendering and animation for Blender with your own agent. Sign in at ${origin}/dashboard?tab=billing.
Monthly plans in USD before tax, including GPU and audio credits, with no rollover or automatic overages.
Creator $19, 400 credits, 1 L4. Pro $49, 1200 credits, up to 2 L4 or L40S. Studio $119, 3000 credits, up to 4 GPUs.
See ${origin}/#pricing for credit rates. Check account_status or rendr whoami before quoting or starting a job.

${agentPrompt(origin)}`, { headers: { "content-type": "text/plain; charset=utf-8" } });
  }
  const prices = BY_PRICE.map((m) => `- NVIDIA ${m.gpu}, ${m.gpuMemoryGb} GB GPU memory, ${m.vcpus} CPUs: $${m.usdPerHour.toFixed(2)} an hour`).join("\n");
  const body = `# rendr

> Cloud GPUs your AI agent can run. rendr rents NVIDIA GPUs in the cloud with Blender ${BLENDER} ready; an agent such as Claude, Codex or Cursor builds, previews and renders Blender scenes on them through the rendr command, and switches them off. Billed by the second from a prepaid balance in US dollars. Open-source models (PyTorch, LoRA training) are coming, not available yet.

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
