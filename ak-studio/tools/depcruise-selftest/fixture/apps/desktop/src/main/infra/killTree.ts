// Allowed: the tree kill may import child_process (taskkill on Windows), here by its bare name.
import { spawn } from "child_process";
export const kill = spawn;
