export type AgentRuntimeStatus =
  | "not_configured"
  | "offline"
  | "reachable"
  | "error";

export interface OpenClawAgentSettings {
  activeAgentId: string;
  agentsMd: string;
  configPath: string;
  configured: boolean;
  gatewayUrl: string;
  heartbeatEvery: string;
  heartbeatIsolatedSession: boolean;
  heartbeatLightContext: boolean;
  heartbeatMd: string;
  heartbeatPrompt: string;
  heartbeatTarget: string;
  runtimeStatus: AgentRuntimeStatus;
  soulMd: string;
  statusMessage: string;
  workspacePath: string;
}
