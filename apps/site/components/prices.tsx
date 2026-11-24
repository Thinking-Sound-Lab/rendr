const cells = [
  { kicker: "about", figure: "$0.80–$1", caption: "an hour · 24 GB GPU" },
  { kicker: "about", figure: "$2", caption: "an hour · 48 GB GPU" },
  { kicker: "farms", figure: "2–5×", caption: "above the AWS price" },
] as const;

export function Prices() {
  return (
    <section className="prices" id="prices" aria-labelledby="prices-title">
      <h2 id="prices-title">prices.</h2>
      <div className="price-grid">
        {cells.map((cell) => (
          <div className="price" key={cell.figure}>
            <p className="kicker">{cell.kicker}</p>
            <p className="figure">{cell.figure}</p>
            <p className="caption">{cell.caption}</p>
          </div>
        ))}
      </div>
      <p className="fine">
        You pay AWS on-demand for the hours a machine is up. Scene building stays on a cheap CPU. A farm is cheaper only on a huge final render sold off idle GPUs.
      </p>
    </section>
  );
}
