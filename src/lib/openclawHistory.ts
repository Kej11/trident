import type {
  ChatMessage,
  ChatToolMessage,
  ChatTextMessage,
} from "../types/chat";
import type {
  GatewayChatHistory,
  GatewayHistoryContentPart,
  GatewayHistoryMessage,
} from "./chatStream";

function normalizeTextParts(parts: GatewayHistoryContentPart[]) {
  return parts
    .filter((part) => part.type === "text")
    .map((part) => part.text ?? "")
    .join("")
    .trim();
}

function formatToolPayload(payload: unknown) {
  if (payload === null || payload === undefined) {
    return undefined;
  }

  if (typeof payload === "string") {
    const trimmed = payload.trim();

    return trimmed.length > 0 ? trimmed : undefined;
  }

  const serialized = JSON.stringify(payload, null, 2)?.trim();

  return serialized.length > 0 ? serialized : undefined;
}

function createTextMessage(
  id: string,
  role: "system" | "user" | "assistant",
  content: string,
): ChatTextMessage | null {
  const trimmed = content.trim();

  if (trimmed.length === 0) {
    return null;
  }

  return {
    content: trimmed,
    id,
    kind: "text",
    role,
  };
}

function createToolMessage(
  id: string,
  toolCallId: string,
  toolName: string,
  input: unknown,
  output: string | undefined,
  isError: boolean,
): ChatToolMessage {
  return {
    id,
    input: formatToolPayload(input),
    kind: "tool",
    output,
    role: "assistant",
    state: output ? (isError ? "error" : "completed") : "running",
    toolCallId,
    toolName,
  };
}

function collectToolResults(messages: GatewayHistoryMessage[]) {
  const results = new Map<
    string,
    {
      isError: boolean;
      output?: string;
      toolName?: string;
    }
  >();

  messages.forEach((message) => {
    if (message.role !== "toolResult" || !message.toolCallId) {
      return;
    }

    results.set(message.toolCallId, {
      isError: Boolean(message.isError),
      output: normalizeTextParts(message.content),
      toolName: message.toolName,
    });
  });

  return results;
}

export function buildTranscriptFromGatewayHistory(
  history: GatewayChatHistory,
): ChatMessage[] {
  const toolResults = collectToolResults(history.messages);
  const emittedToolCalls = new Set<string>();
  const transcript: ChatMessage[] = [];

  history.messages.forEach((message) => {
    if (message.role === "toolResult") {
      if (!message.toolCallId || emittedToolCalls.has(message.toolCallId)) {
        return;
      }

      transcript.push(
        createToolMessage(
          message.id,
          message.toolCallId,
          message.toolName?.trim() || "Tool",
          undefined,
          normalizeTextParts(message.content) || undefined,
          Boolean(message.isError),
        ),
      );

      return;
    }

    if (
      message.role !== "assistant" &&
      message.role !== "system" &&
      message.role !== "user"
    ) {
      return;
    }

    const messageRole = message.role;
    const pendingText: string[] = [];
    let textIndex = 0;

    const flushText = () => {
      const textMessage = createTextMessage(
        `${message.id}-text-${textIndex}`,
        messageRole,
        pendingText.join(""),
      );

      pendingText.length = 0;
      textIndex += 1;

      if (textMessage) {
        transcript.push(textMessage);
      }
    };

    message.content.forEach((part, partIndex) => {
      if (part.type === "text") {
        pendingText.push(part.text ?? "");
        return;
      }

      if (part.type !== "toolCall") {
        return;
      }

      flushText();

      const toolCallId = part.id?.trim() || `${message.id}-tool-${partIndex}`;
      const toolName =
        part.name?.trim() ||
        toolResults.get(toolCallId)?.toolName?.trim() ||
        "Tool";
      const toolResult = toolResults.get(toolCallId);

      emittedToolCalls.add(toolCallId);
      transcript.push(
        createToolMessage(
          `${message.id}-tool-${toolCallId}`,
          toolCallId,
          toolName,
          part.arguments,
          toolResult?.output,
          Boolean(toolResult?.isError),
        ),
      );
    });

    flushText();
  });

  return transcript;
}
