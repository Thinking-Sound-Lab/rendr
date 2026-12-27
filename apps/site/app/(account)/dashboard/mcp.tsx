import { Examples } from "../../../components/app/examples";
import { FilmGrid } from "../../../components/app/film-grid";
import { FILMS } from "../../../components/app/films.ts";
import { McpHero } from "../../../components/app/mcp";
import { Part } from "../../../components/app/shell";
import type { DashboardProps } from "./view.tsx";

/** The dashboard's first page: the home page's own content, without the lines that explain rendr to someone new. */
export function McpTab({ mcpUrl }: DashboardProps) {
  return (
    <>
      <McpHero url={mcpUrl} />
      <Examples caption={false} />
      <Part id="films" title="3D videos made with Rendr"><FilmGrid films={FILMS} filter /></Part>
    </>
  );
}
