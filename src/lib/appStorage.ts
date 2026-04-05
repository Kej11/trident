import type {
  ChatTextMessage,
  ChatThread,
  ChatToolMessage,
  MessageRole,
  ToolMessageState,
} from "../types/chat";
import type { OpenClawAgentSettings } from "../types/agent";
import type { ModelConnectionStatus } from "../types/model";

const STORAGE_KEY = "trident.app-state";
const DEFAULT_MODEL_URL = "http://127.0.0.1:1234";

export interface PersistedAppState {
  activeThreadId: string;
  modelUrl: string;
  threads: ChatThread[];
}

export interface AppBootstrapState {
  activeThreadId: string;
  agentSettings: OpenClawAgentSettings;
  connectedModelCount: number | null;
  connectedModelId: string | null;
  connectedModelUrl: string | null;
  connectionMessage: string;
  connectionStatus: ModelConnectionStatus;
  modelUrl: string;
  threads: ChatThread[];
}

function normalizeMessageId(value: unknown, threadIndex: number, messageIndex: number) {
  if (typeof value === "string" && value.trim().length > 0) {
    return value;
  }

  return `thread-${threadIndex}-message-${messageIndex}`;
}

function normalizeThreadId(value: unknown, threadIndex: number) {
  if (typeof value === "string" && value.trim().length > 0) {
    return value;
  }

  return `thread-${threadIndex}`;
}

function normalizeContent(value: unknown) {
  if (typeof value === "string") {
    return value;
  }

  if (Array.isArray(value)) {
    return value
      .filter((part): part is string => typeof part === "string")
      .join("\n\n");
  }

  return "";
}

function normalizeToolState(value: unknown): ToolMessageState {
  if (
    value === "pending" ||
    value === "running" ||
    value === "completed" ||
    value === "error"
  ) {
    return value;
  }

  return "completed";
}

function normalizeTextMessage(
  messageRecord: Record<string, unknown>,
  threadIndex: number,
  messageIndex: number,
): ChatTextMessage[] {
  const role = messageRecord.role;
  const content = normalizeContent(messageRecord.content).trim();

  if (role !== "system" && role !== "user" && role !== "assistant") {
    return [];
  }

  if (content.length === 0) {
    return [];
  }

  return [
    {
      content,
      id: normalizeMessageId(messageRecord.id, threadIndex, messageIndex),
      kind: "text",
      role: role as MessageRole,
    },
  ];
}

function normalizeToolMessage(
  messageRecord: Record<string, unknown>,
  threadIndex: number,
  messageIndex: number,
): ChatToolMessage[] {
  const toolName =
    typeof messageRecord.toolName === "string" ? messageRecord.toolName.trim() : "";
  const toolCallId =
    typeof messageRecord.toolCallId === "string"
      ? messageRecord.toolCallId.trim()
      : "";
  const input = normalizeContent(messageRecord.input).trim();
  const output = normalizeContent(messageRecord.output).trim();

  if (toolName.length === 0) {
    return [];
  }

  return [
    {
      id: normalizeMessageId(messageRecord.id, threadIndex, messageIndex),
      input: input.length > 0 ? input : undefined,
      kind: "tool",
      output: output.length > 0 ? output : undefined,
      role: "assistant",
      state: normalizeToolState(messageRecord.state),
      toolCallId:
        toolCallId.length > 0
          ? toolCallId
          : `tool-${threadIndex}-${messageIndex}`,
      toolName,
    },
  ];
}

function normalizeThreads(value: unknown): ChatThread[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.flatMap((thread, threadIndex) => {
    if (!thread || typeof thread !== "object") {
      return [];
    }

    const record = thread as Record<string, unknown>;
    const messages: ChatThread["messages"] = Array.isArray(record.messages)
      ? record.messages.reduce<ChatThread["messages"]>((allMessages, message, messageIndex) => {
          if (!message || typeof message !== "object") {
            return allMessages;
          }

          const messageRecord = message as Record<string, unknown>;
          const nextMessages =
            messageRecord.kind === "tool"
              ? normalizeToolMessage(messageRecord, threadIndex, messageIndex)
              : normalizeTextMessage(messageRecord, threadIndex, messageIndex);

          return [...allMessages, ...nextMessages];
        }, [])
      : [];

    return [
      {
        agentId:
          typeof record.agentId === "string" && record.agentId.trim().length > 0
            ? record.agentId
            : undefined,
        id: normalizeThreadId(record.id, threadIndex),
        messages,
        sessionKey:
          typeof record.sessionKey === "string" &&
          record.sessionKey.trim().length > 0
            ? record.sessionKey
            : undefined,
        title:
          typeof record.title === "string" && record.title.trim().length > 0
            ? record.title
            : `Thread ${threadIndex + 1}`,
      },
    ];
  });
}

function resolveActiveThreadId(threads: ChatThread[], activeThreadId: unknown) {
  if (
    typeof activeThreadId === "string" &&
    threads.some((thread) => thread.id === activeThreadId)
  ) {
    return activeThreadId;
  }

  return threads[0]?.id ?? "";
}

export function createEmptyPersistedState(): PersistedAppState {
  return {
    activeThreadId: "",
    modelUrl: DEFAULT_MODEL_URL,
    threads: [],
  };
}

export function createBootstrapState(
  persisted: PersistedAppState,
): AppBootstrapState {
  return {
    activeThreadId: persisted.activeThreadId,
    agentSettings: {
      activeAgentId: "main",
      agentsMd: "",
      configPath:
        "~/Library/Application Support/com.deetaylor.trident/openclaw/openclaw.json",
      configured: false,
      gatewayUrl: "http://127.0.0.1:18789",
      heartbeatEvery: "",
      heartbeatIsolatedSession: false,
      heartbeatLightContext: true,
      heartbeatMd: "",
      heartbeatPrompt: "",
      heartbeatTarget: "none",
      runtimeStatus: "not_configured",
      soulMd: "",
      statusMessage:
        "OpenClaw is not configured for Scribe yet. The app expects an app-managed runtime root inside Application Support.",
      workspacePath:
        "~/Library/Application Support/com.deetaylor.trident/openclaw/workspace",
    },
    connectedModelCount: null,
    connectedModelId: null,
    connectedModelUrl: null,
    connectionMessage:
      "Use the LM Studio server root URL and Scribe will verify it before connecting.",
    connectionStatus: "idle",
    modelUrl: persisted.modelUrl,
    threads: persisted.threads,
  };
}

export function readPersistedAppState(): PersistedAppState {
  if (typeof window === "undefined") {
    return createEmptyPersistedState();
  }

  const raw = window.localStorage.getItem(STORAGE_KEY);

  if (!raw) {
    return createEmptyPersistedState();
  }

  try {
    const parsed = JSON.parse(raw) as Partial<PersistedAppState>;
    const threads = normalizeThreads(parsed.threads);

    return {
      activeThreadId: resolveActiveThreadId(threads, parsed.activeThreadId),
      modelUrl:
        typeof parsed.modelUrl === "string" && parsed.modelUrl.trim().length > 0
          ? parsed.modelUrl
          : DEFAULT_MODEL_URL,
      threads,
    };
  } catch {
    return createEmptyPersistedState();
  }
}

export function writePersistedAppState(state: PersistedAppState) {
  if (typeof window === "undefined") {
    return;
  }

  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}
