import { DEFAULT_GPU, dollars } from "./prices";
import { Shot } from "./shots";

const steps = [
  { id: "build", num: "01", name: "build", slide: "slide-build" },
  { id: "preview", num: "02", name: "preview", slide: "slide-preview" },
  { id: "render", num: "03", name: "render", slide: "slide-render" },
] as const;

export function Hero() {
  return (
    <section className="hero" aria-labelledby="hero-title">
      <div className="hero-film" aria-hidden="true">
        {steps.map((step) => (
          <div className={`hero-slide ${step.slide}`} key={step.id}>
            <Shot id={`hero-${step.id}`} kind={step.id} />
          </div>
        ))}
        <div className="shade" />
        {steps.map((step) => (
          <div className={`step step-${step.id}`} key={step.name}>
            <span className="num">{step.num}</span>
            <span className="name">{step.name}</span>
          </div>
        ))}
      </div>
      <div className="hero-copy">
        <h1 id="hero-title">a blender your agent can run.</h1>
        <p className="lede">For 3D YouTube creators. Your own AWS account.</p>
        <a className="btn" href="#cli">
          see the cli
        </a>
        <p className="rate">
          <b>{dollars(DEFAULT_GPU.onDemandUsdPerHour)}</b>
          <span>an hour for the default GPU</span>
        </p>
      </div>
    </section>
  );
}
