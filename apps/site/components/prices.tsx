const cells = [
  { kicker: "g6e.xlarge", figure: "$1.861", caption: "an hour · L40S, 45 GB" },
  { kicker: "default", figure: "$3.3631", caption: "an hour · RTX PRO 6000, 96 GB" },
  { kicker: "the image", figure: "$0.05", caption: "per GB-month, kept between renders" },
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
        You pay AWS on-demand in us-east-1 for the hours a machine is up. The default machine is a g7e.2xlarge. The image stays between renders and is billed for the disk it uses. Scene building stays on a cheap CPU, and the machine deletes itself when the job ends.
      </p>
    </section>
  );
}
