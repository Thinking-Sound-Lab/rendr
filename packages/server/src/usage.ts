import {
  EVENTS,
  eventId,
  machineSpec,
  MICROS_PER_USD,
  noAnalytics,
  type Analytics,
  type AnalyticsEvent,
  type ClientInfo,
  type Clock,
  type MachineRecord,
} from "@rendr/core";

/*
 * What customers do on the GPU server, as product analytics (core's analytics/): which surface and agent they use,
 * machines started and stopped, audio made, remote MCP tools called. Sending happens in the background and never
 * fails or slows a request.
 */

/** A customer counts as active with one client once per this long, so a busy agent sends one event, not thousands. */
export const ACTIVE_EVERY_MS = 60 * 60_000;

const AUDIO_KINDS = new Set(["narration", "effect", "music"]);

export class Usage {
  #analytics: Analytics;
  #clock: Clock;
  /** When each customer and client was last counted active. */
  #active = new Map<string, number>();

  constructor(deps: { analytics?: Analytics; clock: Clock }) {
    this.#analytics = deps.analytics ?? noAnalytics;
    this.#clock = deps.clock;
  }

  #send(event: AnalyticsEvent): void {
    void this.#analytics.capture({ at: this.#clock.now(), ...event });
  }

  /** A customer's request from one client: counted once an hour per client, and kept on their profile. */
  active(uid: string, client: ClientInfo, version?: string | null): void {
    const now = this.#clock.now();
    const key = `${uid}|${client.surface}|${client.agent}`;
    const last = this.#active.get(key);
    if (last !== undefined && now - last < ACTIVE_EVERY_MS) return;
    if (this.#active.size > 50_000) this.#active.clear();
    this.#active.set(key, now);
    const agentic = client.agent !== "none" && client.agent !== "unknown";
    this.#send({
      event: EVENTS.clientActive,
      userId: uid,
      // The same id from both of the server's tasks within one clock hour, so PostHog keeps one.
      id: eventId(EVENTS.clientActive, uid, client.surface, client.agent, String(Math.floor(now / ACTIVE_EVERY_MS))),
      properties: { surface: client.surface, agent: client.agent, uses_agent: agentic, ...(version ? { rendr_version: version } : {}) },
      set: {
        last_surface: client.surface,
        ...(agentic ? { last_agent: client.agent, uses_agent: true } : {}),
        ...(version ? { rendr_version: version } : {}),
      },
      setOnce: { first_surface: client.surface, ...(agentic ? { first_agent: client.agent } : {}) },
    });
  }

  /** A machine rendr started for the customer: once per launch, however often the start is retried. */
  machineStarted(uid: string, launchId: string, machineType: string, kind: string, client: ClientInfo): void {
    this.#send({
      event: EVENTS.machineStarted,
      userId: uid,
      id: eventId(EVENTS.machineStarted, launchId),
      properties: {
        launch_id: launchId,
        machine_type: machineType,
        // "job": a render job's machine; "gpu": a project's or the standalone GPU.
        kind,
        usd_per_hour: machineSpec(machineType)?.usdPerHour,
        surface: client.surface,
        agent: client.agent,
      },
      set: { last_machine_type: machineType },
      setOnce: { first_machine_at: new Date(this.#clock.now()).toISOString() },
    });
  }

  /** A machine that ended: switched off, idled off, or stopped by the meter. */
  machineStopped(row: MachineRecord, reason: string, at: number): void {
    const started = row.launchedAt ?? row.reservedAt;
    const hours = Math.max(0, at - started) / 3_600_000;
    const credits = row.creditsPerHour !== undefined;
    this.#send({
      event: EVENTS.machineStopped,
      userId: row.userId,
      id: eventId(EVENTS.machineStopped, row.launchId),
      at,
      properties: {
        launch_id: row.launchId,
        machine_type: row.machineType,
        kind: row.kind,
        // "gone": it switched itself off or was stopped; "balance": the money ran out; "max-hours": it ran too long.
        reason,
        minutes: Math.round(hours * 60),
        funding: credits ? "plan-credits" : "prepaid",
        ...(credits ? { credits: Math.round(hours * row.creditsPerHour! * 100) / 100 } : { cost_usd: Math.round(hours * row.microsPerHour / MICROS_PER_USD * 100) / 100 }),
      },
    });
  }

  /**
   * A new clip, once per charge (`ref`): a saved clip handed back again isn't counted. Each report of one charge has
   * the same id and time (`at`, when it was charged), so PostHog keeps one.
   */
  audio(uid: string, body: Record<string, unknown>, client: ClientInfo, ref: string, at: number): void {
    const kind = typeof body.kind === "string" && AUDIO_KINDS.has(body.kind) ? body.kind : "unknown";
    this.#send({
      event: EVENTS.audioGenerated, userId: uid, id: eventId(EVENTS.audioGenerated, ref), at,
      properties: { kind, surface: client.surface, agent: client.agent },
    });
  }

  mcpTool(uid: string, tool: string, client: ClientInfo): void {
    this.#send({ event: EVENTS.mcpToolCalled, userId: uid, properties: { tool, surface: client.surface, agent: client.agent } });
  }
}
