// The toolchain check's copy, in one place (the copy rules: sentence case, "Claude Code" only for the installed
// program): each tool's name, and the job's progress labels.
import type { ToolId } from "@ak-studio/contract";

export const toolchainStrings = {
	toolNames: {
		python: "Python",
		uv: "uv",
		git: "git",
		claude: "Claude Code",
		terraform: "Terraform",
		docker: "Docker",
		aws: "AWS CLI",
		az: "Azure CLI",
		gcloud: "Google Cloud CLI",
	} satisfies Record<ToolId, string>,
	checked: (name: string) => `Checked ${name}`,
} as const;
