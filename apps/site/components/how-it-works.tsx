import { MAX_GPUS } from "./facts";
import { SectionHead } from "./section-head";

const monthly = process.env.RENDR_SUBSCRIPTIONS === "on";

const steps = [
  {
    title: monthly ? "Choose a plan" : "Top up $10",
    text: monthly ? "Choose monthly credits in Billing. Your GPU time and generated audio share one allowance." : "Add funds on your dashboard through Dodo Payments, with tax added at checkout. A GPU starts once your balance is $10 or more.",
  },
  { title: "Paste one prompt", text: "Your agent installs the rendr command and signs it in through your browser." },
  {
    title: "Describe the shot",
    text: "Your agent writes the scene as Blender Python on a cloud GPU and shows you Cycles or EEVEE previews. Already have a .blend? It uploads it with its textures.",
  },
  {
    title: "Approve the render",
    text: `It shows the plan and the cost and asks you first, renders on up to ${MAX_GPUS} GPUs, brings the frames and video back, and the machines switch off.`,
  },
];

export function HowItWorks() {
  return (
    <section className="section" id="how" aria-labelledby="how-title">
      <div className="wrap">
        <SectionHead
          id="how-title"
          sticker="steps"
          title="How rendr works."
          lede="From an empty folder to rendered frames, without Blender running on your computer."
        />
        <ol className="panel-row panel-row-flip steps" aria-label="Steps">
          {steps.map((step, index) => (
            <li className="panel step" key={step.title}>
              <div className="panel-inner">
                <div className="panel-body">
                  <p className="step-number" aria-hidden="true">
                    {String(index + 1).padStart(2, "0")}
                  </p>
                  <h3>{step.title}</h3> <p className="panel-text">{step.text}</p>
                </div>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
