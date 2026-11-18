// Config
export { CONFIG_FILE, DEFAULT_CONFIG, loadConfig, type RendrConfig } from "./config.ts";

// Blender on this computer
export { blenderScriptsDir, findBlender, runBlenderScript } from "./blender/runner.ts";

// Scenes: inspection and pre-render checks
export { checkSceneFile, type SceneCheck } from "./scene/check-file.ts";
export { checkScene, compareVersions, type Issue, type Severity } from "./scene/checks.ts";
export { formatCheck } from "./scene/format.ts";
export { inspectScene } from "./scene/inspect.ts";
export { frameCount, outputSize, type ExternalFile, type SceneReport, type Simulation } from "./scene/report.ts";

// Render planning
export { estimateRender, GUESSED_SECONDS_PER_FRAME, type Estimate } from "./render/estimate.ts";

// Cloud GPU machines
export { bootstrapScript, parseBootLog, type BootReport } from "./cloud/bootstrap.ts";
export { MACHINES, machineSpec, SNAPSHOT_USD_PER_GB_MONTH, type Machine, type MachineType } from "./cloud/catalog.ts";
export { systemClock, type Clock } from "./cloud/clock.ts";
export { CloudError, type CloudErrorCode } from "./cloud/errors.ts";
export { createGpu, type Gpu } from "./cloud/factory.ts";
export { formatGpuStatus, formatSetupPlan, formatSetupResult } from "./cloud/format.ts";
export { GpuService, type GpuServiceDeps, type GpuServiceOptions, type GpuState, type GpuStatus } from "./cloud/gpu-service.ts";
export {
  ALARM_GRACE_MINUTES,
  type DefaultNetwork,
  type GpuImage,
  type IdleAlarm,
  type ImageStore,
  type MachineSnapshot,
  type MachineState,
  type Placement,
  type RenderLaunch,
  type RenderMachines,
} from "./cloud/machine.ts";
export {
  GpuSetup,
  type BaseImage,
  type ImageCatalog,
  type SetupDeps,
  type SetupLaunch,
  type SetupMachines,
  type SetupMachineSnapshot,
  type SetupOptions,
  type SetupPlan,
  type SetupResult,
  type SetupState,
} from "./cloud/setup.ts";
