// A framework's name as people read it, from the id the version probe and the recent list keep ("openai" is "OpenAI
// Agents SDK"): the kernel catalog's title for `framework.<id>`, or the id itself for one the catalog does not list
// (a newer OAK's). Welcome's recent rows show it (P2 Task 13); the status bar's version popover may too.
import { KERNEL_CATALOG } from "@ak-studio/kernel-catalog";

/** The framework's title ("OpenAI Agents SDK"), or its id when the catalog has no entry for it. */
export function frameworkName(id: string): string {
	return KERNEL_CATALOG.get(`framework.${id}`)?.title ?? id;
}
