// Violation: packages/ui imports @ak-studio/runtime (the services core); a component takes data as props.
import { runtime } from "@ak-studio/runtime";
export const usesRuntime = runtime;
