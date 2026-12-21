import { createHash } from "node:crypto";

/*
 * Product analytics: what customers do (sign up, subscribe, top up, start machines, connect agents), sent from rendr's
 * own servers (the website and the GPU server) to PostHog, keyed by the customer's account id. (The website's page views,
 * which have no account, are the one browser script: apps/site/components/site-analytics.tsx.) Sending never throws and never holds a request up for long: analytics is never a
 * reason for a customer's call to fail.
 */

export interface AnalyticsEvent {
  /** What happened, like "machine started". */
  event: string;
  /** The customer's account id (Supabase's user id), PostHog's distinct_id. */
  userId: string;
  properties?: Record<string, unknown>;
  /** Person properties to set (the latest wins), like their plan. */
  set?: Record<string, unknown>;
  /** Person properties set only the first time, like when they signed up. */
  setOnce?: Record<string, unknown>;
  /** A UUID for this event: PostHog keeps one event per id, so one delivered twice counts once (see eventId). */
  id?: string;
  /** When it happened, ms since the epoch; now if absent. */
  at?: number;
}

export interface Analytics {
  capture(event: AnalyticsEvent): Promise<void>;
}

/** Sends nothing: for tests, and when no PostHog key is set. */
export const noAnalytics: Analytics = { capture: async () => {} };

/** Events the website and GPU server send. Change a name only knowing PostHog's insights use it. */
export const EVENTS = {
  signedUp: "user signed up",
  signedIn: "user signed in",
  heardFrom: "heard from answered",
  cliSignedIn: "cli signed in",
  agentConnected: "agent connected",
  clientActive: "client active",
  mcpToolCalled: "mcp tool called",
  subscriptionCheckout: "subscription checkout started",
  subscriptionUpgrade: "subscription upgrade requested",
  subscribed: "subscription paid",
  subscriptionChanged: "subscription status changed",
  skillsCheckout: "skills checkout started",
  skillsBought: "skills bought",
  topUpCheckout: "top-up checkout started",
  toppedUp: "topped up",
  machineStarted: "machine started",
  machineStopped: "machine stopped",
  audioGenerated: "audio generated",
} as const;

/** A UUID made from `parts`, so the same thing (a machine's start, a payment) always gets the same event id. */
export function eventId(...parts: string[]): string {
  const hex = createHash("sha256").update(parts.join("\u0000")).digest("hex");
  // Shaped as a version 4, variant 1 UUID, which PostHog accepts.
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-${((parseInt(hex[16]!, 16) & 0x3) | 0x8).toString(16)}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export interface PostHogOptions {
  /** The project's API key (phc_…): it can only send events, so it isn't a secret. */
  apiKey: string;
  /** PostHog's ingestion address: https://us.i.posthog.com, or https://eu.i.posthog.com. */
  host?: string;
  fetch?: typeof fetch;
  /** How long one send may take before it's given up. */
  timeoutMs?: number;
  log?: (message: string, error?: unknown) => void;
}

export const DEFAULT_POSTHOG_HOST = "https://us.i.posthog.com";

export class PostHogAnalytics implements Analytics {
  #apiKey: string;
  #url: string;
  #fetch: typeof fetch;
  #timeoutMs: number;
  #log: (message: string, error?: unknown) => void;

  constructor(options: PostHogOptions) {
    this.#apiKey = options.apiKey;
    this.#url = (options.host ?? DEFAULT_POSTHOG_HOST).replace(/\/$/, "") + "/i/v0/e/";
    this.#fetch = options.fetch ?? fetch;
    this.#timeoutMs = options.timeoutMs ?? 3_000;
    this.#log = options.log ?? ((message, error) => console.error(message, error ?? ""));
  }

  async capture(event: AnalyticsEvent): Promise<void> {
    const properties: Record<string, unknown> = { ...event.properties, $lib: "rendr-server" };
    if (event.set) properties.$set = event.set;
    if (event.setOnce) properties.$set_once = event.setOnce;
    try {
      const response = await this.#fetch(this.#url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          api_key: this.#apiKey,
          event: event.event,
          distinct_id: event.userId,
          properties,
          timestamp: new Date(event.at ?? Date.now()).toISOString(),
          ...(event.id ? { uuid: event.id } : {}),
        }),
        signal: AbortSignal.timeout(this.#timeoutMs),
      });
      if (!response.ok) this.#log(`rendr: PostHog answered ${response.status} to "${event.event}"`);
    } catch (error) {
      this.#log(`rendr: couldn't send "${event.event}" to PostHog`, error);
    }
  }
}

/**
 * PostHog when POSTHOG_API_KEY is set (POSTHOG_HOST picks the region, us by default), otherwise nothing. The host must
 * be https, so events never go out in the clear.
 */
export function analyticsFromEnv(env: Record<string, string | undefined> = process.env, log?: PostHogOptions["log"]): Analytics {
  const apiKey = env.POSTHOG_API_KEY?.trim();
  if (!apiKey) return noAnalytics;
  const host = env.POSTHOG_HOST?.trim() || DEFAULT_POSTHOG_HOST;
  if (!/^https:\/\/[^/]+\/?$/.test(host)) throw new Error(`POSTHOG_HOST must be an https address like ${DEFAULT_POSTHOG_HOST}, not ${JSON.stringify(host)}.`);
  return new PostHogAnalytics({ apiKey, host, log });
}
