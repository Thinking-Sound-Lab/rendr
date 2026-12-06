import { MACHINES } from "@rendr/core/catalog";
import { BLENDER } from "./features";
import { DEFAULT_GPU, DRAFT_GPU, hourly, usd } from "./prices";

const gpus = Object.values(MACHINES)
  .sort((a, b) => a.onDemandUsdPerHour - b.onDemandUsdPerHour)
  .map((machine) => machine.gpu);

const questions = [
  {
    q: "What can I run on it?",
    a: `Blender ${BLENDER} today: your agent builds scenes, checks GPU previews and renders the frames. Open-source models with PyTorch come next. Every machine already has the NVIDIA driver and CUDA.`,
  },
  {
    q: "Which GPUs are there?",
    a: `NVIDIA ${gpus.slice(0, -1).join(", ")} and ${gpus.at(-1)}, in AWS us-east-1, from ${usd(hourly(DRAFT_GPU))} to ${usd(hourly(DEFAULT_GPU))} an hour. When one type has none free, your agent tells you which others do.`,
  },
  {
    q: "What do I need to start?",
    a: "An account on this site, a balance of $10 or more, and an agent that can run terminal commands. Sign in, copy the prompt from your dashboard, and paste it into the agent.",
  },
  {
    q: "How does billing work?",
    a: "Each GPU has one rate per hour, for the whole machine. It comes out of your prepaid balance by the second while a machine is on. A machine that's off costs nothing.",
  },
  {
    q: "What if my agent forgets to switch a machine off?",
    a: "It switches itself off after 15 minutes with nothing to do, and never runs longer than 6 hours. If that timer ever failed, an alarm deletes the machine.",
  },
  {
    q: "Which agents can use it?",
    a: "Any agent with a terminal: Claude, Codex, Cursor and others. They run the rendr command, and its guide tells them how.",
  },
  {
    q: "Does anything run on my computer?",
    a: "Only the small rendr command. The work runs on the cloud GPU. If you start from a .blend you already have, rendr reads it with the Blender on your computer to find the files it uses, then uploads them.",
  },
] as const;

export function Questions() {
  return (
    <section className="section" id="questions" aria-labelledby="questions-title">
      <div className="section-head">
        <h2 id="questions-title">Questions</h2>
      </div>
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
    </section>
  );
}
