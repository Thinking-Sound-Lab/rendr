import type { Machine } from "@rendr/core/catalog";

/** A GPU as the pages name it. */
export const gpuName = ({ gpu }: Pick<Machine, "gpu">) => gpu.replace(" Blackwell", "");

/** Its card turning (`.mp4`), and still (`.webp`): a model of the real one that scripts/gpu-cards.py makes. */
export const gpuCard = (machine: Pick<Machine, "gpu">) => `/art/gpu-${gpuName(machine).toLowerCase().replaceAll(" ", "-")}`;
