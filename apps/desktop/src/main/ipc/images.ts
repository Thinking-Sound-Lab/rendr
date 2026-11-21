import { existsSync } from "node:fs";
import { pathToFileURL } from "node:url";

import { net, protocol } from "electron";

import { IMAGE_SCHEME } from "../../shared/api.ts";
import type { ViewedImages } from "../viewed-images.ts";

/** Before the app is ready: lets the window load `rendr-image:` like an ordinary image address. */
export function registerImageScheme(): void {
  protocol.registerSchemesAsPrivileged([{ scheme: IMAGE_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
}

/** Serves `rendr-image://local/<path>`, for an image an agent looked at or made, and nothing else. */
export function serveViewedImages(images: ViewedImages): void {
  protocol.handle(IMAGE_SCHEME, (request) => {
    const path = decodeURIComponent(new URL(request.url).pathname.slice(1));
    if (!images.has(path) || !existsSync(path)) return new Response(null, { status: 404 });
    return net.fetch(pathToFileURL(path).href);
  });
}
