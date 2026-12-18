// Config
export { CONFIG_FILE, DEFAULT_CONFIG, loadConfig, vcpuLimit, type RendrConfig } from "./config.ts";
export { coreDir, setCoreDir } from "./paths.ts";
export { isLoopbackAddress, isSafeWebAddress } from "./web-address.ts";

// Accounts: signing in to rendr's server, and the server's side of it
export * from "./account/index.ts";
export { RendrApi, type RendrApiOptions } from "./account/client.ts";
export { CREDENTIALS_FILE, LOGIN_FILE, RendrAccount, type LoginResult, type RendrAccountDeps } from "./account/sign-in.ts";

// Product analytics, sent from rendr's servers
export * from "./analytics/index.ts";

// Blender on this computer
export { LocalBlenderPacker, type ScenePacker } from "./blender/pack.ts";
export { LocalBlenderScenes, type SceneReader } from "./blender/scenes.ts";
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
export { bootstrapScript, IMAGE_VERSION, parseBootLog, type BootReport } from "./cloud/bootstrap.ts";
export { CLOUD_BLENDER, MACHINES, MAX_VCPUS_PER_CUSTOMER, machineSpec, SNAPSHOT_USD_PER_GB_MONTH, type Machine, type MachineType } from "./cloud/catalog.ts";
export { systemClock, type Clock } from "./cloud/clock.ts";
export { CloudError, type CloudErrorCode } from "./cloud/errors.ts";
export { AGENT_WAIT_MS, GPUS_UPDATING, isFinished, launchTarget, markCancelled, LISTING_GRACE_MS, machineOutcome, readyImage, startMachine, waitLeft, type LaunchTarget, type MachineOutcome } from "./cloud/one-machine.ts";
export { alreadyDownloaded, downloadFiles } from "./cloud/downloads.ts";
export { describeMachine, machineTypeNamed, withOtherMachines } from "./cloud/capacity.ts";
export { createAdminGpu, createDownloads, createGpu, type AdminGpu, type Gpu, type GpuOptions } from "./cloud/factory.ts";
export { GpuApi, type GpuApiOptions } from "./cloud/rendr/api.ts";
export { RendrAlarm, RendrGpuMachines, RendrImages, RendrJobMachines, RendrNetwork, RendrSetupState } from "./cloud/rendr/machines.ts";
export { GPU_PATHS, type DownloadResponse, type LaunchRequest, type ListResponse, type MachineView, type ReadResponse, type SignedRequest, type UnfinishedResponse } from "./cloud/rendr/protocol.ts";
export { RendrStorage } from "./cloud/rendr/storage.ts";
export { checkKey, SCOPED_TOPS, scopeKey, unscopeKey } from "./cloud/scope.ts";
export {
  MACHINE_CREDENTIALS_PATH,
  STORAGE_ENV_FILE,
  STORAGE_PROXY_ADDRESS,
  STORAGE_PROXY_PORT,
  storagePreamble,
  withStoragePreamble,
  type MachineCredentials,
} from "./cloud/storage-proxy.ts";
export { PART_BYTES, partPlan, sha256Base64, uploadInParts, type SentPart, type UnfinishedUpload, type UploadTransport } from "./cloud/upload.ts";
export { S3Downloads, type CliRelease, type DownloadsPlan } from "./cloud/aws/s3-downloads.ts";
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

// Cloud projects: one .blend, built, previewed and rendered on one GPU machine; model runs and LoRA training on the GPU image
export {
  formatGpuTask,
  formatGpuTaskCancel,
  formatGpuTaskPlan,
  formatProjectCancel,
  formatProjectPlan,
  formatProjectFiles,
  formatProjectRemoved,
  formatProjectRun,
  formatProjectStart,
  formatProjectStop,
  formatProjectUpload,
} from "./project/format.ts";
export {
  CloudProjects,
  type CloudProjectsDeps,
  type CloudProjectsOptions,
  type FrameSpan,
  type ProjectCancel,
  type ProjectFiles,
  type ProjectPlan,
  type ProjectRecord,
  type ProjectRender,
  type ProjectRun,
  type ProjectStart,
  type ProjectStop,
  type ProjectUpload,
  type RunRecord,
} from "./project/projects.ts";
export { projectScript, taskScript, type GpuTaskKind, type ProjectAction } from "./project/scripts.ts";
export {
  GPU_TASK_PROGRAMS,
  GPU_TASKS_ON_IMAGE,
  GpuTasks,
  type GpuTaskCancel,
  type GpuTaskPlan,
  type GpuTaskProgress,
  type GpuTaskRecord,
  type GpuTasksDeps,
  type GpuTasksOptions,
} from "./project/tasks.ts";

// Skills every agent gets
export { ANIMATION_RESOURCES, readGuide } from "./toolbox/guide.ts";
export { prepareToolbox, SKILL_SOURCES, TOOLBOX_DIR, type SkillSource, type Toolbox, type ToolboxOptions } from "./toolbox/skills.ts";

export { AUDIO_KINDS, audioRequest, NARRATORS, ProductionAudio, type AudioRequest, type AudioResult, type NarrationProfile, type Narrator, type Voice, type VoiceCatalog } from "./production/audio.ts";
export { Productions, MAX_SHOTS, SPECIALISTS, type Specialist, type Decision as ProductionDecision } from "./production/productions.ts";
