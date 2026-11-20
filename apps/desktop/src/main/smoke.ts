import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { BrowserWindow } from "electron";

import type { ProviderId, ProviderStatus } from "../shared/api.ts";
import type { ChatManager } from "./chat/manager.ts";

const REPLY_TIMEOUT_MS = 90_000;
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Headless self-test, run with RENDR_SMOKE_TEST=1. Always checks that the window and bridge load and
 * that Claude and Codex are signed in (nothing is sent). Options:
 *   RENDR_SMOKE_CHAT=claude|codex   type "Reply with just: OK" in the chat box and wait for the reply
 *   RENDR_SMOKE_SCREENSHOTS=<dir>   save screenshots there
 *   RENDR_SMOKE_PROJECT=<dir>       project folder for the chat (default: a new empty temp folder)
 * Returns the process exit code.
 */
export async function runSmokeTest(window: BrowserWindow, chats: ChatManager): Promise<number> {
  const results: Array<[string, boolean, string]> = [];
  const record = (name: string, ok: boolean, detail = "") => results.push([name, ok, detail]);
  const run = <T>(code: string) => window.webContents.executeJavaScript(code) as Promise<T>;

  console.log(`Electron ${process.versions.electron} · Node ${process.versions.node}`);
  await loaded(window);
  record("preload bridge", await run<boolean>("typeof window.rendr?.chat?.send === 'function'"));
  await pause(500);
  record("renderer mounted", await run<boolean>("document.getElementById('root')?.childElementCount > 0"));
  // Reads the machine's state from AWS (nothing is changed). An expired sign-in still proves the path works.
  const gpu = await run<{ ok: boolean; error?: string }>("window.rendr.gpu.status()");
  record("GPU status answers", typeof gpu?.ok === "boolean", gpu?.ok ? "read from AWS" : (gpu?.error ?? ""));

  const providers = await chats.providers();
  for (const provider of providers) {
    record(`${provider.label} ready`, provider.ready, provider.ready ? `${provider.account} · ${provider.models.length} models` : (provider.problem ?? ""));
  }

  const screenshots = process.env.RENDR_SMOKE_SCREENSHOTS;
  const chatWith = process.env.RENDR_SMOKE_CHAT as ProviderId | undefined;
  if (screenshots || chatWith) {
    const provider = providers.find((p) => p.id === (chatWith ?? "claude"));
    const model = provider && cheapestModel(provider);
    const project = process.env.RENDR_SMOKE_PROJECT ?? mkdtempSync(join(tmpdir(), "rendr-smoke-project-"));
    await run(
      `localStorage.setItem("rendr.projectDir", ${JSON.stringify(project)});` +
        (model ? `localStorage.setItem("rendr.modelChoice", ${JSON.stringify(JSON.stringify({ provider: provider!.id, model }))});` : "") +
        "location.reload();",
    );
    await loaded(window);
    await pause(1500);
    if (screenshots) {
      await capture(window, join(screenshots, "rendr-chat-empty.png"));
      // The composer's menus: who approves, the models, the chosen model's effort levels, then the plan's usage limits.
      const closeMenus = `document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }))`;
      if (await waitFor(run, `document.querySelector(".approvals-button") ? "shown" : ""`)) {
        await run(`document.querySelector(".approvals-button").click()`);
        await capture(window, join(screenshots, "rendr-approvals-menu.png"));
        await run(closeMenus);
      }
      await run(`document.querySelector(".model-button").click()`);
      await capture(window, join(screenshots, "rendr-model-menu.png"));
      await run(`[...document.querySelectorAll(".menu-item")].find((item) => item.textContent.startsWith("Effort"))?.click()`);
      await capture(window, join(screenshots, "rendr-effort-menu.png"));
      await run(closeMenus);
      if (await waitFor(run, `document.querySelector(".usage-button") ? "shown" : ""`)) {
        await run(`document.querySelector(".usage-button").click()`);
        await capture(window, join(screenshots, "rendr-usage.png"));
        await run(closeMenus);
      }
      // An attachment, dropped on the window as from Finder, then removed again.
      await run(`(() => {
        const files = new DataTransfer();
        files.items.add(new File([new Uint8Array(8)], "reference-sheet.png", { type: "image/png" }));
        document.body.dispatchEvent(new DragEvent("drop", { dataTransfer: files, bubbles: true }));
      })()`);
      await capture(window, join(screenshots, "rendr-attachment.png"));
      await run(`document.querySelector(".file-chip-remove")?.click()`);
      await run(`document.querySelector(".sidebar-footer .sidebar-action").click()`);
      await capture(window, join(screenshots, "rendr-settings.png"));
      // The add-account wizard's first step; closing it adds nothing.
      await run(`document.querySelector(".settings-section-actions .settings-add").click()`);
      await capture(window, join(screenshots, "rendr-add-account.png"));
      await run(`document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }))`);
      await run(`document.querySelector(".sidebar-action").click()`);
    }

    if (chatWith) {
      await run(`(() => {
        const box = document.querySelector(".composer-input");
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set.call(box, "Reply with just: OK");
        box.dispatchEvent(new Event("input", { bubbles: true }));
        box.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      })()`);
      const reply = await waitFor(run, `(() => {
        const error = document.querySelector(".msg-error");
        if (error) return "ERROR: " + error.textContent;
        const replies = [...document.querySelectorAll(".msg-assistant")].map((node) => node.textContent);
        const done = !document.querySelector(".stop");
        return done && replies.length ? replies.join(" ") : "";
      })()`);
      record(`chat reply from ${chatWith} (${model})`, /\bOK\b/.test(reply ?? "") && !reply?.startsWith("ERROR"), reply ?? "no reply");
      if (screenshots) await capture(window, join(screenshots, "rendr-chat.png"));
    }
  }

  for (const [name, ok, detail] of results) console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `: ${detail}` : ""}`);
  return results.every(([, ok]) => ok) ? 0 : 1;
}

/** Keep test spend minimal: Claude's Haiku when offered, otherwise the default model. */
function cheapestModel(provider: ProviderStatus): string | undefined {
  return (provider.models.find((m) => m.id === "haiku") ?? provider.models.find((m) => m.isDefault) ?? provider.models[0])?.id;
}

function loaded(window: BrowserWindow): Promise<void> {
  if (!window.webContents.isLoading()) return Promise.resolve();
  return new Promise((resolve, reject) => {
    window.webContents.once("did-finish-load", () => resolve());
    window.webContents.once("did-fail-load", (_event, code, description) => reject(new Error(`Window failed to load: ${code} ${description}`)));
  });
}

async function waitFor(run: <T>(code: string) => Promise<T>, code: string): Promise<string | undefined> {
  const deadline = Date.now() + REPLY_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const value = await run<string>(code);
    if (value) return value;
    await pause(300);
  }
  return undefined;
}

async function capture(window: BrowserWindow, path: string): Promise<void> {
  await pause(800);
  writeFileSync(path, (await window.webContents.capturePage()).toPNG());
}
