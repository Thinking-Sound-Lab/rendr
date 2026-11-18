import { parseArgs } from "node:util";

import { checkSceneFile } from "@rendr/core";

export async function checkCommand(argv: string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: { json: { type: "boolean", default: false } },
  });
  const [file] = positionals;
  if (!file) {
    process.stderr.write("Usage: rendr check <file.blend> [--json]\n");
    return 2;
  }
  const result = await checkSceneFile(file);
  process.stdout.write(values.json ? `${JSON.stringify(result, null, 2)}\n` : `${result.summary}\n`);
  return result.readyToRender ? 0 : 1;
}
