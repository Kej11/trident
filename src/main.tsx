import React from "react";
import ReactDOM from "react-dom/client";
import "@fontsource/dm-mono/400.css";
import "streamdown/styles.css";
import "./styles/fonts.css";
import "./styles/tokens.css";
import "./styles/global.css";
import App from "./App";
import {
  createBootstrapState,
  readPersistedAppState,
} from "./lib/appStorage";
import { loadGatewayChatHistory } from "./lib/chatStream";
import { checkModelServer } from "./lib/modelConnection";
import { buildTranscriptFromGatewayHistory } from "./lib/openclawHistory";
import { loadOpenClawAgentSettings } from "./lib/openclawAgent";

async function bootstrap() {
  const persisted = readPersistedAppState();
  const initialState = createBootstrapState(persisted);

  if (persisted.modelUrl.trim().length > 0) {
    try {
      const result = await checkModelServer(persisted.modelUrl);

      initialState.connectedModelCount = result.modelCount;
      initialState.connectedModelId = result.defaultModelId;
      initialState.connectedModelUrl = result.serverUrl;
      initialState.connectionMessage = `Connected via ${result.endpointUrl}. Using ${result.defaultModelId}. ${result.modelCount} model${result.modelCount === 1 ? "" : "s"} available.`;
      initialState.connectionStatus = "connected";
    } catch (error) {
      initialState.connectionMessage =
        error instanceof Error
          ? error.message
          : "Could not auto-connect to the model server.";
      initialState.connectionStatus = "error";
    }
  }

  try {
    initialState.agentSettings = await loadOpenClawAgentSettings();
  } catch {
    initialState.agentSettings.runtimeStatus = "error";
    initialState.agentSettings.statusMessage =
      "Scribe could not load the local OpenClaw configuration yet.";
  }

  const activeThread = initialState.threads.find(
    (thread) => thread.id === initialState.activeThreadId,
  );

  if (activeThread?.sessionKey) {
    try {
      const history = await loadGatewayChatHistory(activeThread.sessionKey);
      const nextMessages = buildTranscriptFromGatewayHistory(history);

      if (nextMessages.length > 0) {
        activeThread.messages = nextMessages;
      }
    } catch {}
  }

  ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
    <React.StrictMode>
      <App initialState={initialState} />
    </React.StrictMode>,
  );
}

void bootstrap();
