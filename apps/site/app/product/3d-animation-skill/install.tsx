import { Window } from "../../../components/blocks";
import { CopyButton } from "../../../components/copy-button";

const ask = "Install the skill in ~/Downloads/rendr-3d-animation.zip for me, then check that Blender, Python 3 and FFmpeg are on this computer.";
export const FIRST_IDEA = "Make a 15-second 3D animation of a toy train circling a Christmas tree at night.";

/** How to install the skill, on its page and after buying it. */
export function InstallSkill() {
  return (
    <div className="setup-grid">
      <Window title="Ask your agent" foot={<CopyButton value={ask} text="Copy prompt" className="btn btn-small" />}>{ask}</Window>
      <Window title="Or copy the folder yourself">{"Claude  ~/.claude/skills/\nCodex   ~/.agents/skills/"}{"\n\n"}<i>Unzip the download, put the whole folder here, then start a new session.</i></Window>
    </div>
  );
}
