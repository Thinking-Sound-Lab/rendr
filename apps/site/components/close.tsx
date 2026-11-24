import { Mark } from "./mark";

export function Close() {
  return (
    <section className="close" aria-label="Run the CLI">
      <Mark size={36} />
      <a className="btn" href="#cli">
        see the cli
      </a>
    </section>
  );
}
