// Allowed: packages/runtime imports smol-toml, the TOML parser KernelService reads pyproject.toml and uv.lock with
// (P2-plan ruling 12).
import { parse } from "smol-toml";
export const usesToml = parse;
