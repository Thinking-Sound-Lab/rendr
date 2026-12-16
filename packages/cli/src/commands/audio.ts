import { audioCredits, audioPriceMicros, formatUsd, type AudioRates } from "@rendr/core/account";
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";

import { audioRequest, createGpu, loadConfig, type ProductionAudio } from "@rendr/core";
import { rendrAccount } from "../account.ts";

const HELP = `rendr audio: generate animation audio through Rendr's ElevenLabs account

  rendr audio voices
  rendr audio narration <production-id> --file narration.txt [--voice STYLE] [--yes]
  rendr audio effect <production-id> --file effect.txt --seconds 2 [--yes]
  rendr audio music <production-id> --file music.txt --seconds 20 [--yes]

List narrator styles and profiles with voices. Use --voice jeremy for rhythmic
shorts when listed. Preserve paragraph breaks. Omit --voice for the default.
Run during the claimed narration or sound assignment. Supply only the spoken text or
the sound prompt. Without --yes, check the text and estimate the cost in the units the
signed-in account pays in, sending nothing to ElevenLabs. With --yes, Rendr sends the text
to ElevenLabs and saves an MP3 and, for narration, timed words. No provider login.
A new clip is charged to the account's monthly credits or prepaid balance.
Results are JSON (--json optional). Reuse a clip before requesting another take.
`;

export async function audioCommand(
  argv: string[],
  connect: () => Pick<ProductionAudio, "generate" | "voices"> = () => createGpu(loadConfig(), { account: rendrAccount() }).audio,
  print: (output: string) => void = (output) => process.stdout.write(output),
  rates: () => Promise<AudioRates | undefined> = async () => (await rendrAccount().whoami()).audioRates,
): Promise<number> {
  const { positionals, values } = parseArgs({
    args: argv, allowPositionals: true,
    options: {
      voice: { type: "string" }, file: { type: "string" }, seconds: { type: "string" }, yes: { type: "boolean" },
      help: { type: "boolean", short: "h" }, json: { type: "boolean" },
    },
  });
  if (!values.help && positionals.length === 1 && positionals[0] === "voices" &&
      Object.keys(values).every((option) => option === "json")) {
    print(JSON.stringify(await connect().voices(), null, 2) + "\n");
    return 0;
  }
  if (values.help || positionals.length !== 2 || !values.file) {
    print(HELP);
    return values.help ? 0 : 2;
  }
  const [kind, productionId] = positionals;
  const request = audioRequest({
    kind, productionId, voice: values.voice, text: readFileSync(values.file, "utf8"),
    seconds: values.seconds === undefined ? undefined : Number(values.seconds),
  });
  const result = values.yes ? await connect().generate(request) : {
    kind, productionId, voice: request.voice, characters: request.text.length, seconds: request.seconds,
    ...(await estimate(audioCredits(request.kind, request.text, request.seconds), rates)),
    plan: "No audio requested. Add --yes to send this text to ElevenLabs through Rendr.",
  };
  print(JSON.stringify(result, null, 2) + "\n");
  return 0;
}

/** A clip's cost in the units the account pays in, never both. Checking the text still works signed out, without a cost. */
async function estimate(credits: number, rates: () => Promise<AudioRates | undefined>) {
  const unit = (await rates().catch(() => undefined))?.unit;
  if (unit === "credits") return { estimatedCredits: credits };
  if (unit === "USD") return { estimatedCost: formatUsd(audioPriceMicros(credits)) };
  return { estimate: "Couldn't read this account's audio prices. Check `rendr whoami`." };
}
