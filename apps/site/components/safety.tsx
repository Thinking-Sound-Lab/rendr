import { IDLE_MINUTES, MAX_HOURS } from "./facts.ts";
import { Sticker } from "./stickers";

const points = [
  { title: "It asks before it spends", text: "Rendr tells your agent to show you the estimate and wait for your yes before it starts a GPU or makes paid audio." },
  { title: "It switches itself off", text: `A GPU stops after ${IDLE_MINUTES} minutes with nothing to do, and after ${MAX_HOURS} hours at most.` },
  { title: "It can't overspend", text: "There are no automatic overages. Machines switch off when your monthly credits run out." },
  { title: "Your files stay yours", text: "Each account's files live in their own folder, and a machine can reach only its own account's." },
];

/** How rendr keeps spending in hand, on a black page of its own. */
export function Safety() {
  return (
    <section className="band" id="budget" aria-labelledby="budget-title">
      <div className="wrap">
        <div className="block-head">
          <Sticker name="shield" />
          <h2 id="budget-title">You control the budget</h2>
        </div>
        <ul className="band-points">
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
