import type { ProviderId } from "../../../../shared/api.ts";
import { usePopover } from "../../hooks/usePopover.ts";
import { useUsage } from "../../hooks/useUsage.ts";

/** Blue while there's room, the accent colour when it's getting close, red when it's nearly gone. */
function level(percent: number): string {
  if (percent >= 95) return "usage-full";
  if (percent >= 70) return "usage-high";
  return "usage-ok";
}

/** "3:30 PM" today, "Sat 12:00 AM" this week, "Dec 20" further out. */
function resetTime(at: number): string {
  const date = new Date(at);
  const days = (at - Date.now()) / 86_400_000;
  if (days < 1) return date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  if (days < 6) return date.toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" });
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function UsageRing({ percent }: { percent: number }) {
  const radius = 6;
  const around = 2 * Math.PI * radius;
  return (
    <svg className={`usage-ring ${level(percent)}`} width="16" height="16" viewBox="0 0 16 16" aria-hidden>
      <circle cx="8" cy="8" r={radius} className="usage-ring-track" />
      <circle
        cx="8"
        cy="8"
        r={radius}
        className="usage-ring-fill"
        strokeDasharray={`${(around * percent) / 100} ${around}`}
        transform="rotate(-90 8 8)"
      />
    </svg>
  );
}

/** The plan's usage limits: a ring for the fullest one, and every limit when clicked. Hidden when the agent doesn't report them. */
export function UsageMeter({ provider, account, running }: { provider: ProviderId | undefined; account: string | undefined; running: boolean }) {
  const { usage, refresh } = useUsage(provider, account, running);
  const { open, setOpen, ref, room } = usePopover<HTMLDivElement>();
  if (!usage) return null;

  const fullest = Math.max(...usage.windows.map((window) => window.usedPercent));
  return (
    <div className="menu-anchor" ref={ref}>
      <button
        type="button"
        className="footer-button usage-button"
        onClick={() => {
          if (!open) refresh();
          setOpen(!open);
        }}
        title={`Usage limits: ${Math.round(fullest)}% of the fullest used`}
        aria-label="Usage limits"
        aria-expanded={open}
      >
        <UsageRing percent={fullest} />
      </button>
      {open && (
        <div className={room.up ? "menu usage-menu" : "menu menu-down usage-menu"} style={{ maxHeight: room.maxHeight }}>
          <div className="menu-heading">Your usage limits{usage.plan && ` · ${usage.plan}`}</div>
          {usage.windows.map((window) => (
            <div key={window.label} className="usage-window">
              <div className="usage-line">
                <span className="truncate">{window.label}</span>
                <span className="menu-detail">
                  {window.resetsAt !== undefined && `Resets ${resetTime(window.resetsAt)}`}
                  <span className="usage-percent">{Math.round(window.usedPercent)}%</span>
                </span>
              </div>
              <div className="usage-bar">
                <div className={`usage-fill ${level(window.usedPercent)}`} style={{ width: `${window.usedPercent}%` }} />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
