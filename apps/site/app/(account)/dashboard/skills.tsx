import { Library } from "../../../components/app/library";
import { ButtonLink } from "../../../components/app/shell";
import { planOptions } from "../../../lib/plan-options.ts";
import css from "./dashboard.module.css";
import type { DashboardProps } from "./view.tsx";

/** The dashboard's first page: the library, with the way to use it in an agent above it until one is signed in. */
export function SkillsTab({ devices, subscription }: DashboardProps) {
  return (
    <Library title="Your skills" included={Boolean(planOptions(subscription).current)}>
      {devices.length === 0 && (
        <div className={css.begin}>
          <div><h2>Use these skills in your agent</h2><p>Connect it once, then ask for a film or give it a video to edit.</p></div>
          <ButtonLink main href="/dashboard?tab=mcp">Connect your agent</ButtonLink>
        </div>
      )}
    </Library>
  );
}
