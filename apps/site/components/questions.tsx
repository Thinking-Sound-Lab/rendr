import { BLENDER, IDLE_MINUTES, MAX_HOURS } from "./facts";
import { SectionHead } from "./section-head";

const monthly = process.env.RENDR_SUBSCRIPTIONS === "on";

// Keep the visible answers and the homepage FAQ schema in sync.
export const questions = [
  {
    q: "Do I need Blender to make a 3D Short?",
    a: "No. Describe your idea in plain language. Your agent builds and renders the scenes in the cloud.",
  },
  {
    q: "How do I connect Claude or Codex?",
    a: "Copy the MCP URL from your Rendr dashboard, add it to your agent’s MCP settings and approve the connection. You’ll need your own Claude or Codex account.",
  },
  {
    q: "Can I render an existing .blend file?",
    a: `Yes. Use the local setup on your dashboard. Rendr uses Blender on your computer to check and pack the files, then renders them in Blender ${BLENDER} in the cloud.`,
  },
  {
    q: "Do I need an ElevenLabs account?",
    a: monthly ? "No. Rendr provides ElevenLabs narration, music and effects using your monthly credits." : "No. Rendr provides ElevenLabs narration, music and effects, charged to your balance per clip.",
  },
  {
    q: "How do I control rendering costs?",
    a: `Ask for an estimate and approve a test frame first. GPUs bill from startup to shutdown and stop after ${IDLE_MINUTES} idle minutes or ${MAX_HOURS} hours total.`,
  },
  {
    q: "Who can access my projects?",
    a: "Your files stay in your Rendr account. Connected agents can read and change your projects. Revoke access under Dashboard → Devices.",
  },
];

export function Questions() {
  return (
    <section className="section" id="questions" aria-labelledby="questions-title">
      <div className="wrap">
        <SectionHead id="questions-title" sticker="question" title="Frequently asked questions" />
        <div className="faq">
          {questions.map(({ q, a }) => (
            <details key={q}>
              <summary>{q}<span className="faq-icon" aria-hidden="true" /></summary>
              <p>{a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
