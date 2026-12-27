import { Paste } from "../../../components/app/page";
import css from "../../../components/app/page.module.css";

const ask = "Install both skills in ~/Downloads/rendr-skills.zip for me, then check that Blender, Python 3 and FFmpeg are on this computer.";
export const FIRST_IDEA = "Make a 15-second 3D animation of a toy train circling a Christmas tree at night.";

/** How to install the skills, on its page and after buying it. */
export function InstallSkill() {
  return (
    <div className={css.pair}>
      <Paste title="Ask your agent" value={ask} />
      <Paste title="Or copy the folders yourself" label="Copy paths" value={"Claude  ~/.claude/skills/\nCodex   ~/.agents/skills/"}>
        Unzip the download, put both skill folders in your agent’s, then start a new session.
      </Paste>
    </div>
  );
}
