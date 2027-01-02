"use client";

import { useId, useRef, useState, type ReactNode, type Ref } from "react";

import { connection, WAYS, type AgentId, type WayId } from "../../lib/agents.ts";
import { shortPrompt } from "../../lib/prompt.ts";
import { CopyButton } from "../copy-button";
import { Icon } from "../icons";
import { Mark } from "../mark";
import { AgentLogo } from "./agent-logo";
import css from "./connect.module.css";
import { EXAMPLES, ShortPrompt, type ExampleId } from "./examples";
import shell from "./shell.module.css";
import { Tabs } from "./tabs";

/** Web pages open in their own tab. Links that open an app leave this one as it is. */
const newTab = (href: string) => (href.startsWith("https:") ? { target: "_blank", rel: "noreferrer" } : {});

/** The orange way in: the agent's own link with Rendr filled in or, where it has none, a button that shows how. */
export function AddButton({ agent, name, href, onClick }: { agent: AgentId; name: string; href?: string; onClick?: () => void }) {
  const look = `${shell.button} ${shell.primary} ${css.add}`;
  const content = <><span><AgentLogo agent={agent} size={19} /></span>Add Rendr to {name}</>;
  return href ? <a className={look} href={href} {...newTab(href)}>{content}</a> : <button type="button" className={look} onClick={onClick}>{content}</button>;
}

/** A button that opens "Get connected". */
export function ConnectButton({ url, className, children }: { url: string; className?: string; children: ReactNode }) {
  const [way, setWay] = useState<WayId>("claude");
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button type="button" className={className} onClick={() => dialog.current?.showModal()}>{children}</button>
      <GetConnected ref={dialog} way={way} choose={setWay} url={url} isNew />
    </>
  );
}

/** How to add Rendr to one agent: its own link or, where it has none, what to paste and where. */
export function AddStep({ way, url }: { way: WayId; url: string }) {
  const { name, logo } = WAYS.find(({ id }) => id === way)!;
  const { text, link, paste } = connection(way, url);
  return (
    <>
      {text && <p>{text}</p>}
      {link && (
        <div className={css.link}>
          <AddButton agent={logo} name={name} href={link.href} />
          <CopyButton key={way} value={link.byHand.text} text={link.byHand.label} className={css.byhand} />
        </div>
      )}
      {paste && <div className={css.paste}><code>{paste}</code><CopyButton key={way} value={paste} label="Copy" className={css.square} /></div>}
    </>
  );
}

/** The window "How to connect" opens: add Rendr to an agent, then ask it for a video. `isNew` is for people without an account yet. */
export function GetConnected({ ref, way, choose, url, isNew }: { ref: Ref<HTMLDialogElement>; way: WayId; choose: (way: WayId) => void; url: string; isNew: boolean }) {
  const [example, setExample] = useState<ExampleId>("story");
  const panel = useId();
  const ask = useId();
  const { name, logo } = WAYS.find(({ id }) => id === way)!;
  const { title, open, chat } = connection(way, url);
  const { film, label } = EXAMPLES.find(({ id }) => id === example)!;
  const prompt = shortPrompt(film.prompt);
  return (
    <dialog ref={ref} className={css.window} aria-labelledby="connect-title" onClick={event => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
      <div>
        <form method="dialog"><button className={css.close} aria-label="Close"><Icon name="cross" size={18} /></button></form>
        <div className={css.pair} aria-hidden="true"><i><AgentLogo agent={logo} size={34} /></i><span>+</span><i><Mark size={42} /></i></div>
        <h2 id="connect-title">Get connected</h2>
        {isNew && <p className={css.plan}>You’ll sign in to Rendr and choose a plan on the way.</p>}
        <div className={css.ways}>
          <Tabs label="Where to connect" panel={panel} value={way} onChange={choose} items={WAYS.map(({ id, name, logo }) => ({ id, label: name, icon: <AgentLogo agent={logo} size={16} /> }))} />
        </div>
        <div id={panel} role="tabpanel" aria-label={name}>
          <ol className={css.steps}>
            <li>
              <h3>{title}</h3>
              <AddStep way={way} url={url} />
            </li>
            <li>
              <h3>Mention Rendr in your prompt</h3>
              <div className={css.ask}>
                <Tabs label="Kind of video" panel={ask} value={example} onChange={setExample} items={EXAMPLES} className={css.kinds} />
                <div id={ask} role="tabpanel" aria-label={label}>
                  <ShortPrompt film={film} />
                  <div className={css.send}>
                    <small>{open ? "Opens a new chat" : `Paste into ${chat}`}</small>
                    {open && <a className={shell.button} href={open(prompt)} {...newTab(open(prompt))}><AgentLogo agent={logo} size={17} />Try in {name}</a>}
                    <CopyButton key={example} value={prompt} {...(open ? { label: "Copy prompt", className: css.square } : { text: "Copy prompt", className: shell.button })} />
                  </div>
                </div>
              </div>
            </li>
          </ol>
        </div>
      </div>
    </dialog>
  );
}
