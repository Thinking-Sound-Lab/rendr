import { formatPrice, PLANS, PRICES, type Currency, type Subscription } from "@rendr/core/account";
import { Plans } from "../../../components/plans";
import { audioRates, formatAudioRates, formatUsd, MIN_BALANCE_TO_START_MICROS, type ApiKey, type BalanceEntry, type BalanceKind, type TopUp } from "@rendr/core/account";
import type { ReactNode } from "react";

import { CopyButton } from "../../../components/copy-button";
import { Mark } from "../../../components/mark";
import { SHORTS, STILLS } from "../../../components/renders";
import { SectionHead } from "../../../components/section-head";
import { planOptions } from "../../../lib/plan-options.ts";
import { previewPrompt, shortPrompt } from "../../../lib/prompt.ts";
import { manageSubscription, revokeDevice, signOut, startTopUp } from "./actions";
import { Notice } from "./notice";
import "./dashboard.css";

export type DashboardTab = "home" | "billing" | "devices";

export interface DashboardProps {
  tab: DashboardTab;
  email: string;
  name?: string;
  balanceMicros: number;
  selling: boolean;
  /** The prices to show this visitor: rupees in India, dollars elsewhere. Dodo charges by billing address. */
  currency: Currency;
  subscription?: Subscription;
  paymentNotice?: string;
  credits: { kind: string; credits: number; at: number }[];
  /** What to paste into an agent (lib/prompt.ts), and the one line that installs the command by hand. */
  mcpUrl: string;
  prompt: string;
  installCommand: string;
  entries: BalanceEntry[];
  devices: Pick<ApiKey, "id" | "name" | "createdAt" | "lastUsedAt">[];
  /** The top-up whose checkout just sent the person back here. */
  topUp?: TopUp;
  topUpError?: string;
}

/** The dashboard's pages. The sidebar is the only place they're listed. */
const PAGES: { id: DashboardTab; label: string; href: string }[] = [
  { id: "home", label: "Home", href: "/dashboard" },
  { id: "billing", label: "Billing", href: "/dashboard?tab=billing" },
  { id: "devices", label: "Devices", href: "/dashboard?tab=devices" },
];

const HELP = [
  ["/#pricing", "Pricing"],
  ["/#questions", "Questions"],
  ["/terms", "Terms"],
  ["/privacy", "Privacy"],
] as const;

const ADD_FUNDS = "/dashboard?tab=billing#add-funds";

const PRESETS = [10, 25, 50, 100];

const KINDS: Record<BalanceKind, string> = {
  "top-up": "Top-up",
  refund: "Refund",
  dispute: "Disputed payment",
  "dispute-restore": "Dispute closed",
  usage: "GPU time",
  adjustment: "Adjustment",
  audio: "Audio",
  "audio-refund": "Audio refund",
};

/** What audio costs without a plan. */
const AUDIO_PRICES = formatAudioRates(audioRates({}));

const date = new Intl.DateTimeFormat("en-US", { dateStyle: "medium" });

/** Things to ask an agent once it's set up, each with the words to paste. */
const IDEAS: { title: string; art: string; text: ReactNode; prompt: string }[] = [
  {
    title: "A narrated Short",
    art: SHORTS[0].poster,
    text: "Tell a 30-second mystery about what’s behind a bathroom mirror.",
    prompt: shortPrompt(SHORTS[0].prompt),
  },
  {
    title: "A character story",
    art: SHORTS[1].poster,
    text: "Direct a backyard comedy from the first jump to the punchline.",
    prompt: shortPrompt(SHORTS[1].prompt),
  },
  {
    title: "A Blender render",
    art: STILLS.passing,
    text: "Start with a .blend file and check one frame before rendering the rest.",
    prompt: previewPrompt,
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

function PlanLink({ subscription, selling }: Pick<DashboardProps, "subscription" | "selling">) {
  const { current, upgrades } = planOptions(subscription, selling);
  if (!current) return null;
  const billing = "/dashboard?tab=billing";
  return (
    <>
      <a className="console-balance" href={billing}>
        <span>Current plan</span>
        <b>{PLANS[current.plan].name}</b>
      </a>
      {upgrades.length > 0 && (
        <a className="btn btn-small btn-light console-add" href={`${billing}#plan-${upgrades[0]}`}>Upgrade</a>
      )}
    </>
  );
}

function TopBar({ email, name, balanceMicros, selling, subscription }: DashboardProps) {
  const initial = (name ?? email ?? "?").trim().charAt(0).toUpperCase() || "?";
  return (
    <header className="site-header console-top">
      <div className="console-top-inner">
        <a className="brand" href="/dashboard" aria-label="rendr dashboard">
          <Mark size={34} tone="dark" />
          rendr
        </a>
        <div className="console-top-right">
          {selling || subscription ? <PlanLink subscription={subscription} selling={selling} /> : (
            <>
              <a className="console-balance" href={ADD_FUNDS}>
                <span>Balance</span>
                <b>{formatUsd(balanceMicros)}</b>
              </a>
              <a className="btn btn-small btn-light console-add" href={ADD_FUNDS}>Add funds</a>
            </>
          )}
          <details className="console-menu">
            <summary aria-label="Account">{initial}</summary>
            <div className="console-menu-sheet">
              <p>{email}</p>
              <form action={signOut}>
                <button type="submit" className="btn btn-small btn-block">
                  Sign out of the website
                </button>
              </form>
            </div>
          </details>
        </div>
      </div>
    </header>
  );
}

function Sidebar({ tab }: { tab: DashboardTab }) {
  return (
    <nav className="console-nav" aria-label="Dashboard">
      <ul className="console-pages">
        {PAGES.map((page) => (
          <li key={page.id}>
            <a href={page.href} aria-current={page.id === tab ? "page" : undefined}>
              {page.label}
            </a>
          </li>
        ))}
      </ul>
      <ul className="console-help" aria-label="Help">
        {HELP.map(([href, label]) => (
          <li key={href}>
            <a href={href}>{label}</a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function HomePage({ name, mcpUrl, prompt, installCommand }: Pick<DashboardProps, "name" | "mcpUrl" | "prompt" | "installCommand">) {
  const first = name?.split(/\s+/)[0];
  return (
    <>
      <SectionHead
        level={1}
        id="page-title"
        sticker="terminal"
        title={first ? `Hello, ${first}` : "Welcome to rendr"}
        lede="Connect your agent once. Then start with an idea for a Short or a Blender project of your own."
      />
      <section className="console-section" aria-labelledby="remote-title">
        <div className="window">
          <p className="window-bar"><i /><i /><i /><span id="remote-title">Connect with a remote MCP URL</span></p>
          <pre className="prompt-text">{mcpUrl}</pre>
          <div className="console-setup-foot">
            <CopyButton value={mcpUrl} text="Copy MCP URL" className="btn btn-ink" />
            <p className="console-install">Add this URL in your agent’s MCP settings, sign in and allow access. Revoke it anytime under Devices.</p>
          </div>
        </div>
      </section>
      <section className="console-section" aria-labelledby="setup-title">
        <div className="window">
          <p className="window-bar">
            <i />
            <i />
            <i />
            <span id="setup-title">Paste this into Claude or Codex</span>
          </p>
          <pre className="prompt-text">{prompt}</pre>
          <div className="console-setup-foot">
            <CopyButton value={prompt} text="Copy prompt" className="btn btn-ink" />
            <p className="console-install">
              Or install it yourself: <code>{installCommand}</code>
              <CopyButton value={installCommand} label="Copy the install command" />
              then run <code>rendr login</code>
            </p>
          </div>
        </div>
      </section>
      <section className="console-section" aria-labelledby="ideas-title">
        <h2 className="console-h2" id="ideas-title">
          Start your first project
        </h2>
        <div className="panel-row">
          {IDEAS.map((idea) => (
            <article className="panel" key={idea.title}>
              <div className="panel-inner">
                <div className="panel-art">
                  <img src={idea.art} alt="" loading="lazy" decoding="async" />
                </div>
                <div className="panel-body">
                  <h3>{idea.title}</h3>
                  <p className="panel-text">{idea.text}</p>
                  <CopyButton value={idea.prompt} text="Copy prompt" className="btn btn-small console-idea-copy" />
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>
    </>
  );
}

function SubscriptionBilling({ subscription: sub, selling, currency, balanceMicros, credits, paymentNotice }: DashboardProps) {
  const expired = sub && sub.until <= Date.now();
  const { canChoose } = planOptions(sub, selling);
  return (
    <>
      <SectionHead level={1} id="page-title" sticker="price" title="Billing"
        lede={canChoose ? "One monthly plan for Blender rendering and complete animations." : undefined} />
      {paymentNotice === "pending" && <p role="status">Credit changes appear after payment confirmation. <a href="/dashboard?tab=billing">Refresh billing</a></p>}
      {paymentNotice === "busy" && <p role="status">An existing checkout is pending. Finish it or try again in 15 minutes.</p>}
      {paymentNotice === "error" && <p role="alert">We couldn’t confirm that billing request. Check your plan and payment history. Allow 15 minutes before retrying an upgrade.</p>}
      {sub && <div className="plan-summary">
        <div>
          <h2 className="console-h2">{PLANS[sub.plan].name} · {expired ? "Period ended" : sub.status.replaceAll("_"," ")}</h2>
          <p>{sub.credits.toLocaleString("en-US", { maximumFractionDigits: 2 })} of {PRICES[sub.currency ?? "USD"][sub.plan].credits.toLocaleString("en-US")} credits left</p>
          <progress aria-label="Credits left" value={sub.credits} max={PRICES[sub.currency ?? "USD"][sub.plan].credits} />
          <p>{expired ? "Ended" : sub.cancelling || sub.status !== "active" ? "Paid through" : "Renews"} {date.format(sub.until)}</p>
        </div>
        <form action={manageSubscription}><button className="btn btn-small" name="plan" value="portal">Manage or cancel plan</button></form>
      </div>}
      {balanceMicros !== 0 && <p>Prepaid balance · {formatUsd(balanceMicros)}. {sub ? "Kept separately. After a cancelled plan ends, new jobs can use your prepaid balance again." : `It pays for GPU time in dollars until you choose a plan. ${AUDIO_PRICES}`}</p>}
      <section id="add-funds" aria-label="Monthly plans"><Plans billing current={sub} selling={selling} currency={currency} /></section>
      {credits.length > 0 && <section className="console-section">
        <h2 className="console-h2">Recent credit activity</h2>
        <div className="price-panel"><table className="price-table console-table">
          <thead><tr><th>Activity</th><th>Date</th><th>Credits</th></tr></thead>
          <tbody>{credits.map((entry,i) => <tr key={i}>
            <td>{entry.kind.replaceAll("-", " ")}</td><td>{date.format(entry.at)}</td>
            <td>{entry.credits > 0 ? "+" : ""}{entry.credits.toLocaleString("en-US",{ maximumFractionDigits: 4 })}</td>
          </tr>)}</tbody>
        </table></div>
      </section>}
    </>
  );
}

function BillingPage({ balanceMicros, entries }: Pick<DashboardProps, "balanceMicros" | "entries">) {
  const ready = balanceMicros >= MIN_BALANCE_TO_START_MICROS;
  return (
    <>
      <SectionHead
        level={1}
        id="page-title"
        sticker="price"
        title="Billing"
        lede={`GPU time comes out of your balance by the second, from the moment a machine starts until it switches off. ${AUDIO_PRICES}`}
      />
      <div className="panel-row console-money">
        <article className="panel">
          <div className="panel-inner">
            <div className="panel-body">
              <p className="console-kicker">Your balance</p>
              <p className="console-figure">{formatUsd(balanceMicros)}</p>
              <p className={ready ? "console-state is-ready" : "console-state"}>
                {ready ? "Enough to start a GPU" : `A GPU starts at ${formatUsd(MIN_BALANCE_TO_START_MICROS)} or more`}
              </p>
            </div>
          </div>
        </article>
        <article className="panel" id="add-funds" aria-labelledby="add-funds-title">
          <div className="panel-inner">
            <div className="panel-body">
              <h2 className="console-kicker" id="add-funds-title">
                Add funds
              </h2>
              <form action={startTopUp} className="console-presets">
                {PRESETS.map((dollars) => (
                  <button key={dollars} type="submit" name="amount" value={dollars} className="btn btn-small">
                    ${dollars}
                  </button>
                ))}
              </form>
              <form action={startTopUp} className="console-amount">
                <label>
                  Another amount, in whole dollars
                  <input type="number" name="amount" min={10} max={1000} step={1} required inputMode="numeric" placeholder="10 to 1,000" />
                </label>
                <button type="submit" className="btn btn-ink btn-small">
                  Add funds
                </button>
              </form>
              <p className="console-fine">Paid through Dodo Payments, in US dollars. Tax is added at checkout where it applies.</p>
            </div>
          </div>
        </article>
      </div>
      <section className="console-section" aria-labelledby="activity-title">
        <h2 className="console-h2" id="activity-title">
          Recent activity
        </h2>
        {entries.length === 0 ? (
          <p className="console-empty">Nothing yet. Top-ups, GPU time and audio show up here.</p>
        ) : (
          <div className="price-panel">
            <table className="price-table console-table">
              <thead>
                <tr>
                  <th scope="col">What</th>
                  <th scope="col">When</th>
                  <th scope="col">Amount</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((entry) => (
                  <tr key={entry.ref}>
                    <th scope="row">{KINDS[entry.kind]}</th>
                    <td>{date.format(entry.createdAt)}</td>
                    <td className={entry.amountMicros > 0 ? "console-amount-cell is-plus" : "console-amount-cell"}>{signed(entry.amountMicros)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

function DevicesPage({ devices }: Pick<DashboardProps, "devices">) {
  return (
    <>
      <SectionHead
        level={1}
        id="page-title"
        sticker="laptop"
        title="Devices"
        lede="Each rendr command signed in to this account. One you sign out is refused from its next request."
      />
      {devices.length === 0 ? (
        <p className="console-empty">None yet. Your agent signs in when you paste the prompt on the Home page.</p>
      ) : (
        <div className="price-panel">
          <table className="price-table console-table">
            <thead>
              <tr>
                <th scope="col">Device</th>
                <th scope="col">Signed in</th>
                <th scope="col">Last used</th>
                <th scope="col">
                  <span className="visually-hidden">Sign out</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {devices.map((device) => (
                <tr key={device.id}>
                  <th scope="row">{device.name}</th>
                  <td>{date.format(device.createdAt)}</td>
                  <td>{device.lastUsedAt !== undefined ? date.format(device.lastUsedAt) : "Not yet"}</td>
                  <td>
                    <form action={revokeDevice}>
                      <input type="hidden" name="id" value={device.id} />
                      <button type="submit" className="btn btn-small">
                        Sign out
                      </button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

/**
 * The dashboard, drawn like the home page and laid out like a cloud console: the black strip with the balance, the
 * pages in a sidebar, and each page's own content once.
 */
export function DashboardView(props: DashboardProps) {
  const { tab } = props;
  const monthly = props.selling || !!props.subscription;
  return (
    <div className="console">
      <a className="skip" href="#main">
        Skip to content
      </a>
      <TopBar {...props} />
      <div className="console-body">
        <Sidebar tab={tab} />
        <main id="main" tabIndex={-1} className="console-main">
          {!monthly && <Notices balanceMicros={props.balanceMicros} topUp={props.topUp} topUpError={props.topUpError} />}
          {monthly && !props.subscription && tab === "home" && <Notice tone="info" title="Choose your monthly plan"><a href="/dashboard?tab=billing">View plans from {formatPrice(PRICES[props.currency].creator.amount, props.currency)}/month</a></Notice>}
          {tab === "home" && <HomePage mcpUrl={props.mcpUrl} name={props.name} prompt={props.prompt} installCommand={props.installCommand} />}
          {tab === "billing" && monthly && <SubscriptionBilling {...props} />}
          {tab === "billing" && !monthly && <BillingPage balanceMicros={props.balanceMicros} entries={props.entries} />}
          {tab === "devices" && <DevicesPage devices={props.devices} />}
        </main>
      </div>
    </div>
  );
}
