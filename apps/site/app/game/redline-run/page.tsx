import type { Metadata } from "next";
import { Game } from "./game";
import "@fontsource/barlow-condensed/latin-800-italic.css";
import "@fontsource/barlow-condensed/latin-700.css";
import "./game.css";

export const metadata: Metadata = {
  title: "Redline Run · Desert Circuit",
  description: "Race seven riders through a desert canyon in a 3D motorcycle brawler.",
};

export default function GamePage() {
  return <Game />;
}
