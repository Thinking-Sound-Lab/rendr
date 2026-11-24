// Config
export { CONFIG_FILE, DEFAULT_CONFIG, loadConfig, type RendrConfig } from "./config.ts";

// Blender on this computer
export { LocalBlenderPacker, type ScenePacker } from "./blender/pack.ts";
export { blenderScriptsDir, findBlender, runBlenderScript } from "./blender/runner.ts";

// Scenes: inspection and pre-render checks
export { checkSceneFile, type SceneCheck } from "./scene/check-file.ts";
export { checkScene, compareVersions, type Issue, type Severity } from "./scene/checks.ts";
export { formatCheck } from "./scene/format.ts";
export { inspectScene } from "./scene/inspect.ts";
export { frameCount, outputSize, type ExternalFile, type SceneReport, type Simulation, type VideoOutput } from "./scene/report.ts";
export { listUploadFiles, uploadRoots, type UploadRoots } from "./scene/uploads.ts";

// Render planning
export {
  estimateRange,
  estimateRender,
  guessFrameTimes,
  measureFrameTimes,
  TEST_FRAMES,
  type Estimate,
  type FrameTimes,
  type MachineTimes,
} from "./render/estimate.ts";
export { formatEstimate, formatJobProgress, formatRenderPlan } from "./render/format.ts";
export { knownFrameTimes, RENDER_TIMES_FILE, renderTimesKey, RenderTimesFile, type MeasuredTimes, type RenderTimes } from "./render/times.ts";
export { jobScript, type JobScriptOptions } from "./render/job-script.ts";
export {
  RenderJobs,
  splitFrames,
  type Chunk,
  type ChunkState,
  type FrameRange,
  type JobProgress,
  type JobRecord,
  type RenderJobsDeps,
  type RenderJobsOptions,
  type RenderPlan,
  type RenderRequest,
  type VideoState,
} from "./render/jobs.ts";

// Cloud GPU machines
export { GPU_TASK_SOURCES, bootstrapScript, parseBootLog, type BootReport } from "./cloud/bootstrap.ts";
export { CLOUD_BLENDER, MACHINES, machineSpec, SCENE_MACHINE, SNAPSHOT_USD_PER_GB_MONTH, type Machine, type MachineType } from "./cloud/catalog.ts";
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
  type JobLaunch,
  type JobMachines,
  type JobMachineSnapshot,
  type JobStorage,
  type MachineSnapshot,
  type MachineState,
  type Placement,
  type RenderLaunch,
  type RenderMachines,
  type StoredFile,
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

// Cloud projects: one .blend, built by a CPU machine; model runs and LoRA training on the GPU image
export { formatGpuTask, formatGpuTaskPlan, formatProjectPlan, formatProjectRun } from "./project/format.ts";
export {
  CloudProjects,
  type CloudProjectsDeps,
  type CloudProjectsOptions,
  type ProjectPlan,
  type ProjectRecord,
  type ProjectRun,
  type RunRecord,
} from "./project/projects.ts";
export { projectScript, taskScript, type GpuTaskKind, type ProjectAction } from "./project/scripts.ts";
export {
  GPU_TASK_OUTPUT,
  GPU_TASK_PROGRAMS,
  LORA_BASE_MODEL,
  LORA_TRAIN_STEPS,
  GpuTasks,
  type GpuTaskPlan,
  type GpuTaskProgress,
  type GpuTaskRecord,
  type GpuTasksDeps,
  type GpuTasksOptions,
} from "./project/tasks.ts";

// Skills every agent gets
export { prepareToolbox, SKILL_SOURCES, TOOLBOX_DIR, type SkillSource, type Toolbox, type ToolboxOptions } from "./toolbox/skills.ts";
