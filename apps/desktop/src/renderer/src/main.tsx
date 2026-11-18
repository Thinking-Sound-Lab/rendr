import "./styles.css";

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import type { RendrApi } from "../../shared/api.ts";
import { App } from "./App.tsx";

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
