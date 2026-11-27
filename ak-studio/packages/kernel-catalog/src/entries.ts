// The capability entries: one per ak-py framework folder, per top-level AKConfig section and per deployment
// target. Every `since` and `until` comes from CHANGELOG.md or a release tag (P2 ruling 22). CHANGELOG.md starts
// at 0.9.0, so a capability that predates it gets 0.9.0 with a comment saying so (the first release tag that has
// it is named there). `drift.test.ts` keeps this list honest against the in-tree ak-py and ak-deployment.
import type { Capability } from "./index";

/** The oldest OAK version Studio supports. */
export const FLOOR = "0.10.0";

/** The newest OAK version this catalog was written for: the in-tree ak-py version (drift.ts checks it). */
export const KNOWN_UP_TO = "0.10.2";

/**
 * Entries whose `since` is above KNOWN_UP_TO: in ak-py but not in a release yet, so their `since` is a stopgap. Each
 * must be confirmed against CHANGELOG.md when its release lands; drift.ts reports it once KNOWN_UP_TO reaches `since`,
 * and catalog.test.ts keeps this list equal to the entries above KNOWN_UP_TO.
 */
export const UNRELEASED: readonly string[] = ["config.authorization"];

// The oldest version CHANGELOG.md lists. A capability from before it gets this `since`.
const OLDEST_LISTED = "0.9.0";

const DOCS = "https://kernel.yaala.ai/docs";

/**
 * OAK's release notes: `Changelog` in ak-py/pyproject.toml. The status bar's version popover and the below-floor
 * banner open it (through `app.openExternal`, whose host list allows it: apps/desktop's security.test.ts pins it).
 */
export const RELEASE_NOTES_URL =
	"https://github.com/yaalalabs/agent-kernel/blob/develop/CHANGELOG.md";

export const CAPABILITIES: readonly Capability[] = [
	// Frameworks. adk, crewai, langgraph, openai, pydanticai and smolagents predate CHANGELOG.md (first tags:
	// v0.2.6, v0.2.6, v0.2.6, v0.2.6, v0.7.0, v0.5.0). claude and maf: CHANGELOG 0.10.0 "Added".
	{
		id: "framework.adk",
		title: "Google ADK",
		since: OLDEST_LISTED,
		docs: `${DOCS}/frameworks/google-adk`,
	},
	{ id: "framework.claude", title: "Claude Agent SDK", since: "0.10.0" },
	{ id: "framework.crewai", title: "CrewAI", since: OLDEST_LISTED },
	{ id: "framework.langgraph", title: "LangGraph", since: OLDEST_LISTED },
	{ id: "framework.maf", title: "Microsoft Agent Framework", since: "0.10.0" },
	{ id: "framework.openai", title: "OpenAI Agents SDK", since: OLDEST_LISTED },
	{ id: "framework.pydanticai", title: "Pydantic AI", since: OLDEST_LISTED },
	{ id: "framework.smolagents", title: "smolagents", since: OLDEST_LISTED },

	// Config sections. Predating CHANGELOG.md (first tags in brackets): session [v0.2.0], api [v0.2.0],
	// a2a [v0.2.0], mcp [v0.2.0], slack [v0.2.3], whatsapp [v0.2.5], messenger [v0.2.5], instagram [v0.2.8],
	// telegram [v0.2.8], gmail [v0.2.9], multimodal [v0.3.0], trace [v0.2.4], guardrail [v0.2.11],
	// logging [v0.4.0], execution [v0.3.0], websocket_api [v0.5.0], sandbox [v0.7.0].
	{ id: "config.session", title: "Session store", since: OLDEST_LISTED },
	{ id: "config.api", title: "REST API", since: OLDEST_LISTED },
	{ id: "config.websocket_api", title: "WebSocket API", since: OLDEST_LISTED },
	{ id: "config.a2a", title: "Agent to Agent (A2A)", since: OLDEST_LISTED },
	{ id: "config.mcp", title: "Model Context Protocol", since: OLDEST_LISTED },
	{ id: "config.slack", title: "Slack", since: OLDEST_LISTED },
	{ id: "config.livekit", title: "LiveKit", since: "0.9.5" }, // CHANGELOG 0.9.5 "Add a LiveKit realtime voice integration".
	{ id: "config.whatsapp", title: "WhatsApp", since: OLDEST_LISTED },
	{ id: "config.messenger", title: "Facebook Messenger", since: OLDEST_LISTED },
	{ id: "config.instagram", title: "Instagram", since: OLDEST_LISTED },
	{ id: "config.telegram", title: "Telegram", since: OLDEST_LISTED },
	{ id: "config.teams", title: "Microsoft Teams", since: "0.9.0" }, // CHANGELOG 0.9.0 "Fixed": adds the `teams` block; tag v0.9.0.
	{ id: "config.gmail", title: "Gmail", since: OLDEST_LISTED },
	{
		id: "config.multimodal",
		title: "Multimodal attachments",
		since: OLDEST_LISTED,
	},
	{ id: "config.thread", title: "Conversation threads", since: "0.9.0" }, // CHANGELOG 0.9.0 (threads enabled by mounting a handler).
	{ id: "config.agui", title: "AG-UI", since: "0.9.0" }, // CHANGELOG 0.9.0 "Add an AG-UI surface".
	{ id: "config.schedule", title: "Scheduled chats", since: "0.9.0" }, // CHANGELOG 0.9.0 "Add scheduled and recurring chats".
	{ id: "config.okf", title: "Open Knowledge Format", since: "0.9.3" }, // CHANGELOG 0.9.3 "Add Open Knowledge Format (OKF) knowledge bases".
	{ id: "config.trace", title: "Tracing", since: OLDEST_LISTED },
	{ id: "config.guardrail", title: "Guardrails", since: OLDEST_LISTED },
	{ id: "config.sandbox", title: "Sandbox", since: OLDEST_LISTED },
	{ id: "config.secret", title: "Secret resolution", since: "0.9.4" }, // CHANGELOG 0.9.4 "Add secret resolution".
	{ id: "config.identity", title: "Identity and access", since: "0.10.0" }, // CHANGELOG 0.10.0 "Add identity and access".
	// UNRELEASED: the `authorization` block is in ak-py after v0.10.2 (changelog.d/603.added.md, PR #1011) and has
	// no tag or CHANGELOG.md entry yet, so its release is not known. 0.10.3 is the next patch version; correct it
	// to the real release when CHANGELOG.md lists it.
	{ id: "config.authorization", title: "Authorization", since: "0.10.3" },
	{
		id: "config.registry",
		title: "Agent registry",
		since: "0.10.2", // CHANGELOG 0.10.2 "Add an agent registry".
	},
	{ id: "config.a2ui", title: "A2UI", since: "0.10.0" }, // CHANGELOG 0.10.0 "Add A2UI support".
	{
		id: "config.execution",
		title: "Execution and queues",
		since: OLDEST_LISTED,
	},
	{ id: "config.logging", title: "Logging", since: OLDEST_LISTED },

	// Deploy targets. Predating CHANGELOG.md (first tags): aws serverless and containerized [v0.2.0], azure both
	// [v0.2.12], gcp both [v0.5.0]. k8s: CHANGELOG 0.9.0 "Helm chart: add the agent-kernel chart".
	{
		id: "deploy.aws.serverless",
		title: "AWS Lambda (serverless)",
		since: OLDEST_LISTED,
	},
	{
		id: "deploy.aws.containerized",
		title: "AWS ECS (containerized)",
		since: OLDEST_LISTED,
	},
	{
		id: "deploy.azure.serverless",
		title: "Azure Functions (serverless)",
		since: OLDEST_LISTED,
		until: "0.10.2", // CHANGELOG 0.10.2 "Breaking changes": Remove Azure Functions support (#984).
		replacedBy: "deploy.azure.containerized",
		note: "Azure Functions is retired: deploy to Azure Container Apps instead.",
		docs: `${DOCS}/deployment/azure-containerized`,
	},
	{
		id: "deploy.azure.containerized",
		title: "Azure Container Apps (containerized)",
		since: OLDEST_LISTED,
	},
	{
		id: "deploy.gcp.serverless",
		title: "GCP Cloud Functions (serverless)",
		since: OLDEST_LISTED,
	},
	{
		id: "deploy.gcp.containerized",
		title: "GCP Cloud Run (containerized)",
		since: OLDEST_LISTED,
	},
	{ id: "deploy.k8s", title: "Kubernetes (Helm chart)", since: "0.9.0" },
];
