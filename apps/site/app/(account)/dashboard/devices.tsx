import { ButtonLink, PageTitle } from "../../../components/app/shell";
import button from "../../../components/app/shell.module.css";
import { Icon, McpMark } from "../../../components/icons";
import { revokeDevice } from "./actions.ts";
import css from "./dashboard.module.css";
import type { DashboardProps } from "./view.tsx";

const date = new Intl.DateTimeFormat("en-US", { dateStyle: "medium" });

/** What the database puts before the name of an agent connected over MCP (exchange_mcp). Other keys are the rendr command's. */
const AGENT = "MCP · ";

/** Everything signed in to the account, each with the way to sign it out. */
export function DevicesTab({ devices }: DashboardProps) {
  return (
    <>
      <PageTitle title="Devices">{devices.length === 0 && "Nothing signed in yet"}</PageTitle>
      <div className={css.signedin}>
        {devices.length === 0 ? <ButtonLink main href="/dashboard?tab=mcp">Connect an agent</ButtonLink> : (
          <ul className={css.devices}>
            {devices.map(({ id, name, createdAt, lastUsedAt }) => {
              const agent = name.startsWith(AGENT);
              return (
                <li key={id}>
                  <span className={css.kind}>{agent ? <McpMark size={18} /> : <Icon name="laptop" size={20} />}</span>
                  <div>
                    <h3>{agent ? name.slice(AGENT.length) : name}</h3>
                    <p><span>{agent ? "Agent" : "rendr command"}</span> <span>Signed in {date.format(createdAt)}</span> <span>{lastUsedAt !== undefined ? `Last used ${date.format(lastUsedAt)}` : "Not used yet"}</span></p>
                  </div>
                  <form action={revokeDevice}>
                    <input type="hidden" name="id" value={id} />
                    <button type="submit" className={button.button} aria-label={`Sign out ${name}`}>Sign out</button>
                  </form>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </>
  );
}
