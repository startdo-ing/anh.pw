/** Every tool the assistant can call, by name. */
import { READ_TOOLS } from "./read"
import type { AssistantTool, ToolRegistry } from "./shared"
import { WRITE_TOOLS } from "./write"

export * from "./shared"
export { READ_TOOLS, WRITE_TOOLS }

export const ASSISTANT_TOOLS: ToolRegistry = new Map<string, AssistantTool>(
  [...READ_TOOLS, ...WRITE_TOOLS].map((tool) => [tool.name, tool]),
)

export const ASSISTANT_TOOL_NAMES: readonly string[] = [...ASSISTANT_TOOLS.keys()]
