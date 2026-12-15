import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { createGpu, loadConfig, type ProductionDecision, type Productions } from "@rendr/core";
import { rendrAccount } from "../account.ts";

const HELP = `rendr production: direct one specialist at a time, saving progress in your rendr account

  rendr production start <brief> [--humans] [--narration] [--sound]
  rendr production list
  rendr production status <id> [--stage <approved-stage>]
  rendr production claim   <id> <revision> <stage>
  rendr production submit-group <id> <revision> <stage> --claim <token> --file <handoffs.json>
  rendr production submit  <id> <revision> <stage> --claim <token> --result <handoff> --artifact <path-or-reference> [--shots <count>]
  rendr production approve <id> <revision> <stage>
  rendr production revise  <id> <revision> <stage> --reason <correction> [--from <earlier-stage>]
  rendr production release <id> <revision> <stage> --reason <interruption>

Use the latest revision and next.stage. Reuse one specialist across reviews in each department.
For submit-group, supply a JSON array of {stage, result, artifact} in next.checkpoints order.
Only storyboard requires shots. Plain submit saves just the first checkpoint.
Approval advances to the next stage. Revise invalidates dependent approvals.
Release only after the worker has stopped. These commands do not run agents or start GPUs.
All results are JSON (--json is optional). Run rendr guide animation for the workflow.
`;

export async function productionCommand(
  argv: string[],
  connect: () => Productions = () => createGpu(loadConfig(), { account: rendrAccount() }).productions,
  print: (output: string) => void = (output) => process.stdout.write(output),
): Promise<number> {
  const { positionals, values } = parseArgs({
    args: argv, allowPositionals: true,
    options: {
      humans: { type: "boolean" }, narration: { type: "boolean" }, sound: { type: "boolean" },
      claim: { type: "string" }, file: { type: "string" }, result: { type: "string" }, artifact: { type: "string" }, shots: { type: "string" },
      stage: { type: "string" }, reason: { type: "string" }, from: { type: "string" },
      help: { type: "boolean", short: "h" }, json: { type: "boolean" },
    },
  });
  const [action, id, version, stage] = positionals;
  const usage = () => { print(HELP); return values.help ? 0 : 2; };
  if (!action || values.help) return usage();
  const allowed: Record<string, string[]> = {
    start: ["humans", "narration", "sound"], list: [], status: ["stage"], claim: [], approve: [],
    "submit-group": ["claim", "file"], submit: ["claim", "result", "artifact", "shots"], revise: ["reason", "from"], release: ["reason"],
  };
  if (!Object.hasOwn(allowed, action) || Object.keys(values).some((k) => k !== "json" && !allowed[action]!.includes(k))) return usage();
  let answer;
  if (action === "list" && positionals.length === 1) answer = await connect().list();
  else if (action === "start" && id && positionals.length === 2) {
    answer = await connect().start({ prompt: id, humans: !!values.humans, narration: !!values.narration, sound: !!values.sound });
  } else if (action === "status" && id && positionals.length === 2) answer = await connect().status(id, values.stage);
  else {
    if (!id || !stage || !version || !/^\d+$/.test(version) || positionals.length !== 4) return usage();
    let decision: ProductionDecision;
    if (action === "claim" || action === "approve") decision = { action };
    else if (action === "release" && values.reason) decision = { action, reason: values.reason };
    else if (action === "revise" && values.reason) decision = { action, from: values.from, reason: values.reason };
    else if (action === "submit-group" && values.claim && values.file) {
      const handoffs: unknown = JSON.parse(readFileSync(values.file, "utf8"));
      if (!Array.isArray(handoffs) || !handoffs.every((item) => item && typeof item === "object")) return usage();
      decision = { action: "submit_group", claim: values.claim, handoffs };
    } else if (action === "submit" && values.claim && values.result && values.artifact) {
      decision = {
        action, claim: values.claim, result: values.result, artifact: values.artifact,
        shots: values.shots === undefined ? undefined : Number(values.shots),
      };
    } else return usage();
    answer = await connect().change({ productionId: id, stage, revision: Number(version) }, decision);
  }
  print(`${JSON.stringify(answer, null, 2)}\n`);
  return 0;
}
