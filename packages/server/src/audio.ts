import { audioCredits, hasCredits } from "@rendr/core/account";
import { createHash, randomUUID } from "node:crypto";
import { audioRequest, CloudError, NARRATORS, Productions, scopeKey, type Narrator, type VoiceCatalog, type AccountStore, type AudioResult, type Clock } from "@rendr/core";

import type { StorageBackend } from "./cloud.ts";
import { ElevenLabs, narrationProfile, type ElevenLabsConfig } from "./elevenlabs.ts";

interface AudioDeps {
  config?: ElevenLabsConfig;
  fetch: typeof fetch;
  dailyLimit: number;
  store: AccountStore;
  storage: StorageBackend;
  clock: Clock;
}

/** Only the server can write jobs/audio/. Customer and machine storage is confined to jobs/<uuid>/.
 * The jobs lifecycle expires both cached results and usage reservations after seven days. */
export class ManagedAudio {
  readonly #deps: AudioDeps;

  constructor(deps: AudioDeps) {
    this.#deps = deps;
  }

  #config() {
    const { config } = this.#deps;
    if (!config) throw new CloudError("unreachable", "Rendr audio is not enabled on this server. Contact Rendr. Customers never need an ElevenLabs key.");
    return config;
  }

  voices(): VoiceCatalog {
    const { voices, voiceId } = this.#config();
    const styles = (Object.keys(NARRATORS) as Narrator[]).filter((key) => voices?.[key]);
    const defaultVoice = styles.find((key) => voices?.[key] === voiceId) ?? "default";
    const choices: VoiceCatalog["voices"] = styles.map((voice) => ({ voice, description: NARRATORS[voice], profile: narrationProfile(voice) }));
    if (defaultVoice === "default") choices.unshift({ voice: "default", description: "Rendr’s default narrator.", profile: narrationProfile() });
    return { defaultVoice, voices: choices };
  }

  async generate(uid: string, body: Record<string, unknown>): Promise<AudioResult> {
    const { storage, store, clock, dailyLimit } = this.#deps;
    const request = audioRequest(body);
    const config = this.#config();
    const { voice: requested, ...content } = request;
    const voice = request.kind === "narration"
      ? (requested && requested !== "default" ? requested : this.voices().defaultVoice)
      : undefined;
    const voiceId = voice && voice !== "default" ? config.voices?.[voice] : config.voiceId;
    if (!voiceId) throw new CloudError("invalid", "That narrator is unavailable. Check production_voices or rendr audio voices.");
    // A model or delivery change needs a new take. Keep existing music and effects reusable.
    const key = voice ? [content, voiceId, narrationProfile(voice)] : [content];
    const digest = createHash("sha256").update(JSON.stringify(key)).digest("hex");
    const label = (result: AudioResult) => voice ? { ...result, voice } : result;
    const root = `jobs/audio/${uid}/`;
    const file = root + digest + ".json";
    const cached = await storage.readVersioned(file);
    if (cached) return label(JSON.parse(cached.text));

    const account = await store.account(uid);
    const credits = audioCredits(request.kind, request.text, request.seconds);
    if (account?.subscription && (account.subscription.credits < credits || !store.chargeAudio || !store.refundAudio)) {
      throw new CloudError("balance", `This clip needs ${credits} credits. Check Billing. Nothing was generated.`);
    }
    if (!hasCredits(account)) {
      throw new CloudError("balance", "Rendr audio requires a funded Rendr account. No clip was generated.");
    }
    await Productions.requireAudioStage(
      { readVersioned: (key) => storage.readVersioned(scopeKey(uid, key)) },
      request.productionId, request.kind === "narration" ? "narration" : "sound",
    );

    // Reserve before dispatch. Conditional writes cover multiple server replicas and API keys.
    // Count attempts, including upstream failures where provider consumption is uncertain.
    const now = clock.now();
    // One ledger also protects in-flight requests that straddle midnight UTC.
    const ledger = root + "usage.json";
    const midnight = Math.floor(now / 86_400_000) * 86_400_000;
    const current = await storage.readVersioned(ledger);
    const history: { digest: string; at: number }[] = current ? JSON.parse(current.text) : [];
    const attempts = history.filter((a) => a.at >= midnight || now - a.at < 120_000);
    if (attempts.some((a) => a.digest === digest && now - a.at < 120_000)) {
      throw new CloudError("scene-not-ready", "This clip was requested recently. Wait for the result before retrying the same request.");
    }
    if (attempts.filter((a) => a.at >= midnight).length >= dailyLimit) throw new CloudError("quota", "This account has reached Rendr's daily audio limit. Try again after midnight UTC.");
    // Secure the credits before consuming a daily slot. A lost ledger race releases the debit below.
    const ref = randomUUID();
    const debit = await store.chargeAudio?.(uid, credits, ref);
    if (debit === "balance" || debit === "duplicate") throw new CloudError("balance", "Check your remaining credits. No clip was generated.");
    try {
      attempts.push({ digest, at: now });
      if (!(await storage.writeIf(ledger, JSON.stringify(attempts), current?.version))) {
        throw new CloudError("scene-not-ready", "Another audio request is in progress. Check your production before retrying.");
      }
      const result = await new ElevenLabs({ apiKey: config.apiKey, voiceId }, this.#deps.fetch).generate({ ...content, voice });
      if (await storage.writeIf(file, JSON.stringify(result), undefined)) return label(result);
    } catch (error) {
      if (debit === "charged") await store.refundAudio!(uid, ref);
      throw error;
    }
    // A concurrent request published the same take. Only its winner is billable.
    if (debit === "charged") await store.refundAudio!(uid, ref);
    const winner = await storage.readVersioned(file);
    if (!winner) throw new CloudError("unreachable", "Check for an existing take before retrying.");
    return label(JSON.parse(winner.text));
  }
}
