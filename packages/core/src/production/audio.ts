import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

import { CloudError } from "../cloud/errors.ts";
import type { GpuApi } from "../cloud/rendr/api.ts";
import { GPU_PATHS } from "../cloud/rendr/protocol.ts";

export const AUDIO_KINDS = ["narration", "effect", "music"] as const;

/** Public styles only. The server maps enabled styles to Rendr's provider voice IDs. */
export const NARRATORS = {
  jeremy: "Jeremy – Friendly Guy Next Door. Conversational, rhythmic narration for short stories and explainers.",
  "deep-male": "Measured, resonant narration for documentaries.",
  "energetic-male": "Fast, animated delivery for short explainers.",
  "cinematic-male": "Dramatic pacing for character-driven stories and trailers.",
  "calm-female": "Warm, steady delivery for educational videos.",
  "energetic-female": "Bright, upbeat delivery for social videos and product demos.",
  "suspenseful-male": "Restrained tension for mystery and horror.",
} as const;

export type Narrator = keyof typeof NARRATORS;
export type Voice = Narrator | "default";
export interface NarrationProfile {
  model_id: string;
  voice_settings?: { stability: number; similarity_boost: number; clone_strength: number };
}
export interface VoiceCatalog {
  defaultVoice: Voice;
  voices: { voice: Voice; description: string; profile?: NarrationProfile }[];
}

export interface AudioRequest {
  productionId: string;
  kind: (typeof AUDIO_KINDS)[number];
  text: string;
  seconds?: number;
  voice?: Voice;
}

export interface AudioResult {
  audio: string;
  voice?: Voice;
  profile?: NarrationProfile;
  words?: { w: string; start: number; end: number }[];
}

/** Whitelist the request on both sides. Provider credentials and voices belong only to Rendr. */
export function audioRequest(input: Partial<Record<keyof AudioRequest, unknown>>): AudioRequest {
  const { productionId, kind, seconds, voice } = input;
  if ("voiceId" in input || "voice_id" in input) throw new CloudError("invalid", "Use a Rendr voice style from production_voices.");
  if (typeof productionId !== "string" || !/^prod-[0-9a-f]{32}$/.test(productionId)) {
    throw new CloudError("invalid", "Use your production id from production_start.");
  }
  if (kind !== "narration" && kind !== "effect" && kind !== "music") {
    throw new CloudError("invalid", "Choose narration, effect or music.");
  }
  const text = typeof input.text === "string" ? input.text.trim() : "";
  const limit = kind === "narration" ? 2000 : 450;
  if (!text || text.length > limit || text.includes("\0")) {
    throw new CloudError("invalid", `Supply 1–${limit} characters of narration or prompt.`);
  }
  if (kind === "narration") {
    if (seconds !== undefined) throw new CloudError("invalid", "Omit seconds for narration. The recording determines its length.");
    if (voice === undefined) return { productionId, kind, text };
    if (typeof voice !== "string" || (voice !== "default" && !Object.hasOwn(NARRATORS, voice))) {
      throw new CloudError("invalid", "Choose a voice from production_voices or rendr audio voices.");
    }
    return { productionId, kind, text, voice: voice as Voice };
  }
  if (voice !== undefined) throw new CloudError("invalid", "Use voice only for narration.");
  const [min, max] = kind === "music" ? [3, 60] : [0.5, 30];
  if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds < min || seconds > max) {
    throw new CloudError("invalid", `Supply a duration of ${min}–${max} seconds for ${kind}.`);
  }
  return { productionId, kind, text, seconds };
}

export class ProductionAudio {
  readonly #api: Pick<GpuApi, "call">;
  readonly #root: string;

  constructor(api: Pick<GpuApi, "call">, root = join(homedir(), ".rendr", "productions")) {
    this.#api = api;
    this.#root = root;
  }

  voices() {
    return this.#api.call<VoiceCatalog>(GPU_PATHS.voices, {});
  }

  async generate(input: AudioRequest) {
    const request = audioRequest(input);
    const dir = join(this.#root, request.productionId, "audio");
    await mkdir(dir, { recursive: true, mode: 0o700 });
    const result = await this.#api.call<AudioResult>(GPU_PATHS.audio, request);
    // Use a fresh folder even for a replay, preserving local edits and earlier takes.
    const take = await mkdtemp(join(dir, request.kind + "-"));
    const file = join(take, request.kind + ".mp3");
    await writeFile(file, Buffer.from(result.audio, "base64"), { mode: 0o600 });
    const wordsFile = result.words ? join(take, "words.json") : undefined;
    if (wordsFile) await writeFile(wordsFile, JSON.stringify(result.words, null, 2) + "\n", { mode: 0o600 });
    const { voice, profile } = result;
    if (profile) {
      await writeFile(join(take, "profile.json"), JSON.stringify({ voice, profile }, null, 2) + "\n", { mode: 0o600 });
    }
    return { productionId: request.productionId, kind: request.kind, ...(voice && { voice }), ...(profile && { profile }), file, wordsFile, wordCount: result.words?.length };
  }
}
