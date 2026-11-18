/** Electron prefixes errors thrown in the main process; keep the readable part. */
export function readable(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message.replace(/^Error invoking remote method '[^']+': (Error: )?/, "");
}
