import type { ApprovalMode, ProviderStatus } from "../../../../shared/api.ts";
import { usePopover } from "../../hooks/usePopover.ts";
import { CheckIcon, ShieldIcon } from "../icons.tsx";
import type { ModelChoice } from "./Composer.tsx";

interface Props {
  providers: ProviderStatus[] | null;
  choice: ModelChoice | null;
  onChoose(choice: ModelChoice): void;
}

/** The composer's approvals button: you approve the agent's commands and file changes, or its own reviewer does. */
export function ApprovalMenu({ providers, choice, onChoose }: Props) {
  const { open, setOpen, ref, room } = usePopover<HTMLDivElement>();
  const provider = choice && providers?.find((option) => option.accountId === (choice.account ?? choice.provider));
  const model = provider?.models.find((option) => option.id === choice?.model);
  if (!choice || !provider || !model) return null;

  const current = choice.approvals ?? "ask";
  const modes: Array<{ mode: ApprovalMode; label: string; description: string; disabled?: boolean }> = [
    { mode: "ask", label: "Ask first", description: `${provider.label} asks you before running commands or changing files.` },
    {
      mode: "auto",
      label: "Auto",
      description: !model.autoMode
        ? `Not available with ${model.label}.`
        : provider.id === "claude"
          ? "Claude's reviewer approves safe actions and asks you when it's unsure."
          : "Codex's reviewer approves or declines each action for you.",
      disabled: !model.autoMode,
    },
  ];

  function pick(mode: ApprovalMode) {
    onChoose({ ...choice!, approvals: mode });
    setOpen(false);
  }

  return (
    <div className="menu-anchor approvals-anchor" ref={ref}>
      <button
        type="button"
        className={current === "auto" ? "footer-button approvals-button approvals-auto" : "footer-button approvals-button"}
        onClick={() => setOpen(!open)}
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <ShieldIcon size={14} />
        <span>{current === "auto" ? "Auto" : "Ask first"}</span>
      </button>

      {open && (
        <div className={room.up ? "menu menu-left" : "menu menu-left menu-down"} style={{ maxHeight: room.maxHeight }} role="menu">
          <div className="menu-scroll">
            {modes.map((option) => (
              <button
                key={option.mode}
                type="button"
                role="menuitemradio"
                aria-checked={option.mode === current}
                className="menu-item menu-item-described"
                disabled={option.disabled}
                onClick={() => pick(option.mode)}
              >
                <span>
                  {option.label}
                  <span className="menu-description">{option.description}</span>
                </span>
                {option.mode === current && <CheckIcon />}
              </button>
            ))}
            <p className="menu-note">
              {provider.id === "claude" ? "Starting the GPU machine always asks you first." : "Codex can't start the GPU machine; you start it."}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
