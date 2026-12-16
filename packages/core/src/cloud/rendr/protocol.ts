/*
 * The GPU server's API (packages/server), as the rendr command, the MCP server and the app call it (rendr/*.ts). Every
 * call is a POST of JSON with the rendr API key (`Authorization: Bearer rendr_...`) and the command's version header,
 * and answers JSON. An error answers `{ error, code }`, where `code` is a CloudErrorCode and `error` says what to do;
 * clients rebuild the CloudError from those, never from the HTTP status. Keys are the customer's own (`projects/p-1/x`):
 * the server puts them in the customer's folder (../scope.ts). File bodies never pass through the server: it hands out
 * presigned S3 requests.
 */

import type { MachineState } from "../machine.ts";

export const GPU_PATHS = {
  health: "/health",
  audio: "/v1/production/audio",
  voices: "/v1/production/voices",
  // Storage
  prepare: "/v1/storage/prepare",
  read: "/v1/storage/read",
  write: "/v1/storage/write",
  writeIf: "/v1/storage/write-if",
  list: "/v1/storage/list",
  remove: "/v1/storage/remove",
  uploadWhole: "/v1/storage/upload/whole",
  uploadUnfinished: "/v1/storage/upload/unfinished",
  uploadStart: "/v1/storage/upload/start",
  uploadPart: "/v1/storage/upload/part",
  uploadComplete: "/v1/storage/upload/complete",
  download: "/v1/storage/download",
  // Machines
  machines: "/v1/machines/list",
  launch: "/v1/machines/launch",
  terminate: "/v1/machines/remove",
  // What machines start from, read-only
  images: "/v1/cloud/images",
  placements: "/v1/cloud/placements",
  firewall: "/v1/cloud/firewall",
  setup: "/v1/cloud/setup",
} as const;

/** A request to send as is: a presigned S3 address and the headers it was signed with. */
export interface SignedRequest {
  url: string;
  headers: Record<string, string>;
}

export interface ReadResponse {
  found: boolean;
  text?: string;
  version?: string;
  /** ISO 8601. */
  modified?: string;
}

export interface ListResponse {
  files: { key: string; size: number; modified?: string }[];
}

export interface UnfinishedResponse {
  /** `size`: the file size the upload was started for; its parts are signed only for that size. */
  uploads: { uploadId: string; size?: number; parts: { number: number; etag: string; size: number; sha256: string }[] }[];
}

export interface DownloadResponse {
  found: boolean;
  request?: SignedRequest;
}

/** A plain GPU machine (`rendr gpu start`) or a job's (a render job's, a project's or a task's, by its job id). */
export type MachineKind = "gpu" | "job";

export interface MachineView {
  id: string;
  type: string;
  state: MachineState;
  /** ISO 8601, while starting or running. */
  startedAt?: string;
  jobId?: string;
}

export interface LaunchRequest {
  kind: MachineKind;
  /** A new UUID for each start, sent again unchanged when the same start is retried. */
  launchId: string;
  machineType: string;
  subnetId: string;
  jobId?: string;
  /** A job machine's startup script (its #! line first). The server adds the storage preamble. */
  startupScript?: string;
}
