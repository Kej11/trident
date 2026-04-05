import { listen } from "@tauri-apps/api/event";
import { invoke } from "@tauri-apps/api/core";

export type ChatStreamEvent = {
  content?: string;
  error?: string;
  requestId: string;
  type: "thinking" | "delta" | "done" | "error" | "cancelled";
};

export type GatewayHistoryContentPart = {
  type: "text" | "toolCall";
  text?: string;
  id?: string;
  name?: string;
  arguments?: unknown;
};

export type GatewayHistoryMessage = {
  id: string;
  role: "system" | "user" | "assistant" | "toolResult";
  content: GatewayHistoryContentPart[];
  isError?: boolean;
  timestamp?: number;
  toolCallId?: string;
  toolName?: string;
};

export type GatewayChatHistory = {
  messages: GatewayHistoryMessage[];
  sessionKey: string;
  thinkingLevel?: string;
};

type ChatRequestMessage = {
  content: string;
  role: "system" | "user" | "assistant";
};

type StreamSubscriber = (event: ChatStreamEvent) => void;

const subscribers = new Map<string, Set<StreamSubscriber>>();
let listenerReady: Promise<void> | null = null;

function ensureListener() {
  if (!listenerReady) {
    listenerReady = listen<ChatStreamEvent>("chat-stream", (event) => {
      const handlers = subscribers.get(event.payload.requestId);

      if (!handlers) {
        return;
      }

      handlers.forEach((handler) => handler(event.payload));
    }).then(() => undefined);
  }

  return listenerReady;
}

export function subscribeToChatStream(
  requestId: string,
  handler: StreamSubscriber,
) {
  void ensureListener();

  const handlers = subscribers.get(requestId) ?? new Set<StreamSubscriber>();
  handlers.add(handler);
  subscribers.set(requestId, handlers);

  return () => {
    const currentHandlers = subscribers.get(requestId);

    if (!currentHandlers) {
      return;
    }

    currentHandlers.delete(handler);

    if (currentHandlers.size === 0) {
      subscribers.delete(requestId);
    }
  };
}

export async function startGatewayChatStream(
  requestId: string,
  gatewayUrl: string,
  agentId: string,
  sessionKey: string,
  messages: ChatRequestMessage[],
) {
  await ensureListener();

  return invoke("start_gateway_chat_stream", {
    agentId,
    gatewayUrl,
    messages,
    requestId,
    sessionKey,
  });
}

export function cancelGatewayChatStream(requestId: string) {
  return invoke<boolean>("cancel_gateway_chat_stream", {
    requestId,
  });
}

export function loadGatewayChatHistory(sessionKey: string) {
  return invoke<GatewayChatHistory>("load_gateway_chat_history", {
    sessionKey,
  });
}
