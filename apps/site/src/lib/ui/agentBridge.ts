import { createAgent, registerTools } from "@ui-sdk/svelte/agent"

type AgentInstance = ReturnType<typeof createAgent>

let sharedAgent: AgentInstance | null = null
let activeRegistrations = 0
let unregisterTools: (() => void) | null = null

export function getUiSdkAgent(): AgentInstance | null {
  if (typeof document === "undefined") return null
  if (!sharedAgent) {
    sharedAgent = createAgent({
      allow: (step) => (step.confirm ? window.confirm(step.confirm) : true),
    })
  }
  return sharedAgent
}

export function mountUiSdkAgent(): () => void {
  const agent = getUiSdkAgent()
  if (!agent) return () => {}

  if (activeRegistrations === 0) {
    // Bridge allow already prompts for data-agent-confirm steps.
    unregisterTools = registerTools(agent, { allow: () => true })
  }
  activeRegistrations += 1

  return () => {
    activeRegistrations = Math.max(0, activeRegistrations - 1)
    if (activeRegistrations === 0 && unregisterTools) {
      unregisterTools()
      unregisterTools = null
    }
  }
}
