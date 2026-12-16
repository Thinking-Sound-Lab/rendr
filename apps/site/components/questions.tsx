import { atOnce, BLENDER, BY_PRICE, CHEAPEST, DEAREST, IDLE_MINUTES, MAX_GPUS, MAX_HOURS } from "./facts";
import { hourly, usd } from "./prices";
import { SectionHead } from "./section-head";

const monthly = process.env.RENDR_SUBSCRIPTIONS === "on";

const gpus = BY_PRICE.map((machine) => machine.gpu);

/** The questions, in plain text: the page shows them, and its structured data (page.tsx) lists them too. */
export const questions: { q: string; a: string }[] = [
  {
    q: "What can I run on it?",
    a: `Blender ${BLENDER} today: your agent builds scenes, checks GPU previews and renders the frames. Open-source models with PyTorch come next. Every machine already has the NVIDIA driver and CUDA.`,
  },
  {
    q: "What do I need to start?",
    a: monthly ? "A paid plan and your own Claude or Codex account. Your agent can use the GPU and animation tools on the same plan." : "An account on this site, a balance of $10 or more, and an agent that can run terminal commands. Sign in, copy the prompt from your dashboard, and paste it into the agent.",
  },
  {
    q: "Is rendr a Blender render farm?",
    a: monthly ? "A single render can split frames across machines up to your plan limit, subject to availability." : `For renders, yes: a render splits its frames across up to ${MAX_GPUS} GPUs at once (or ${atOnce(DEAREST)} of the ${DEAREST.gpu}) and brings the frames and video back to your computer. Your agent also builds and previews the scene on a cloud GPU, so a scene made from scratch needs no Blender on your computer.`,
  },
  {
    q: "Which GPUs are there?",
    a: monthly ? "Creator includes L4. Pro adds L40S. Studio also includes A10G and RTX PRO 6000." : `NVIDIA ${gpus.slice(0, -1).join(", ")} and ${gpus.at(-1)}, in AWS us-east-1, from ${usd(hourly(CHEAPEST))} to ${usd(hourly(DEAREST))} an hour. When one type has none free, your agent tells you which others do.`,
  },
  {
    q: "How much will a render cost?",
    a: "Before anything starts, rendr shows an estimate: at first a range guessed from the engine and frame size, then a single figure once a render of the same scene has timed its frames. A test render times your scene on a few frames first.",
  },
  {
    q: "How does billing work?",
    a: monthly ? "Credits refresh after each monthly payment. Unused credits expire. Upgrade by paying the price difference, or cancel renewal through Billing." : "Each GPU has one rate per hour, for the whole machine. It comes out of your prepaid balance by the second, from the moment a machine starts until it switches off. Top-ups are $10 to $1,000, with tax added at checkout.",
  },
  {
    q: "Am I charged for boot and idle time?",
    a: `Yes. A machine is billed from the moment it starts until it switches off. Your agent can stop it as soon as you're done; otherwise it switches itself off after ${IDLE_MINUTES} idle minutes.`,
  },
  {
    q: "Can I spend more than my balance?",
    a: monthly ? "No automatic overages. You need one remaining credit to start a GPU. The meter switches off machines as credits run out." : "No. A machine needs $10 in your balance to start, and rendr switches it off when your balance runs out. Your agent can check your balance but can't add money.",
  },
  {
    q: "What if my agent forgets to switch a machine off?",
    a: `It switches itself off after ${IDLE_MINUTES} minutes with nothing to do, and never runs longer than ${MAX_HOURS} hours. If that timer ever failed, an alarm deletes the machine.`,
  },
  {
    q: "Which Blender version does it use?",
    a: `Blender ${BLENDER}. rendr checks a .blend you bring and refuses one saved by a newer Blender, before anything uploads.`,
  },
  {
    q: "Are my files private?",
    a: "Each account's files live in their own folder. Machines take no incoming connections and can reach only their own account's files.",
  },
  {
    q: "Which agents can use it?",
    a: "Any agent with a terminal: Claude, Codex, Cursor and others. They run the rendr command, and its guide tells them how.",
  },
  {
    q: "Does rendr see my Claude or Codex login?",
    a: "No. Your agent runs on your own account and calls the rendr command; rendr never sees that sign-in.",
  },
  {
    q: "Does anything run on my computer?",
    a: "Only the small rendr command. The work runs on the cloud GPU. If you start from a .blend you already have, rendr reads it with the Blender on your computer to find the files it uses, then uploads them.",
  },
];

export function Questions() {
  return (
    <section className="section" id="questions" aria-labelledby="questions-title">
      <div className="wrap">
        <SectionHead id="questions-title" sticker="question" title="Questions about rendr" />
        <div className="faq">
          {questions.map(({ q, a }) => (
            <details key={q}>
              <summary>
                {q}
                <span className="faq-icon" aria-hidden="true" />
              </summary>
              <p>{a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
