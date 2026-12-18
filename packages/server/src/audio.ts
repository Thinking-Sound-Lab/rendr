import { audioCredits, audioPriceMicros, formatUsd } from "@rendr/core/account";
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
  log: (message: string, error?: unknown) => void;
  /** A clip whose charge recovery confirmed after its request had given up: counted as made at `at`. */
  recovered?: (uid: string, ref: string, at: number, kind: string) => void;
}

/** A new clip, as counted in analytics: once per charge (`ref`), always at the time it was charged. */
export type Generated = (ref: string, at: number) => void;

/** How long a saved clip's charge may still be unconfirmed (recovery settles it after ATTEMPT_MS). */
const UNCONFIRMED_MS = 10 * 60_000;

const ATTEMPT_MS = 120_000;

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

  /** Recover interrupted requests, even if the customer never retries. Allow more
   * than twice the provider timeout before considering an attempt abandoned. */
  async recover(): Promise<void> {
    const { store, storage, clock, log } = this.#deps;
    const attempts = await store.pendingAudio(clock.now() - ATTEMPT_MS);
    for (const { userId, digest, ref } of attempts) {
      try {
        const clip = await storage.readVersioned(`jobs/audio/${userId}/${digest}.json`);
        // A later retry can publish a different take under the same digest.
        const saved = clip && JSON.parse(clip.text) as { chargeRef?: string; chargedAt?: number; kind?: string };
        if (saved && saved.chargeRef === ref) {
          if (await store.completeAudio(userId, ref)) this.#deps.recovered?.(userId, ref, saved.chargedAt ?? clock.now(), saved.kind ?? "unknown");
        } else await store.refundAudio(userId, ref);
      } catch (error) {
        log("rendr: could not reconcile audio, will retry", error);
      }
    }
  }

  // Storage alone never proves a clip is paid. Recovery may have refunded
  // its debit while the write was in flight. This also gates cached replays.
  async #readClip(uid: string, text: string): Promise<{ clip: AudioResult; ref?: string; chargedAt?: number } | undefined> {
    const { chargeRef, chargedAt, kind: _kind, ...clip } = JSON.parse(text) as AudioResult & { chargeRef?: string; chargedAt?: number; kind?: string };
    if (chargeRef && !(await this.#deps.store.completeAudio(uid, chargeRef))) return undefined;
    return { clip, ref: chargeRef, chargedAt };
  }

  /**
   * `generated` hears of a new, paid clip, not a saved one handed back again. A saved clip whose first request couldn't
   * confirm its charge is reported again by whichever request or recovery confirms it, with the same ref and time.
   */
  async generate(uid: string, body: Record<string, unknown>, generated?: Generated): Promise<AudioResult> {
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
    if (cached) {
      const saved = await this.#readClip(uid, cached.text);
      if (saved) {
        if (saved.ref && saved.chargedAt !== undefined && clock.now() - saved.chargedAt < UNCONFIRMED_MS) generated?.(saved.ref, saved.chargedAt);
        return label(saved.clip);
      }
    }

    const account = await store.account(uid);
    const credits = audioCredits(request.kind, request.text, request.seconds);
    const price = audioPriceMicros(credits);
    if (account?.subscription) {
      if (account.subscription.credits < credits) throw new CloudError("balance", `This clip needs ${credits} credits. Check Billing. Nothing was generated.`);
    } else if ((account?.balanceMicros ?? 0) < price) {
      throw new CloudError("balance", `This clip costs ${formatUsd(price)} and the Rendr balance is ${formatUsd(account?.balanceMicros ?? 0)}. Check Billing. Nothing was generated.`);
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
    const attempts = history.filter((a) => a.at >= midnight || now - a.at < ATTEMPT_MS);
    if (attempts.some((a) => a.digest === digest && now - a.at < ATTEMPT_MS)) {
      throw new CloudError("scene-not-ready", "This clip was requested recently. Wait for the result before retrying the same request.");
    }
    if (attempts.filter((a) => a.at >= midnight).length >= dailyLimit) throw new CloudError("quota", "This account has reached Rendr's daily audio limit. Try again after midnight UTC.");
    // Take the payment before consuming a daily slot. A lost ledger race releases the debit below.
    const ref = randomUUID();
    const debit = await store.chargeAudio(uid, credits, price, ref, digest);
    if (debit !== "charged") throw new CloudError("balance", "Check your remaining credits or balance. No clip was generated.");
    let saved: AudioResult | undefined;
    try {
      attempts.push({ digest, at: now });
      if (!(await storage.writeIf(ledger, JSON.stringify(attempts), current?.version))) {
        throw new CloudError("scene-not-ready", "Another audio request is in progress. Check your production before retrying.");
      }
      if (clock.now() - now >= ATTEMPT_MS) throw new CloudError("scene-not-ready", "Audio reservation expired. Retry this clip.");
      const result = await new ElevenLabs({ apiKey: config.apiKey, voiceId }, this.#deps.fetch).generate({ ...content, voice });
      const entry = { ...result, chargeRef: ref, chargedAt: now, kind: request.kind };
      // Replace only a known refunded take. Never overwrite a concurrent winner.
      if (await storage.writeIf(file, JSON.stringify(entry), cached?.version)) saved = result;
    } catch (error) {
      await store.refundAudio(uid, ref);
      throw error;
    }
    if (saved) {
      // If confirmation fails, leave the saved attempt for recovery. Only
      // a confirmed charge can be delivered, even on the initial request.
      if (!(await store.completeAudio(uid, ref))) {
        throw new CloudError("scene-not-ready", "This audio reservation was refunded. Retry this clip.");
      }
      generated?.(ref, now);
      return label(saved);
    }
    // A concurrent request published the same take. Only its winner is billable.
    await store.refundAudio(uid, ref);
    const winner = await storage.readVersioned(file);
    const clip = winner && await this.#readClip(uid, winner.text);
    if (!clip) throw new CloudError("unreachable", "Check for an existing take before retrying.");
    return label(clip.clip);
  }
}
