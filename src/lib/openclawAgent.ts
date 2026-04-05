import { invoke } from "@tauri-apps/api/core";
import type { OpenClawAgentSettings } from "../types/agent";

export function loadOpenClawAgentSettings() {
  return invoke<OpenClawAgentSettings>("load_openclaw_agent_settings");
}

export function initializeOpenClawAgentRuntime(modelUrl: string) {
  return invoke<OpenClawAgentSettings>("initialize_openclaw_agent_runtime", {
    modelUrl,
  });
}

export function startOpenClawAgentRuntime() {
  return invoke<OpenClawAgentSettings>("start_openclaw_agent_runtime");
}

export function saveOpenClawAgentSettings(settings: OpenClawAgentSettings) {
  return invoke<OpenClawAgentSettings>("save_openclaw_agent_settings", {
    settings,
  });
}
