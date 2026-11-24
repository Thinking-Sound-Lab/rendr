import type { ReactNode } from "react";

type Kind = "build" | "preview" | "render" | "exec" | "jobs" | "account" | "farm";
type Mode = "wire" | "clay" | "lit";

function Defs({ id }: { id: string }) {
  return (
    <defs>
      <radialGradient id={`${id}-pool`} cx="58%" cy="42%" r="52%">
        <stop offset="0%" stopColor="#3a342c" />
        <stop offset="46%" stopColor="#141414" />
        <stop offset="100%" stopColor="#050505" />
      </radialGradient>
      <linearGradient id={`${id}-clay`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#f3f3f4" />
        <stop offset="48%" stopColor="#c5c5ca" />
        <stop offset="100%" stopColor="#8a8a90" />
      </linearGradient>
      <linearGradient id={`${id}-card`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#d7d7db" />
        <stop offset="100%" stopColor="#6f6f76" />
      </linearGradient>
      <filter id={`${id}-soft`} x="-30%" y="-30%" width="160%" height="160%">
        <feGaussianBlur stdDeviation="12" />
      </filter>
      <filter id={`${id}-glow`} x="-60%" y="-60%" width="220%" height="220%">
        <feGaussianBlur stdDeviation="18" />
      </filter>
    </defs>
  );
}

function surface(mode: Mode, id: string) {
  if (mode === "wire") {
    return { fill: "none", stroke: "#dedee2", strokeWidth: 1.5 };
  }
  return { fill: `url(#${id}-clay)`, stroke: "none", strokeWidth: 0 };
}

function DeskSet({ id, mode }: { id: string; mode: Mode }) {
  const face = surface(mode, id);
  const card = mode === "wire" ? face : { fill: `url(#${id}-card)`, stroke: "none", strokeWidth: 0 };
  return (
    <g>
      {mode === "wire" ? <FloorGrid /> : null}
      <ellipse cx="560" cy="430" rx="250" ry="26" fill="#000" opacity={mode === "wire" ? 0 : 0.4} filter={`url(#${id}-soft)`} />
      <path
        d="M360 372 V214 Q360 156 430 156 H690 Q760 156 760 214 V372 Z"
        {...face}
      />
      {mode === "lit" ? (
        <path d="M560 160 H748 Q756 160 756 214 V300 H520 Z" fill="#f0a14a" opacity="0.16" />
      ) : null}
      <rect x="390" y="356" width="340" height="18" {...face} />
      <rect x="408" y="374" width="14" height="62" {...face} />
      <rect x="698" y="374" width="14" height="62" {...face} />
      <rect x="500" y="214" width="92" height="142" {...card} />
      {mode === "wire" ? null : (
        <g>
          <circle cx="546" cy="258" r="16" fill="#2c2c30" />
          <path d="M522 330 L546 286 L570 330 Z" fill="#3a3a40" />
        </g>
      )}
      <g>
        <rect x="692" y="188" width="6" height="168" {...face} />
        <polygon points="652,196 742,196 728,158 666,158" {...face} />
        {mode === "lit" ? (
          <ellipse className="pulse" cx="697" cy="214" rx="78" ry="22" fill="#f0a14a" filter={`url(#${id}-glow)`} />
        ) : null}
      </g>
      <rect x="430" y="448" width="210" height="6" rx="3" fill={mode === "wire" ? "none" : "#3a3a3e"} stroke={mode === "wire" ? "#dedee2" : "none"} strokeWidth="1.5" />
      <g className={mode === "wire" ? undefined : "drift"}>
        <rect x="470" y="414" width="54" height="30" rx="3" {...face} />
        <circle cx="522" cy="429" r="11" fill={mode === "wire" ? "none" : "#1a1a1c"} stroke={mode === "wire" ? "#dedee2" : "none"} strokeWidth="1.5" />
        <circle cx="522" cy="429" r="5" fill={mode === "wire" ? "none" : "#f0a14a"} stroke={mode === "wire" ? "#dedee2" : "none"} strokeWidth="1.5" />
        <rect x="486" y="402" width="4" height="14" fill={mode === "wire" ? "none" : "#c8c8cc"} stroke={mode === "wire" ? "#dedee2" : "none"} />
      </g>
      <g>
        <rect x="448" y="300" width="4" height="56" {...face} />
        <rect x="438" y="286" width="24" height="16" rx="6" {...face} />
      </g>
    </g>
  );
}

function FloorGrid() {
  const lines = [];
  const top = 400;
  const bottom = 520;
  for (let i = -6; i <= 6; i += 1) {
    const xBottom = 560 + i * 100;
    const t = (top - 300) / (540 - 300);
    const xTop = 560 + (xBottom - 560) * t;
    lines.push(<line key={`v${i}`} x1={xTop} y1={top} x2={xBottom} y2={bottom} stroke="#2a2a2e" strokeWidth="1" />);
  }
  for (let j = 0; j < 4; j += 1) {
    const y = 412 + j * 28;
    const spread = 70 + j * 80;
    lines.push(<line key={`h${j}`} x1={560 - spread} y1={y} x2={560 + spread} y2={y} stroke="#2a2a2e" strokeWidth="1" />);
  }
  return <g>{lines}</g>;
}

function Frame({ id, children }: { id: string; children: ReactNode }) {
  return (
    <svg viewBox="0 0 960 540" role="presentation" focusable="false">
      <Defs id={id} />
      {children}
    </svg>
  );
}

function FilmStrip({ id }: { id: string }) {
  return (
    <g>
      {Array.from({ length: 6 }, (_, index) => {
        const x = 250 + index * 78;
        const on = index === 3;
        return (
          <g key={index}>
            <rect x={x} y="468" width="68" height="40" fill="#0c0c0c" stroke={on ? "#f0a14a" : "#3a3a3e"} />
            <rect x={x + 8} y="476" width="52" height="24" fill={on ? "#f0a14a" : "#2a2a2e"} opacity={on ? 0.9 : 1} />
          </g>
        );
      })}
      <text x="250" y="458" fill="#b5b5b5" fontFamily="Geist Mono Variable, ui-monospace, monospace" fontSize="12">
        frames · gpu
      </text>
    </g>
  );
}

function ExecShot({ id }: { id: string }) {
  return (
    <Frame id={id}>
      <rect width="960" height="540" fill="#070708" />
      <rect width="960" height="40" fill="#101012" />
      <line x1="0" y1="40" x2="960" y2="40" stroke="#242428" />
      <circle cx="20" cy="20" r="4" fill="#f0a14a" />
      <text x="34" y="25" fill="#e8e8ea" fontFamily="Geist Mono Variable, ui-monospace, monospace" fontSize="13">
        scene.blend
      </text>
      <text x="944" y="25" textAnchor="end" fill="#8d8d93" fontFamily="Geist Mono Variable, ui-monospace, monospace" fontSize="12">
        gpu · headless
      </text>
      <rect x="0" y="40" width="56" height="500" fill="#0c0c0e" />
      <line x1="56" y1="40" x2="56" y2="540" stroke="#242428" />
      <Tool x={16} y={64} active />
      <Tool x={16} y={108} />
      <Tool x={16} y={152} kind="box" />
      <Tool x={16} y={196} kind="pen" />
      <clipPath id={`${id}-view`}>
        <rect x="56" y="40" width="700" height="500" />
      </clipPath>
      <g clipPath={`url(#${id}-view)`}>
        <rect x="56" y="40" width="700" height="500" fill="#050505" />
        <g transform="translate(-10, 8) scale(0.82)">
          <DeskSet id={id} mode="wire" />
        </g>
      </g>
      <rect x="756" y="40" width="204" height="500" fill="#0e0e10" />
      <line x1="756" y1="40" x2="756" y2="540" stroke="#242428" />
      <text x="772" y="68" fill="#6e6e74" fontFamily="Geist Mono Variable, ui-monospace, monospace" fontSize="11">
        outliner
      </text>
      {["Camera", "Key light", "Desk", "Backdrop", "Script"].map((name, index) => (
        <g key={name}>
          {index === 4 ? <rect x="768" y={88 + index * 32} width="180" height="28" fill="#1c1c1f" /> : null}
          <rect x="776" y={96 + index * 32} width="8" height="8" fill={index === 4 ? "#f0a14a" : "#3a3a3e"} />
          <text
            x="794"
            y={105 + index * 32}
            fill={index === 4 ? "#fff" : "#a3a3a8"}
            fontFamily="Geist Mono Variable, ui-monospace, monospace"
            fontSize="13"
          >
            {name}
          </text>
        </g>
      ))}
      <rect className="blink" x="868" y="214" width="7" height="13" fill="#f0a14a" />
    </Frame>
  );
}

function Tool({ x, y, active = false, kind = "cross" }: { x: number; y: number; active?: boolean; kind?: "cross" | "box" | "pen" }) {
  const color = active ? "#f0a14a" : "#8a8a90";
  if (kind === "box") {
    return <rect x={x + 4} y={y + 4} width="16" height="16" fill="none" stroke={color} strokeWidth="1.4" />;
  }
  if (kind === "pen") {
    return <path d={`M${x + 6} ${y + 20} L${x + 18} ${y + 4} L${x + 22} ${y + 8} L${x + 10} ${y + 24} Z`} fill="none" stroke={color} strokeWidth="1.4" />;
  }
  return (
    <g stroke={color} strokeWidth="1.4">
      <line x1={x + 12} y1={y + 2} x2={x + 12} y2={y + 22} />
      <line x1={x + 2} y1={y + 12} x2={x + 22} y2={y + 12} />
    </g>
  );
}

function JobsShot({ id }: { id: string }) {
  return (
    <Frame id={id}>
      <rect width="960" height="540" fill="#050505" />
      <g>
        <clipPath id={`${id}-pane`}>
          <rect width="320" height="540" />
        </clipPath>
        <g clipPath={`url(#${id}-pane)`}>
          <rect width="320" height="540" fill={`url(#${id}-pool)`} />
          <g transform="translate(-148, 54) scale(0.54)">
            <DeskSet id={id} mode="lit" />
          </g>
        </g>
        <text x="16" y="516" fill="#d0d0d0" fontFamily="Geist Mono Variable, ui-monospace, monospace" fontSize="13">
          render
        </text>
      </g>
      <g transform="translate(320,0)">
        <rect width="320" height="540" fill="#070708" />
        {modelDots().map(([x, y], index) => (
          <circle key={index} cx={x} cy={y} r={index % 9 === 0 ? 3.2 : 2.2} fill={index % 8 === 0 ? "#f0a14a" : "#e4e4e6"} />
        ))}
        <text x="16" y="516" fill="#d0d0d0" fontFamily="Geist Mono Variable, ui-monospace, monospace" fontSize="13">
          model
        </text>
      </g>
      <g transform="translate(640,0)">
        <rect width="320" height="540" fill="#050505" />
        {(
          [
            [24, 48, false],
            [168, 48, true],
            [24, 250, false],
            [168, 250, false],
          ] as const
        ).map(([x, y, warm]) => (
          <LampCell key={`${x}-${y}`} x={x} y={y} warm={warm} />
        ))}
        <text x="16" y="516" fill="#d0d0d0" fontFamily="Geist Mono Variable, ui-monospace, monospace" fontSize="13">
          lora
        </text>
      </g>
      <line x1="320" y1="0" x2="320" y2="540" stroke="#222" />
      <line x1="640" y1="0" x2="640" y2="540" stroke="#222" />
    </Frame>
  );
}

function modelDots() {
  const dots: Array<[number, number]> = [];
  const pushLine = (x1: number, y1: number, x2: number, y2: number, steps: number) => {
    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps;
      dots.push([x1 + (x2 - x1) * t, y1 + (y2 - y1) * t]);
    }
  };
  pushLine(70, 168, 250, 168, 16);
  pushLine(92, 118, 228, 118, 12);
  pushLine(70, 168, 92, 118, 6);
  pushLine(250, 168, 228, 118, 6);
  pushLine(160, 168, 160, 318, 12);
  pushLine(112, 318, 208, 318, 8);
  pushLine(118, 210, 118, 300, 6);
  pushLine(104, 214, 132, 214, 4);
  for (let i = 0; i <= 10; i += 1) {
    const a = (i / 10) * Math.PI * 2;
    dots.push([118 + Math.cos(a) * 16, 248 + Math.sin(a) * 16]);
  }
  return dots;
}

function LampCell({ x, y, warm }: { x: number; y: number; warm: boolean }) {
  return (
    <g>
      <rect x={x} y={y} width="128" height="176" fill="#0c0c0e" stroke="#2c2c30" />
      <polygon points={`${x + 34},${y + 78} ${x + 94},${y + 78} ${x + 84},${y + 50} ${x + 44},${y + 50}`} fill={warm ? "#f0a14a" : "#dedee2"} />
      <rect x={x + 61} y={y + 78} width="5" height="52" fill={warm ? "#f0a14a" : "#bdbdc2"} />
      <rect x={x + 46} y={y + 130} width="36" height="5" fill="#8e8e94" />
    </g>
  );
}

function AccountShot({ id }: { id: string }) {
  return (
    <Frame id={id}>
      <rect width="960" height="540" fill="#050505" />
      <ellipse cx="480" cy="430" rx="380" ry="46" fill="#121212" />
      <Chassis x={70} y={168} live label="machine" />
      <line x1="286" y1="228" x2="392" y2="210" stroke="#f0a14a" strokeWidth="1.5" />
      <g>
        <path d="M400 196 L448 164 H548 L500 196 Z" fill="#e4e4e6" />
        <path d="M400 196 V292 H500 V196" fill="#a4a4aa" />
        <path d="M500 196 L548 164 V260 L500 292 Z" fill="#6a6a70" />
        <text x="474" y="332" textAnchor="middle" fill="#d0d0d4" fontFamily="Geist Mono Variable, ui-monospace, monospace" fontSize="13">
          bucket
        </text>
      </g>
      <Chassis x={670} y={168} label="deleted" faded />
    </Frame>
  );
}

function Chassis({ x, y, label, live = false, faded = false }: { x: number; y: number; label: string; live?: boolean; faded?: boolean }) {
  return (
    <g opacity={faded ? 0.45 : 1}>
      <rect x={x} y={y} width="220" height="120" rx="4" fill="#141416" stroke={faded ? "#3a3a3e" : "#2e2e32"} strokeDasharray={faded ? "5 5" : undefined} />
      {[0, 1, 2].map((slot) => (
        <rect key={slot} x={x + 18} y={y + 22 + slot * 26} width="150" height="12" fill="#222226" />
      ))}
      <circle cx={x + 190} cy={y + 36} r="5" fill={live ? "#f0a14a" : "#333"} />
      <text x={x + 110} y={y + 156} textAnchor="middle" fill="#c8c8cc" fontFamily="Geist Mono Variable, ui-monospace, monospace" fontSize="13">
        {label}
      </text>
    </g>
  );
}

function FarmShot({ id }: { id: string }) {
  return (
    <Frame id={id}>
      <rect width="960" height="540" fill="#050505" />
      <g>
        <rect x="126" y="150" width="150" height="190" fill="#141416" stroke="#3a3a3e" />
        <path d="M226 150 H276 V200 H226 Z" fill="#2a2a2e" />
        <path d="M226 150 L276 200" stroke="#5a5a60" />
        <text x="201" y="268" textAnchor="middle" fill="#eee" fontFamily="Geist Mono Variable, ui-monospace, monospace" fontSize="16">
          .blend
        </text>
        <text x="201" y="380" textAnchor="middle" fill="#999" fontFamily="Geist Mono Variable, ui-monospace, monospace" fontSize="13">
          the file you upload
        </text>
      </g>
      <line x1="400" y1="40" x2="400" y2="500" stroke="#242428" />
      <g>
        <clipPath id={`${id}-farm`}>
          <rect x="400" width="560" height="540" />
        </clipPath>
        <g clipPath={`url(#${id}-farm)`}>
          <rect x="400" width="560" height="540" fill={`url(#${id}-pool)`} />
          <g transform="translate(250, 20) scale(0.7)">
            <DeskSet id={id} mode="lit" />
          </g>
        </g>
        <text x="424" y="500" fill="#d0d0d0" fontFamily="Geist Mono Variable, ui-monospace, monospace" fontSize="13">
          the computer that builds
        </text>
      </g>
    </Frame>
  );
}

export function Shot({ id, kind }: { id: string; kind: Kind }) {
  if (kind === "exec") return <ExecShot id={id} />;
  if (kind === "jobs") return <JobsShot id={id} />;
  if (kind === "account") return <AccountShot id={id} />;
  if (kind === "farm") return <FarmShot id={id} />;

  const mode: Mode = kind === "build" ? "wire" : kind === "preview" ? "clay" : "lit";
  return (
    <Frame id={id}>
      <rect width="960" height="540" fill={mode === "wire" ? "#050505" : `url(#${id}-pool)`} />
      <g transform={kind === "render" ? "translate(40,-16)" : "translate(40,0)"}>
        <DeskSet id={id} mode={mode} />
      </g>
      {kind === "render" ? <FilmStrip id={id} /> : null}
    </Frame>
  );
}
