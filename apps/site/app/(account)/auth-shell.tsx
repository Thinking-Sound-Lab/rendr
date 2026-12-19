import type { ReactNode } from "react";

import { Mark } from "../../components/mark";
import { cubeArt } from "./cube-art.ts";
import { Icon } from "./icons";

/**
 * Sign-in, the question after it and approving the rendr command: one narrow column on the left, centred, and the ASCII
 * mascot on the right (hidden on phones). `above` goes over the title, as onboarding's step does.
 */
export function AuthShell({ title, above, children }: { title: string; above?: ReactNode; children: ReactNode }) {
  return (
    <div className="app-root auth">
      <a className="auth-back" href="/" aria-label="Back to rendr's home page">
        <Icon name="back" />
      </a>
      <main className="auth-main">
        <div className="auth-column">
          <span className="auth-mark">
            <Mark size={52} tone="dark" />
          </span>
          {above}
          <h1>{title}</h1>
          {children}
        </div>
      </main>
      <div className="auth-art" aria-hidden="true">
        <pre>{cubeArt}</pre>
      </div>
    </div>
  );
}
