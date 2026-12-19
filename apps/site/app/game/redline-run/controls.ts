import type { Action } from "./race.ts";

export const controls: Record<string, Action> = {
  KeyW: "gas",
  ArrowUp: "gas",
  KeyS: "brake",
  ArrowDown: "brake",
  KeyA: "left",
  ArrowLeft: "left",
  KeyD: "right",
  ArrowRight: "right",
  KeyJ: "punch",
  KeyK: "kick",
  ShiftLeft: "boost",
  ShiftRight: "boost",
  Space: "boost",
};

// What the player is holding: keys by their code, fingers by their pointer, and touch cruise. Several can ask for the
// same action, which lasts until the last of them lets go.
export class Held {
  #sources = new Map<string, Action>();

  press(source: string, action: Action) {
    this.#sources.set(source, action);
  }

  release(source: string) {
    this.#sources.delete(source);
  }

  clear() {
    this.#sources.clear();
  }

  get actions() {
    return new Set(this.#sources.values());
  }
}
