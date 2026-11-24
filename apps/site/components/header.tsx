import { Mark } from "./mark";

export function Header() {
  return (
    <header className="header" id="top">
      <a className="brand" href="#top">
        <Mark />
        rendr
      </a>
      <div className="header-actions">
        <nav className="nav" aria-label="page">
          <a href="#product">product</a>
          <a href="#cli">cli</a>
          <a href="#prices">prices</a>
        </nav>
        <a className="header-cta" href="#cli">
          the cli
        </a>
      </div>
    </header>
  );
}
