// The framework names Welcome's recent rows show: the catalog's title, or the id for one it does not list.
import { describe, expect, it } from "vitest";
import { frameworkName } from "./frameworks";

describe("frameworkName", () => {
	it("names a listed framework by the catalog's title, and keeps an unknown id as it is", () => {
		expect(frameworkName("openai")).toBe("OpenAI Agents SDK");
		expect(frameworkName("adk")).toBe("Google ADK");
		expect(frameworkName("langgraph")).toBe("LangGraph");
		expect(frameworkName("newframework")).toBe("newframework");
	});
});
