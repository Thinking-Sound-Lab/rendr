import { useState } from "react";

import type { ApprovalMode, ModelOption, ProviderStatus } from "../../../../shared/api.ts";
import { usePopover } from "../../hooks/usePopover.ts";
import { CheckIcon, ChevronIcon } from "../icons.tsx";
import type { ModelChoice } from "./Composer.tsx";

const EFFORT_LABELS: Record<string, string> = {
  none: "None",
  minimal: "Minimal",
  low: "Low",
  medium: "Medium",
  high: "High",
  xhigh: "Extra high",
  max: "Max",
  ultra: "Ultra",
};

export function effortLabel(effort: string): string {
  return EFFORT_LABELS[effort] ?? effort.charAt(0).toUpperCase() + effort.slice(1);
}

/** Levels past the ordinary scale keep their name instead of a bar of their own (after T3 Code's effort glyph). */
const NAMED_LEVELS = new Set(["max", "ultra"]);

/** Rising bars, filled up to `effort`: one per ordinary level of the model. */
function EffortBars({ levels, effort }: { levels: string[]; effort: string }) {
  const scale = levels.filter((level) => !NAMED_LEVELS.has(level) && level !== "none");
  if (scale.length < 2) return null;
  const filled = NAMED_LEVELS.has(effort) ? scale.length : scale.indexOf(effort) + 1;
  const height = 12;
  return (
    <svg className="effort-bars" width={scale.length * 4 - 1} height={height} fill="currentColor" aria-hidden>
      {scale.map((_, index) => {
        const bar = Math.round(height * (0.42 + (0.58 * index) / (scale.length - 1)));
        return <rect key={index} x={index * 4} y={height - bar} width={2.4} height={bar} rx={1} opacity={index < filled ? 1 : 0.28} />;
      })}
    </svg>
  );
}

/**
 * The newest model of each family ("Opus 5.5" before "Opus 5", as the agents list them) and the chosen one;
 * the rest go under More models, as in Claude's own model menu.
 */
function splitModels(models: ModelOption[], chosen: string | undefined) {
  const families = new Set<string>();
  const main: ModelOption[] = [];
  const more: ModelOption[] = [];
  for (const model of models) {
    const family = model.label.replace(/[\d.]+/g, "").replace(/[\s-]+/g, " ").trim().toLowerCase();
    if (families.has(family) && model.id !== chosen) {
      more.push(model);
    } else {
      families.add(family);
      main.push(model);
    }
  }
  return { main, more };
}

/** Keeps the chosen effort when the next model takes it too. */
function keepEffort(model: ModelOption, effort: string | undefined): string | undefined {
  return effort && model.efforts.includes(effort) ? effort : undefined;
}

/** Keeps auto mode when the next model can run in it too. */
export function keepApprovals(model: ModelOption, approvals: ApprovalMode | undefined): ApprovalMode | undefined {
  return approvals === "auto" && model.autoMode ? approvals : undefined;
}

interface Props {
  providers: ProviderStatus[] | null;
  choice: ModelChoice | null;
  onChoose(choice: ModelChoice): void;
}

/** The composer's model button: every agent's models, and the effort the chosen model thinks with. */
export function ModelMenu({ providers, choice, onChoose }: Props) {
  const { open, setOpen, ref, room } = usePopover<HTMLDivElement>();
  const [view, setView] = useState<"models" | "more" | "effort">("models");
  // Each account is listed on its own; an agent's usual sign-in has the agent's own id.
  const chosenAccount = choice ? (choice.account ?? choice.provider) : undefined;
  const provider = providers?.find((option) => option.accountId === chosenAccount);
  const model = provider?.models.find((option) => option.id === choice?.model);
  // Claude doesn't say what its default is, so an unchosen level shows as Default.
  const effort = choice?.effort ?? model?.defaultEffort;
  const takesEffort = Boolean(model && model.efforts.length > 0);

  function pick(next: ModelChoice) {
    onChoose(next);
    setOpen(false);
  }

  const groups = (providers ?? []).map((option) => ({
    provider: option,
    ...splitModels(option.models, option.accountId === chosenAccount ? choice?.model : undefined),
  }));
  const hasMore = groups.some((group) => group.more.length > 0);

  /** One agent's models, as menu rows. */
  function modelRows(option: ProviderStatus, models: ModelOption[]) {
    if (models.length === 0) return null;
    return (
      <div key={option.accountId} className="menu-group">
        <div className="menu-heading">
          {option.label}
          {option.accountName !== "Default" && ` · ${option.accountName}`}
          {!option.ready && " · not signed in"}
        </div>
        {models.map((candidate) => {
          const current = option.accountId === chosenAccount && candidate.id === choice?.model;
          return (
            <button
              key={candidate.id}
              type="button"
              role="menuitemradio"
              aria-checked={current}
              className="menu-item"
              disabled={!option.ready}
              onClick={() =>
                pick({
                  provider: option.id,
                  account: option.accountId,
                  model: candidate.id,
                  effort: keepEffort(candidate, choice?.effort),
                  approvals: keepApprovals(candidate, choice?.approvals),
                })
              }
            >
              <span className="truncate">{candidate.label}</span>
              {current && <CheckIcon />}
            </button>
          );
        })}
      </div>
    );
  }

  /** The row at the top of a sub-view, which goes back to the models. */
  function backRow(label: string) {
    return (
      <>
        <button type="button" className="menu-item menu-back" onClick={() => setView("models")}>
          <ChevronIcon className="chevron chevron-back" />
          <span>{label}</span>
        </button>
        <div className="menu-divider" />
      </>
    );
  }

  return (
    <div className="menu-anchor" ref={ref}>
      <button
        type="button"
        className="footer-button model-button"
        onClick={() => {
          setView("models");
          setOpen(!open);
        }}
        disabled={!providers}
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <span className="truncate">
          {model
            ? `${provider!.label}${provider!.accountName !== "Default" ? ` · ${provider!.accountName}` : ""} · ${model.label}`
            : providers
              ? "No agent available"
              : "Checking agents…"}
        </span>
        {takesEffort && (
          <span className="footer-detail">
            {effort && <EffortBars levels={model!.efforts} effort={effort} />}
            {effort ? effortLabel(effort) : "Default"}
          </span>
        )}
      </button>

      {open && providers && (
        // Fits the window: the measured room caps its height, and long lists scroll while the rows below stay put.
        <div className={room.up ? "menu" : "menu menu-down"} style={{ maxHeight: room.maxHeight }} role="menu">
          {view === "models" && (
            <>
              <div className="menu-scroll">{groups.map((group) => modelRows(group.provider, group.main))}</div>
              {(hasMore || takesEffort) && <div className="menu-divider" />}
              {takesEffort && (
                <button type="button" role="menuitem" className="menu-item" onClick={() => setView("effort")}>
                  <span>Effort</span>
                  <span className="menu-detail">{effort ? effortLabel(effort) : "Default"}</span>
                  <ChevronIcon open={false} />
                </button>
              )}
              {hasMore && (
                <button type="button" role="menuitem" className="menu-item" onClick={() => setView("more")}>
                  <span>More models</span>
                  <ChevronIcon open={false} />
                </button>
              )}
            </>
          )}
          {view === "more" && (
            <>
              {backRow("More models")}
              <div className="menu-scroll">{groups.map((group) => modelRows(group.provider, group.more))}</div>
            </>
          )}
          {view === "effort" && model && (
            <>
              {backRow("Effort")}
              <div className="menu-scroll">
                {model.efforts.map((level) => (
                  <button
                    key={level}
                    type="button"
                    role="menuitemradio"
                    aria-checked={level === effort}
                    className="menu-item"
                    onClick={() => pick({ ...choice!, effort: level })}
                  >
                    <span className="menu-effort">
                      <EffortBars levels={model.efforts} effort={level} />
                      {effortLabel(level)}
                    </span>
                    {level === model.defaultEffort && <span className="menu-detail">Default</span>}
                    {level === effort && <CheckIcon />}
                  </button>
                ))}
                <p className="menu-note">More effort thinks longer: better answers, slower, and more of your usage.</p>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
