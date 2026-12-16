import { IDLE_MINUTES, MAX_HOURS } from "./facts";
import { SectionHead } from "./section-head";

const monthly = process.env.RENDR_SUBSCRIPTIONS === "on";

const points = [
  { title: "It asks before it spends", text: "Rendr instructs your agent to explain the estimate and get your approval before starting a GPU." },
  {
    title: "It switches itself off",
    text: `After ${IDLE_MINUTES} minutes with nothing to do, and after ${MAX_HOURS} hours at most. If that ever failed, an alarm deletes the machine.`,
  },
  { title: "It can't overspend", text: monthly ? "No automatic overages. Machines switch off when monthly credits run out." : "A machine needs $10 in your balance to start, and switches off when your balance runs out." },
  { title: "Your files stay yours", text: "Each account's files live in their own folder. Machines take no incoming connections and reach only their own account's files." },
  {
    title: "Your agent, your login",
    text: "Your agent runs on your own Claude or Codex account, and rendr never sees that sign-in. Payments go through Dodo Payments, the merchant of record.",
  },
];

export function Safety() {
  return (
    <section className="section" id="safety" aria-labelledby="safety-title">
      <div className="wrap">
        <SectionHead id="safety-title" sticker="shield" title="You control the budget." lede="Review the estimate before a GPU starts. Stop it whenever you’re done." />
        <ul className="safety">
          {points.map((point) => (
            <li key={point.title}>
              <h3>{point.title}</h3> <p>{point.text}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
