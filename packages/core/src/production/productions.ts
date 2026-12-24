import { randomUUID } from "node:crypto";
import { CloudError } from "../cloud/errors.ts";
import type { JobStorage } from "../cloud/machine.ts";

/** Coordination only. Each client owns its subagent lifecycle. A claim never authorizes GPU spend. */
export interface Brief {
  prompt: string;
  humans: boolean;
  narration: boolean;
  sound: boolean;
}

export const SPECIALISTS = ["art", "animation", "post-production"] as const;
export type Specialist = (typeof SPECIALISTS)[number];
type Department = "director" | Specialist;

interface Checkpoint {
  stage: string;
  task: string;
}

interface Assignment {
  department: Department;
  checkpoints: Checkpoint[];
}

export interface Handoff {
  stage: string;
  result: string;
  artifact: string;
  shots?: number;
}

interface ProductionRecord {
  schema: 2;
  brief: Brief;
  revision: number;
  approved: Handoff[];
  claim?: string;
  pending?: Handoff[];
  correction?: string;
}

// Keep old checkpoint names and revisions, including work already claimed or awaiting review.
type RecordV1 = Omit<ProductionRecord, "schema" | "pending"> & { schema: 1; pending?: Handoff };

export interface Position {
  productionId: string;
  revision: number;
  stage: string;
}

export type Decision =
  | { action: "claim" }
  | { action: "submit"; claim: string; result: string; artifact: string; shots?: number }
  | { action: "submit_group"; claim: string; handoffs: Handoff[] }
  | { action: "approve" }
  | { action: "revise"; reason: string; from?: string }
  | { action: "release"; reason: string };

export const MAX_SHOTS = 60;
const MAX_NOTE = 2048;
const MAX_ARTIFACT = 512;
const ROOT = "projects/productions/";

function invalid(message: string): never {
  throw new CloudError("invalid", message);
}

function field(value: string, label: string, limit: number): string {
  if (typeof value !== "string" || !value.trim() || value.length > limit || value.includes("\0")) {
    invalid(`Give a nonempty ${label} of at most ${limit} characters.`);
  }
  return value.trim();
}

function key(id: string): string {
  if (!/^prod-[0-9a-f]{32}$/.test(id)) invalid("Use the production id returned by production_start.");
  return `${ROOT}${id}.json`;
}

/** Each assignment ends at a director review. A department may span many reviews.
 * Derive the remaining checkpoints from the approved prefix, even after a mid-group revision. */
function assignment({ brief, approved }: ProductionRecord) {
  const groups: Assignment[] = [];
  const group = (department: Department, ...checkpoints: Checkpoint[]) => groups.push({ department, checkpoints });
  const task = (stage: string, task: string) => ({ stage, task });
  group("director",
    task("script", "Read references/storytelling.md. For original shorts, consult references/shorts-script-library.md and select a technique that fits the brief and runtime. Compare openings and payoffs, then revise weak links between visible beats. Preserve locked copy. Record the opening question, payoff, visual direction and estimated timing." +
      (brief.narration ? " Review the spoken draft for clarity and fit before production_audio. Keep staging out of spoken.txt." : " Check that the story reads without narration.")),
    ...(brief.narration ? [task("narration", "Use the user's own recording when the setup names it, timed with scripts/align-voice.py. Otherwise use an approved take or check production_voices for an Eleven v4 profile. Honor voice requests first. Choose jeremy for rhythmic shorts. Preserve line breaks in production_audio. Review the dry take for stress and pauses before storyboarding. Save the voice, profile and timed cues in the handoff.")] : []),
    task("storyboard", "Lock shots to voice or action cues. Record camera targets, contact frames and transitions. Include the shot count."),
  );
  group("art",
    task("assets", "Derive a build list from the board. Record scale, moving parts, grip targets, dependencies and rights."),
    ...(brief.humans ? [task("characters", "Follow references/character-creation.md. Default to semi-realistic humans unless the brief specifies a different style. Reuse a cleared rig or prepare MakeHuman assets and build with MPFB and Rigify. Check the face, clothing, grips and balance in front, side and action previews. Report missing dependencies before changing style.")] : []),
    task("environment", "Check the camera route and shared set at scale. Save the scene version, its project id or local path, and a representative preview."),
  );
  const board = approved.find((item) => item.stage === "storyboard");
  const count = board?.shots ?? 0;
  if (board && (!Number.isInteger(count) || count < 1 || count > MAX_SHOTS)) invalid("Invalid saved shot count.");
  for (let i = 1; i <= count; i++) {
    group("animation",
      task(`shot-${i}-animation`, "Key action and prop contacts to cue frames. Inspect in-between poses and record the end state."),
      task(`shot-${i}-camera`, "Match framing through the cut. Key camera position, aim, roll, lens and focus around the action."),
      task(`shot-${i}-preview`, "Inspect motion, full-size detail and adjacent cut frames. Record exact frame ids and remaining defects."),
    );
  }
  group("animation", task("continuity", "Check cut exposures, word timing, poses and restored production settings. Supply preview evidence and render estimate."));
  group("animation", task("render", "Render approved shots after spending approval, or on the user's computer when the setup says so. Verify every frame and stop idle machines."));
  group("post-production",
    ...(brief.sound ? [task("sound", "Use the user's own music and effect files when they supply them, otherwise production_audio for requested ElevenLabs effects and instrumental music. Align peaks to picture and mix under dialogue.")] : []),
    task("edit", "Conform the approved frame versions, preserve the edit map, and check captions, grade, sound and export."),
  );
  group("director", task("verify", "Decode the story master. Inspect cut sheets, flagged exposures, timing, sound and any requested variants. Return the checked file."));

  let offset = 0;
  for (const { department, checkpoints } of groups) {
    for (const [index, checkpoint] of checkpoints.entries()) {
      if (offset === approved.length) {
        return { ...checkpoint, department, checkpoints: checkpoints.slice(index), reviewAt: checkpoints.at(-1)!.stage };
      }
      if (approved[offset++]!.stage !== checkpoint.stage) invalid("Unexpected checkpoint order in the saved production.");
    }
  }
  if (offset !== approved.length) invalid("Unexpected extra checkpoints in the saved production.");
  return undefined;
}

function handoff({ stage, shots, result, artifact }: Handoff, expected: string): Handoff {
  if (stage !== expected) invalid(`Expected a handoff for ${expected}.`);
  if (stage === "storyboard") {
    if (!shots || !Number.isInteger(shots) || shots < 1 || shots > MAX_SHOTS) {
      invalid(`The storyboard needs a shot count from 1 to ${MAX_SHOTS}.`);
    }
  } else if (shots !== undefined) invalid("Only the storyboard sets the shot count.");
  return {
    stage, shots,
    result: field(result, "handoff", MAX_NOTE),
    artifact: field(artifact, "file or project reference", MAX_ARTIFACT),
  };
}

function view(productionId: string, record: ProductionRecord) {
  const { brief, revision, approved, pending, correction, claim } = record;
  const next = assignment(record);
  const phase = !next ? "done" : pending ? "review" : claim ? "working" : "ready";
  return {
    productionId, revision, phase, next, brief, correction,
    pending: pending?.[0], pendingCheckpoints: pending,
    completed: approved.length, previous: approved.at(-1),
  };
}

function conflict(): never {
  throw new CloudError("scene-not-ready", "Production moved or another director claimed it. Check production_status before continuing.");
}

async function readRecord(store: Pick<JobStorage, "readVersioned">, id: string) {
  const saved = await store.readVersioned(key(id));
  if (!saved) throw new CloudError("not-found", "No such production. List your productions and check the id.");
  const savedRecord: RecordV1 | ProductionRecord = JSON.parse(saved.text);
  const record: ProductionRecord = savedRecord.schema === 1
    ? { ...savedRecord, schema: 2, pending: savedRecord.pending ? [savedRecord.pending] : undefined }
    : savedRecord;
  if (record.schema !== 2 || !Array.isArray(record.approved) || !Number.isSafeInteger(record.revision)) {
    invalid("Cannot read this production. Check the record and rendr version.");
  }
  return { record, version: saved.version };
}

export class Productions {
  /** Read the caller's scoped production on the server before any paid provider request. */
  static async requireAudioStage(store: Pick<JobStorage, "readVersioned">, id: string, stage: "narration" | "sound") {
    const { record } = await readRecord(store, id);
    const state = view(id, record);
    if (state.phase !== "working" || !state.next?.checkpoints.some((item) => item.stage === stage)) {
      invalid(`Generate this audio during the claimed ${stage} assignment. Check production_status.`);
    }
  }

  readonly #store: Pick<JobStorage, "readVersioned" | "writeIf" | "list">;

  constructor(store: Pick<JobStorage, "readVersioned" | "writeIf" | "list">) {
    this.#store = store;
  }

  async start(brief: Brief) {
    const prompt = field(brief.prompt, "brief", 8192);
    const { humans, narration, sound } = brief;
    if (![humans, narration, sound].every((value) => typeof value === "boolean")) invalid("Specify humans, narration and sound.");
    const id = `prod-${randomUUID().replaceAll("-", "")}`;
    const record: ProductionRecord = { schema: 2, brief: { prompt, humans, narration, sound }, revision: 0, approved: [] };
    if (!(await this.#store.writeIf(key(id), JSON.stringify(record), undefined))) conflict();
    return view(id, record);
  }

  async list() {
    return (await this.#store.list(ROOT))
      .filter(({ key }) => /^prod-[0-9a-f]{32}\.json$/.test(key.slice(ROOT.length)))
      .map(({ key, modified }) => ({ productionId: key.slice(ROOT.length, -5), modified }))
      .sort((a, b) => (b.modified?.getTime() ?? 0) - (a.modified?.getTime() ?? 0));
  }

  async status(id: string, stage?: string) {
    const { record } = await readRecord(this.#store, id);
    const handoff = stage ? record.approved.find((step) => step.stage === stage) : undefined;
    if (stage && !handoff) invalid("That stage has no approved handoff. Check production_status.");
    return { ...view(id, record), handoff, stages: record.approved.map((step) => step.stage) };
  }

  /** Conditional writes serialize independent MCP sessions, including a director resuming on another device. */
  async change({ productionId: id, revision, stage }: Position, decision: Decision) {
    const { record, version } = await readRecord(this.#store, id);
    const current = view(id, record);
    if (revision !== current.revision || stage !== current.next?.stage || !current.next) conflict();
    switch (decision.action) {
      case "claim":
        if (current.phase !== "ready") conflict();
        record.claim = randomUUID();
        break;
      case "submit":
      case "submit_group": {
        if (!record.claim || decision.claim !== record.claim) conflict();
        const expected = current.next.checkpoints;
        if (decision.action === "submit_group") {
          if (decision.handoffs.length !== expected.length) invalid("Provide every checkpoint in this assignment, in order.");
          record.pending = decision.handoffs.map((item, index) => handoff(item, expected[index]!.stage));
        } else {
          // A single checkpoint is still supported for interrupted work and older clients.
          record.pending = [handoff({ ...decision, stage }, stage)];
        }
        delete record.claim;
        break;
      }
      case "approve": {
        const pending = record.pending;
        const expected = current.next.checkpoints;
        if (!pending?.length || pending.length > expected.length) conflict();
        record.approved.push(...pending.map((item, index) => handoff(item, expected[index]!.stage)));
        delete record.pending;
        delete record.correction;
        break;
      }
      case "revise": {
        if (!record.pending) conflict();
        const from = decision.from ?? stage;
        if (!record.pending.some((item) => item.stage === from)) {
          const at = record.approved.findIndex((step) => step.stage === from);
          if (at < 0) invalid("Reopen the current or an earlier approved stage.");
          // Downstream approvals depended on the rejected work. The files themselves remain intact.
          record.approved.splice(at);
        }
        record.correction = field(decision.reason, "correction", MAX_NOTE);
        delete record.pending;
        break;
      }
      case "release":
        if (!record.claim) conflict();
        record.correction = field(decision.reason, "reason for interruption", MAX_NOTE);
        delete record.claim;
        break;
      default:
        invalid("Unknown production action.");
    }
    record.revision++;
    if (!(await this.#store.writeIf(key(id), JSON.stringify(record), version))) conflict();
    return { ...view(id, record), claim: record.claim };
  }
}
