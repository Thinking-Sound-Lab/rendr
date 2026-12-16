import { CloudError, type AudioRequest, type AudioResult, type NarrationProfile, type Narrator, type Voice } from "@rendr/core";

/** Rendr controls the model and settings. Omit language_code for automatic detection. */
export function narrationProfile(voice: Voice = "default"): NarrationProfile {
  return voice === "jeremy"
    ? { model_id: "eleven_v4", voice_settings: { stability: 0.2, similarity_boost: 0.75, clone_strength: 0 } }
    : { model_id: "eleven_v4" };
}

export interface ElevenLabsConfig {
  apiKey: string;
  voiceId: string;
  voices?: Partial<Record<Narrator, string>>;
}

interface Alignment {
  characters: string[];
  character_start_times_seconds: number[];
  character_end_times_seconds: number[];
}

/** Preserve punctuation and actual timing. cue-sheet.py accepts these records directly. */
function wordTimes(alignment: Alignment): NonNullable<AudioResult["words"]> {
  const { characters, character_start_times_seconds: starts, character_end_times_seconds: ends } = alignment;
  if (!Array.isArray(characters) || characters.length !== starts.length || characters.length !== ends.length || characters.length > 20_000) {
    throw new Error("Invalid alignment");
  }
  const words: NonNullable<AudioResult["words"]> = [];
  let current: (typeof words)[number] | undefined;
  for (const [index, char] of characters.entries()) {
    if (typeof char !== "string") throw new Error("Invalid character");
    if (!char.trim()) {
      current = undefined;
      continue;
    }
    const start = starts[index]!;
    const end = ends[index]!;
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end < start) throw new Error("Invalid timing");
    if (!current) {
      current = { w: char, start: Math.max(start, words.at(-1)?.end ?? 0), end };
      words.push(current);
    } else {
      current.w += char;
      current.end = Math.max(current.end, end);
    }
  }
  if (!words.length || words.some((word) => word.end <= word.start)) throw new Error("Missing words");
  return words;
}

const LIMIT = 6 * 1024 * 1024;

async function bytes(response: Response): Promise<Buffer> {
  if (!response.body) throw new Error("Missing audio");
  const reader = response.body.getReader();
  const parts: Buffer[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > LIMIT) {
      await reader.cancel();
      throw new Error("Audio too large");
    }
    parts.push(Buffer.from(value));
  }
  return Buffer.concat(parts);
}

export class ElevenLabs {
  readonly #config: ElevenLabsConfig;
  readonly #fetch: typeof fetch;

  constructor(config: ElevenLabsConfig, fetchFn: typeof fetch) {
    this.#config = config;
    this.#fetch = fetchFn;
  }

  async generate(input: AudioRequest): Promise<AudioResult> {
    const { text, kind, seconds } = input;
    const voice = this.#config.voiceId;
    const profile = kind === "narration" ? narrationProfile(input.voice) : undefined;
    const [path, payload] = kind === "narration"
      ? [`text-to-speech/${encodeURIComponent(voice)}/with-timestamps`, { text, ...profile }]
      : kind === "effect"
        ? ["sound-generation", { text, duration_seconds: seconds }]
        : ["music", { prompt: text, music_length_ms: Math.round(seconds! * 1000), force_instrumental: true }];
    try {
      const response = await this.#fetch(`https://api.elevenlabs.io/v1/${path}?output_format=mp3_44100_128`, {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(50_000),
        headers: { "xi-api-key": this.#config.apiKey, "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        await response.body?.cancel();
        throw new Error("Provider unavailable");
      }
      const body = await bytes(response);
      let audio = body;
      let words: AudioResult["words"];
      if (kind === "narration") {
        const speech = JSON.parse(body.toString("utf8"));
        audio = Buffer.from(speech.audio_base64, "base64");
        words = wordTimes(speech.normalized_alignment?.characters?.length ? speech.normalized_alignment : speech.alignment);
      }
      const id3 = audio.toString("ascii", 0, 3) === "ID3";
      if (audio.length < 4 || (!id3 && !(audio[0] === 255 && (audio[1]! & 224) === 224))) throw new Error("Invalid MP3");
      const result = { audio: audio.toString("base64"), words, profile };
      if (Buffer.byteLength(JSON.stringify(result)) > LIMIT) throw new Error("Clip too long");
      return result;
    } catch {
      // Never pass on the provider's response body, HTTP headers, script, or exception.
      if (profile) throw new CloudError("unreachable", `Rendr couldn't complete this ElevenLabs clip with ${profile.model_id} and word timings. Check for an existing take before retrying. Contact Rendr to verify model and voice access.`);
      throw new CloudError("unreachable", "Rendr couldn't complete this ElevenLabs clip. Check for an existing take before retrying. Contact Rendr if this continues.");
    }
  }
}
