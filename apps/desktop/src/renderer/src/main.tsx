// Bundled, not linked: the window's content security policy only loads rendr's own files.
import "@fontsource-variable/geist";
import "./styles.css";

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import type { RendrApi } from "../../shared/api.ts";
import { App } from "./App.tsx";

// Lets the composer take files dropped anywhere, and stops a dropped file from replacing the app.
window.addEventListener("dragover", (event) => event.preventDefault());
window.addEventListener("drop", (event) => event.preventDefault());

declare global {
  interface Window {
    rendr: RendrApi;
  }
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
