export type MessageRole = "system" | "user" | "assistant";
export type ToolMessageState = "pending" | "running" | "completed" | "error";

export interface ThreadSummary {
  id: string;
  title: string;
  active?: boolean;
  activity?: "thinking" | "running";
}

export interface ChatThread {
  agentId?: string;
  id: string;
  title: string;
  messages: ChatMessage[];
  sessionKey?: string;
}

export interface ChatTextMessage {
  kind: "text";
  id: string;
  role: MessageRole;
  content: string;
  status?: "thinking" | "streaming";
}

export interface ChatToolMessage {
  kind: "tool";
  id: string;
  role: "assistant";
  toolCallId: string;
  toolName: string;
  input?: string;
  output?: string;
  state: ToolMessageState;
}

export type ChatMessage = ChatTextMessage | ChatToolMessage;

export function isTextChatMessage(
  message: ChatMessage,
): message is ChatTextMessage {
  return message.kind === "text";
}

export function isToolChatMessage(
  message: ChatMessage,
): message is ChatToolMessage {
  return message.kind === "tool";
}
