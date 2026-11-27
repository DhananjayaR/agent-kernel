// The Toolchain domain's query keys (architecture.md, "Where each kind of data lives", rule 4): every key the
// domain's hooks use is built from this factory, so a `domain.changed` event for `toolchain` refreshes them all.
// The domain is read by several features, so its hooks live here in shared/, not in one feature.
import { keys } from "../../query/keys";

export const toolchainKeys = keys("toolchain");
