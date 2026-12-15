import { BLENDER, CHEAPEST, DEAREST, MAX_GPUS, MEMORY } from "./facts";
import { SectionHead } from "./section-head";

const monthly = process.env.RENDR_SUBSCRIPTIONS === "on";

/** Plain differences, no speed claims: what changes when the GPU work moves off the person's computer. */
const rows = [
  { what: "While it renders", mac: "Busy until the last frame", rendr: "Stays free for your next idea" },
  {
    what: "The GPU",
    mac: "The one your Mac has",
    rendr: `NVIDIA ${CHEAPEST.gpu} to ${DEAREST.gpu.replace(/ Blackwell$/, "")}, ${MEMORY.least} to ${MEMORY.most} GB`,
  },
  { what: "A long animation", mac: "One machine, frame after frame", rendr: `Frames split across up to ${MAX_GPUS} GPUs` },
  { what: "Set-up", mac: "You install and update Blender", rendr: `Blender ${BLENDER}, the NVIDIA driver and CUDA, ready` },
  { what: "The scene", mac: "You build it by hand", rendr: "Your agent builds it and shows you previews" },
  { what: "Cost", mac: "No hourly cost", rendr: monthly ? "Plans from $19 a month" : `From $${CHEAPEST.usdPerHour.toFixed(2)} an hour, nothing once it's off` },
];

export function Compare() {
  return (
    <section className="section" id="compare" aria-labelledby="compare-title">
      <div className="wrap">
        <SectionHead
          id="compare-title"
          sticker="laptop"
          title="Render Blender without tying up your Mac."
          lede="Your Mac stays the place you talk to your agent. The building, previews and rendering happen on a cloud GPU."
        />
        <div className="compare">
          <table className="compare-table">
            <caption className="visually-hidden">Rendering on your Mac compared with rendr&apos;s cloud GPUs</caption>
            <thead>
              <tr>
                <td />
                <th scope="col">On your Mac</th>
                <th scope="col" className="compare-rendr">
                  On rendr
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.what}>
                  <th scope="row">{row.what}</th>
                  <td data-label="On your Mac">{row.mac}</td>
                  <td className="compare-rendr" data-label="On rendr">
                    {row.rendr}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
