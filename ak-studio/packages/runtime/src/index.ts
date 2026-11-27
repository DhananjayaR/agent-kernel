// @ak-studio/runtime: the browser-safe services core shared by the desktop main process and the renderer's mock
// transport (pre-flight ruling 9): createCore (core.ts, the one factory both build with), the service registry,
// project scopes, secret masking, the events and stream services, CommandRunner (every process the Studio starts),
// JobService and SessionService, the list of
// feature services (features.ts), and the ports (ProcessLauncher, ProjectFs, Watcher, JobRecordStore, RecentStore, Clock)
// with their in-memory fakes.
// It may import only @ak-studio/contract, @ak-studio/kernel-catalog, zod and itself (no Node built-in, no electron; enforced in
// .dependency-cruiser.cjs). The Node and Electron implementations of the ports live in apps/desktop.
export * from "./capabilities";
export * from "./commands/CommandRunner";
export * from "./commands/CommandsService";
export * from "./commands/lineAssembler";
export * from "./core";
export * from "./events";
export * from "./features";
export type { Log } from "./host";
export * from "./jobs";
export * from "./ports/clock";
export * from "./ports/fakes";
export * from "./ports/jobRecordStore";
export * from "./ports/processLauncher";
export * from "./ports/projectFs";
export * from "./ports/recentStore";
export * from "./ports/watcher";
export * from "./project/detect";
export * from "./project/ProjectService";
export * from "./project/recent";
export * from "./registry";
export * from "./scope";
export * from "./secrets";
export * from "./sessions";
export * from "./streams";
export * from "./toolchain/ToolchainService";
export * from "./toolchain/tools";
