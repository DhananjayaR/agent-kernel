// Violation: node:child_process outside the launcher and its tree kill.
import { spawn } from "node:child_process";
export const run = spawn;
