import { formatUsd, MIN_BALANCE_TO_START_MICROS, type ApiKey, type BalanceEntry, type BalanceKind, type TopUp } from "@rendr/core/account";
import { MACHINES } from "@rendr/core/catalog";
import type { ReactNode } from "react";

import { CopyButton } from "../../../components/copy-button";
import { Mark } from "../../../components/mark";
import { STILLS } from "../../../components/renders";
import { Icon, type IconName } from "../icons";
import { revokeDevice, signOut, startTopUp } from "./actions";
import { Notice } from "./notice";

export type DashboardTab = "home" | "billing" | "devices";

export interface DashboardProps {
  tab: DashboardTab;
  email: string;
  name?: string;
  balanceMicros: number;
  /** What to paste into an agent (lib/prompt.ts), and the one line that installs the command by hand. */
  prompt: string;
  installCommand: string;
  entries: BalanceEntry[];
  devices: Pick<ApiKey, "id" | "name" | "createdAt" | "lastUsedAt">[];
  /** The top-up whose checkout just sent the person back here. */
  topUp?: TopUp;
  topUpError?: string;
}

const TABS: { id: DashboardTab; label: string; icon: IconName; href: string }[] = [
  { id: "home", label: "Home", icon: "home", href: "/dashboard" },
  { id: "billing", label: "Billing", icon: "card", href: "/dashboard?tab=billing" },
  { id: "devices", label: "Devices", icon: "devices", href: "/dashboard?tab=devices" },
];

const ADD_FUNDS = "/dashboard?tab=billing#add-funds";

const PRESETS = [10, 25, 50, 100];

const KINDS: Record<BalanceKind, string> = {
  "top-up": "Top-up",
  refund: "Refund",
  dispute: "Disputed payment",
  "dispute-restore": "Dispute closed",
  usage: "GPU time",
  adjustment: "Adjustment",
};

const date = new Intl.DateTimeFormat("en-US", { dateStyle: "medium" });

const CHEAPEST = Math.min(...Object.values(MACHINES).map((machine) => machine.usdPerHour));

/** Things to ask an agent once it's set up, each with the words to paste. */
const IDEAS: { title: string; art: string; text: ReactNode; prompt: string }[] = [
  {
    title: "GPU machines",
    art: STILLS.posterSmall,
    text: (
      <>
        NVIDIA GPUs with Blender ready, from <b>${CHEAPEST.toFixed(2)}</b> an hour, billed by the second.
      </>
    ),
    prompt: "Start a rendr GPU machine. Tell me which GPU it is and what it costs per hour before you start it.",
  },
  {
    title: "Render jobs",
    art: STILLS.passing,
    text: "An animation's frames split across as many GPUs as are free, then downloaded to your computer.",
    prompt: "Render the animation in my .blend file on rendr's cloud GPUs. Show me the estimate before you start.",
  },
  {
    title: "Cloud projects",
    art: STILLS.tracksSmall,
    text: "Your agent builds a scene on one GPU machine, checking previews as it goes, then renders it.",
    prompt: "Start a rendr cloud project and build me a Blender scene of a quiet train station at golden hour. Show me a preview.",
  },
];

/** Like "+$25.00" or "−$0.08". */
function signed(micros: number): string {
  return micros < 0 ? `−${formatUsd(-micros)}` : `+${formatUsd(micros)}`;
}

function Notices({ balanceMicros, topUp, topUpError }: Pick<DashboardProps, "balanceMicros" | "topUp" | "topUpError">) {
  const notices: ReactNode[] = [];
  if (topUp?.status === "paid") {
    notices.push(
      <Notice key="top-up" tone="good" title="Funds added">
        {formatUsd(topUp.amountMicros)} added. Thank you.
      </Notice>,
    );
  } else if (topUp?.status === "mismatch") {
    notices.push(
      <Notice key="top-up" tone="bad" title="Payment not added yet">
        Something about this payment didn&apos;t match, so it hasn&apos;t been added yet. Reply to Dodo&apos;s receipt and we&apos;ll sort it out.
      </Notice>,
    );
  } else if (topUp) {
    notices.push(
      <Notice key="top-up" tone="info" title="Waiting for Dodo">
        Waiting for Dodo to confirm your payment of {formatUsd(topUp.amountMicros)}. Refresh in a moment.
      </Notice>,
    );
  }
  if (topUpError) {
    notices.push(
      <Notice key="error" tone="bad" title="The top-up didn't start">
        {topUpError}
      </Notice>,
    );
  }
  if (balanceMicros < MIN_BALANCE_TO_START_MICROS && !topUp) {
    notices.push(
      <Notice key="low" tone="info" title="Low balance">
        Your balance is {formatUsd(balanceMicros)}. rendr starts a GPU machine at {formatUsd(MIN_BALANCE_TO_START_MICROS)} or more. <a href={ADD_FUNDS}>Add funds</a>
      </Notice>,
    );
  }
  return notices.length > 0 ? <div className="notices">{notices}</div> : null;
}

function Sidebar({ tab }: { tab: DashboardTab }) {
  return (
    <aside className="sidebar">
      <a className="sidebar-brand" href="/dashboard">
        <Mark size={26} tone="dark" />
        rendr
      </a>
      <nav className="side-nav" aria-label="Account">
        {TABS.map((item) => (
          <a key={item.id} className="side-link" href={item.href} aria-current={item.id === tab ? "page" : undefined}>
            <Icon name={item.icon} />
            {item.label}
          </a>
        ))}
      </nav>
      <nav className="sidebar-foot" aria-label="Help">
        <a className="side-link" href="/#pricing">
          <Icon name="tag" />
          GPU prices
        </a>
        <a className="side-link" href="/#questions">
          <Icon name="help" />
          Questions
        </a>
        <a className="side-link" href="/">
          <Icon name="globe" />
          rendr&apos;s home page
        </a>
      </nav>
    </aside>
  );
}

function TopBar({ tab, email, name, balanceMicros }: Pick<DashboardProps, "tab" | "email" | "name" | "balanceMicros">) {
  const initial = (name ?? email ?? "?").trim().charAt(0).toUpperCase() || "?";
  return (
    <header className="topbar">
      <a className="topbar-brand" href="/dashboard">
        <Mark size={22} tone="dark" />
        rendr
      </a>
      <p className="topbar-title">{TABS.find((item) => item.id === tab)?.label}</p>
      <div className="topbar-right">
        <div className="balance-chip">
          <span aria-label={`Balance ${formatUsd(balanceMicros)}`}>{formatUsd(balanceMicros)}</span>
          <a href={ADD_FUNDS} aria-label="Add funds" title="Add funds">
            <Icon name="plus" size={14} />
          </a>
        </div>
        <details className="account-menu">
          <summary aria-label="Account">{initial}</summary>
          <div className="account-menu-sheet">
            <p className="account-menu-email">{email}</p>
            <form action={signOut}>
              <button type="submit" className="ui-button ui-button-ghost">
                <Icon name="out" />
                Sign out of the website
              </button>
            </form>
          </div>
        </details>
      </div>
    </header>
  );
}

function HomeTab() {
  return (
    <section aria-label="Things to ask your agent">
      <p className="section-label">Once your agent is set up, ask it for one of these.</p>
      <div className="cards">
        {IDEAS.map((idea) => (
          <article className="feature-card" key={idea.title}>
            <div className="feature-art">
              <img src={idea.art} alt="" loading="lazy" decoding="async" />
            </div>
            <h3>{idea.title}</h3>
            <p>{idea.text}</p>
            <CopyButton value={idea.prompt} text="Copy prompt" className="ui-button" />
          </article>
        ))}
      </div>
    </section>
  );
}

function BillingTab({ balanceMicros, entries }: Pick<DashboardProps, "balanceMicros" | "entries">) {
  const ready = balanceMicros >= MIN_BALANCE_TO_START_MICROS;
  return (
    <>
      <div className="billing-grid">
        <section className="box" aria-labelledby="balance-title">
          <div className="box-body">
            <h2 className="box-title" id="balance-title">
              Balance
            </h2>
            <p className="box-note">GPU time comes out of this by the second, while a machine is on.</p>
            <p className="balance-figure">{formatUsd(balanceMicros)}</p>
            <p className={`balance-state ${ready ? "is-ready" : "is-low"}`}>
              {ready ? "Enough to start a GPU" : `${formatUsd(MIN_BALANCE_TO_START_MICROS)} needed to start a GPU`}
            </p>
          </div>
        </section>
        <section className="box" id="add-funds" aria-labelledby="add-funds-title">
          <div className="box-body">
            <h2 className="box-title" id="add-funds-title">
              Add funds
            </h2>
            <p className="box-note">Whole dollars, from $10 to $1,000.</p>
            <form action={startTopUp} className="presets">
              {PRESETS.map((dollars) => (
                <button key={dollars} type="submit" name="amount" value={dollars} className="ui-button">
                  ${dollars}
                </button>
              ))}
            </form>
            <form action={startTopUp} className="custom-amount">
              <label className="field">
                Another amount, in dollars
                <input type="number" name="amount" min={10} max={1000} step={1} required inputMode="numeric" placeholder="10 to 1,000" />
              </label>
              <button type="submit" className="ui-button ui-button-primary">
                Add funds
              </button>
            </form>
            <p className="fine">Paid through Dodo Payments, in US dollars. Tax is added at checkout where it applies.</p>
          </div>
        </section>
      </div>
      <section className="box" aria-labelledby="activity-title">
        <div className="box-head">
          <h2 className="box-title" id="activity-title">
            Recent activity
          </h2>
          <span className="box-note">Top-ups and GPU time</span>
        </div>
        {entries.length === 0 ? (
          <p className="empty">Nothing yet. Top-ups and GPU time show up here.</p>
        ) : (
          <ul className="rows">
            {entries.map((entry) => (
              <li key={entry.ref}>
                <div>
                  <p className="row-title">{KINDS[entry.kind]}</p>
                  <p className="row-meta">{date.format(entry.createdAt)}</p>
                </div>
                <span className={entry.amountMicros > 0 ? "amount is-plus" : "amount"}>{signed(entry.amountMicros)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

function DevicesTab({ devices }: Pick<DashboardProps, "devices">) {
  return (
    <section className="box" aria-labelledby="devices-title">
      <div className="box-head">
        <div>
          <h2 className="box-title" id="devices-title">
            Signed-in devices
          </h2>
          <p className="box-note">Each rendr command signed in to this account. One you sign out is refused from its next request.</p>
        </div>
      </div>
      {devices.length === 0 ? (
        <p className="empty">None yet. Your agent signs in with the prompt above.</p>
      ) : (
        <ul className="rows">
          {devices.map((device) => (
            <li key={device.id}>
              <div>
                <p className="row-title">{device.name}</p>
                <p className="row-meta">
                  Signed in {date.format(device.createdAt)}
                  {device.lastUsedAt !== undefined && ` · last used ${date.format(device.lastUsedAt)}`}
                </p>
              </div>
              <form action={revokeDevice}>
                <input type="hidden" name="id" value={device.id} />
                <button type="submit" className="ui-button">
                  Sign out
                </button>
              </form>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** The dashboard, laid out like a cloud console: sidebar, a top bar with the balance, the setup on top, then tabs. */
export function DashboardView(props: DashboardProps) {
  const { tab, name, prompt, installCommand } = props;
  const first = name?.split(/\s+/)[0];
  return (
    <div className="shell">
      <Sidebar tab={tab} />
      <div className="main">
        <TopBar tab={tab} email={props.email} name={name} balanceMicros={props.balanceMicros} />
        <Notices balanceMicros={props.balanceMicros} topUp={props.topUp} topUpError={props.topUpError} />
        <main className="page dither">
          <div className="page-inner">
            <h1>{first ? `Hello, ${first}` : "Welcome to rendr"}</h1>

            <section className="agent-box" aria-labelledby="agent-title">
              <p className="agent-box-head" id="agent-title">
                <Icon name="terminal" />
                Paste this into your agent to set up rendr
              </p>
              <pre>{prompt}</pre>
              <div className="agent-box-foot">
                <p className="works-with">
                  <span>Works with</span>
                  <span>Claude</span>
                  <span>Codex</span>
                  <span>Cursor</span>
                </p>
                <CopyButton value={prompt} text="Copy prompt" className="ui-button ui-button-primary" />
              </div>
            </section>

            <section className="setup-strip" aria-label="Set it up by hand">
              <p className="setup-strip-copy">
                <b>Rather set it up yourself?</b>
                <span>
                  Run this in a terminal, then <code>rendr login</code>.
                </span>
              </p>
              <p className="command">
                <Icon name="terminal" size={14} />
                {installCommand}
              </p>
              <CopyButton value={installCommand} text="Copy" className="ui-button" />
            </section>

            <nav className="tabs" aria-label="Dashboard">
              {TABS.map((item) => (
                <a key={item.id} href={item.href} aria-current={item.id === tab ? "page" : undefined}>
                  {item.label}
                </a>
              ))}
            </nav>

            {tab === "home" && <HomeTab />}
            {tab === "billing" && <BillingTab balanceMicros={props.balanceMicros} entries={props.entries} />}
            {tab === "devices" && <DevicesTab devices={props.devices} />}
          </div>
        </main>
      </div>
    </div>
  );
}
