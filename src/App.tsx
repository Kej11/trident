import type { CSSProperties } from "react";
import { useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import styles from "./App.module.css";
import { AgentView } from "./components/AgentView";
import { Composer } from "./components/Composer";
import { MessageList } from "./components/MessageList";
import { ModelView } from "./components/ModelView";
import { Sidebar } from "./components/Sidebar";
import type { AppBootstrapState, PersistedAppState } from "./lib/appStorage";
import { writePersistedAppState } from "./lib/appStorage";
import {
  cancelGatewayChatStream,
  loadGatewayChatHistory,
  startGatewayChatStream,
  subscribeToChatStream,
  type ChatStreamEvent,
} from "./lib/chatStream";
import { checkModelServer } from "./lib/modelConnection";
import { toastVariants } from "./lib/motion";
import { buildTranscriptFromGatewayHistory } from "./lib/openclawHistory";
import {
  initializeOpenClawAgentRuntime,
  loadOpenClawAgentSettings,
  saveOpenClawAgentSettings,
  startOpenClawAgentRuntime,
} from "./lib/openclawAgent";
import { composerPlaceholder } from "./mocks/chatData";
import type { OpenClawAgentSettings } from "./types/agent";
import type {
  ChatMessage,
  ChatTextMessage,
  ChatThread,
  ThreadSummary,
} from "./types/chat";
import { isTextChatMessage, isToolChatMessage } from "./types/chat";
import type { ModelConnectionStatus } from "./types/model";

type ToastTone = "success" | "error" | "neutral";

type ToastState = {
  id: number;
  message: string;
  tone: ToastTone;
};

type AppProps = {
  initialState: AppBootstrapState;
};

function createId(prefix: string) {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `${prefix}-${crypto.randomUUID()}`;
  }

  return `${prefix}-${Date.now()}`;
}

function resolveActiveThreadId(threads: ChatThread[], activeThreadId: string) {
  if (threads.some((thread) => thread.id === activeThreadId)) {
    return activeThreadId;
  }

  return threads[0]?.id ?? "";
}

function sanitizeTitleContent(content: string) {
  return content
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/!\[[^\]]*\]\([^)]+\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/^\s*\d+\.\s+/gm, "")
    .replace(/\s+/g, " ")
    .trim();
}

function buildThreadTitle(content: string) {
  const compact = sanitizeTitleContent(content);
  const [firstClause] =
    compact.split(/(?<=[.?!])\s+|[:\n]/).filter((segment) => segment.trim().length > 0);
  const candidate = (firstClause ?? compact).replace(/[.?!,:;]+$/g, "").trim();

  if (candidate.length === 0) {
    return "New thread";
  }

  if (candidate.length <= 42) {
    return candidate;
  }

  return `${candidate.slice(0, 42).trimEnd()}…`;
}

function createGatewaySessionKey(agentId: string, threadId: string) {
  return `agent:${agentId}:trident:${threadId}:${createId("session")}`;
}

function buildLegacyGatewaySessionKey(agentId: string, threadId: string) {
  return `agent:${agentId}:trident:${threadId}`;
}

function resolveGatewaySessionKey(thread: ChatThread, fallbackAgentId: string) {
  const existingSessionKey = thread.sessionKey?.trim();
  const legacySessionKey = buildLegacyGatewaySessionKey(
    thread.agentId?.trim() || fallbackAgentId,
    thread.id,
  );

  if (existingSessionKey && existingSessionKey !== legacySessionKey) {
    return existingSessionKey;
  }

  return createGatewaySessionKey(fallbackAgentId, thread.id);
}

function createEmptyThread(): ChatThread {
  return {
    id: createId("thread"),
    messages: [],
    title: "New thread",
  };
}

function resolveThreadActivity(
  thread: ChatThread,
): ThreadSummary["activity"] | undefined {
  const lastMessage = thread.messages[thread.messages.length - 1];

  if (!lastMessage || !isTextChatMessage(lastMessage)) {
    if (
      lastMessage &&
      isToolChatMessage(lastMessage) &&
      (lastMessage.state === "pending" || lastMessage.state === "running")
    ) {
      return "running";
    }

    return undefined;
  }

  if (lastMessage.status === "thinking") {
    return "thinking";
  }

  if (lastMessage.status === "streaming") {
    return "running";
  }

  return undefined;
}

function moveThreadToTop(threads: ChatThread[], nextThread: ChatThread) {
  return [nextThread, ...threads.filter((thread) => thread.id !== nextThread.id)];
}

function stripTransientMessageState(threads: ChatThread[]): ChatThread[] {
  return threads.map((thread) => ({
    ...thread,
    messages: thread.messages.map((message) => {
      if (isTextChatMessage(message)) {
        const { status, ...persistedMessage } = message;

        return persistedMessage;
      }

      return message;
    }),
  }));
}

function updateThread(
  threads: ChatThread[],
  threadId: string,
  updater: (thread: ChatThread) => ChatThread,
) {
  const currentThread = threads.find((thread) => thread.id === threadId);

  if (!currentThread) {
    return threads;
  }

  return moveThreadToTop(threads, updater(currentThread));
}

function replaceThreadInPlace(
  threads: ChatThread[],
  threadId: string,
  updater: (thread: ChatThread) => ChatThread,
) {
  return threads.map((thread) =>
    thread.id === threadId ? updater(thread) : thread,
  );
}

function updateTextMessage(
  threads: ChatThread[],
  threadId: string,
  messageId: string,
  updater: (message: ChatTextMessage) => ChatTextMessage,
) {
  return updateThread(threads, threadId, (thread) => ({
    ...thread,
    messages: thread.messages.map((message) =>
      message.id === messageId && isTextChatMessage(message)
        ? updater(message)
        : message,
    ),
  }));
}

function buildGatewayMessages(messages: ChatMessage[]) {
  return messages.flatMap((message) =>
    isTextChatMessage(message)
      ? [
          {
            content: message.content,
            role: message.role,
          },
        ]
      : [],
  );
}

function buildConnectionMessage(
  endpointUrl: string,
  modelId: string,
  modelCount: number,
) {
  return `Connected via ${endpointUrl}. Using ${modelId}. ${modelCount} model${modelCount === 1 ? "" : "s"} available.`;
}

function App({ initialState }: AppProps) {
  const initialThreads = initialState.threads;
  const initialActiveThreadId = resolveActiveThreadId(
    initialThreads,
    initialState.activeThreadId,
  );

  const [activeView, setActiveView] = useState<"threads" | "model" | "agent">(
    "threads",
  );
  const [agentSettings, setAgentSettings] = useState<OpenClawAgentSettings>(
    initialState.agentSettings,
  );
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [threadsExpanded, setThreadsExpanded] = useState(true);
  const [chatThreads, setChatThreads] = useState<ChatThread[]>(initialThreads);
  const [activeThreadId, setActiveThreadId] = useState(initialActiveThreadId);
  const [draftMessage, setDraftMessage] = useState("");
  const [modelUrl, setModelUrl] = useState(initialState.modelUrl);
  const [connectedModelUrl, setConnectedModelUrl] = useState<string | null>(
    initialState.connectedModelUrl,
  );
  const [connectedModelCount, setConnectedModelCount] = useState<number | null>(
    initialState.connectedModelCount,
  );
  const [isSendingMessage, setIsSendingMessage] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState<ModelConnectionStatus>(
    initialState.connectionStatus,
  );
  const [connectionMessage, setConnectionMessage] = useState(
    initialState.connectionMessage,
  );
  const [toast, setToast] = useState<ToastState | null>(null);
  const [isAgentInitializing, setIsAgentInitializing] = useState(false);
  const [isAgentStarting, setIsAgentStarting] = useState(false);
  const [isAgentRefreshing, setIsAgentRefreshing] = useState(false);
  const [isAgentSaving, setIsAgentSaving] = useState(false);

  const chatThreadsRef = useRef(initialThreads);
  const activeThreadIdRef = useRef(initialActiveThreadId);
  const modelUrlRef = useRef(initialState.modelUrl);
  const toastIdRef = useRef(0);
  const toastTimeoutRef = useRef<number | null>(null);
  const transcriptRef = useRef<HTMLElement | null>(null);
  const streamCleanupRef = useRef<(() => void) | null>(null);
  const streamAnchorMessageIdRef = useRef<string | null>(null);
  const activeRequestIdRef = useRef<string | null>(null);

  const activeThread =
    chatThreads.find((thread) => thread.id === activeThreadId) ?? null;

  const threadSummaries: ThreadSummary[] = chatThreads.map((thread) => ({
    active: thread.id === activeThread?.id,
    activity: resolveThreadActivity(thread),
    id: thread.id,
    title: thread.title,
  }));

  function persistState(next: Partial<PersistedAppState> = {}) {
    writePersistedAppState({
      activeThreadId: next.activeThreadId ?? activeThreadIdRef.current,
      modelUrl: next.modelUrl ?? modelUrlRef.current,
      threads: stripTransientMessageState(next.threads ?? chatThreadsRef.current),
    });
  }

  function syncThreads(nextThreads: ChatThread[]) {
    chatThreadsRef.current = nextThreads;
    setChatThreads(nextThreads);
  }

  function syncActiveThreadId(nextThreadId: string) {
    activeThreadIdRef.current = nextThreadId;
    setActiveThreadId(nextThreadId);
  }

  function syncModelUrl(nextModelUrl: string) {
    modelUrlRef.current = nextModelUrl;
    setModelUrl(nextModelUrl);
  }

  function scrollTranscriptToBottom(behavior: ScrollBehavior = "auto") {
    window.requestAnimationFrame(() => {
      transcriptRef.current?.scrollTo({
        behavior,
        top: transcriptRef.current.scrollHeight,
      });
    });
  }

  function scrollMessageIntoView(
    messageId: string,
    behavior: ScrollBehavior = "smooth",
  ) {
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        const transcriptElement = transcriptRef.current;
        const messageElement = transcriptElement?.querySelector<HTMLElement>(
          `[data-message-id="${messageId}"]`,
        );

        if (!transcriptElement || !messageElement) {
          return;
        }

        const transcriptRect = transcriptElement.getBoundingClientRect();
        const messageRect = messageElement.getBoundingClientRect();
        const nextTop =
          transcriptElement.scrollTop + (messageRect.top - transcriptRect.top) - 18;

        transcriptElement.scrollTo({
          behavior,
          top: Math.max(0, nextTop),
        });
      });
    });
  }

  function showToast(message: string, tone: ToastTone) {
    const nextToast = {
      id: toastIdRef.current + 1,
      message,
      tone,
    };

    toastIdRef.current = nextToast.id;

    if (toastTimeoutRef.current !== null) {
      window.clearTimeout(toastTimeoutRef.current);
    }

    setToast(nextToast);

    toastTimeoutRef.current = window.setTimeout(() => {
      setToast((current) => (current?.id === nextToast.id ? null : current));
      toastTimeoutRef.current = null;
    }, 2200);
  }

  function cleanupStreamSubscription() {
    streamCleanupRef.current?.();
    streamCleanupRef.current = null;
    streamAnchorMessageIdRef.current = null;
    activeRequestIdRef.current = null;
  }

  async function hydrateThreadFromGatewayHistory(
    threadId: string,
    sessionKey: string,
    options?: {
      preserveSessionKey?: boolean;
    },
  ) {
    try {
      const history = await loadGatewayChatHistory(sessionKey);
      const nextMessages = buildTranscriptFromGatewayHistory(history);

      if (nextMessages.length === 0) {
        return;
      }

      const nextThreads = replaceThreadInPlace(
        chatThreadsRef.current,
        threadId,
        (thread) => ({
        ...thread,
        messages: nextMessages,
        sessionKey: options?.preserveSessionKey === false ? undefined : sessionKey,
        }),
      );

      syncThreads(nextThreads);
      persistState({ threads: nextThreads });

      if (streamAnchorMessageIdRef.current) {
        scrollMessageIntoView(streamAnchorMessageIdRef.current, "auto");
      }
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Could not load the OpenClaw transcript history.";

      setAgentSettings((current) => ({
        ...current,
        statusMessage: message,
      }));
    }
  }

  function handleToggleSidebar() {
    setSidebarCollapsed((current) => !current);
  }

  function handleModelUrlChange(value: string) {
    syncModelUrl(value);
    persistState({ modelUrl: value });
  }

  function handleAgentSettingsChange(next: Partial<OpenClawAgentSettings>) {
    setAgentSettings((current) => ({
      ...current,
      ...next,
    }));
  }

  async function handleRefreshAgentSettings() {
    setIsAgentRefreshing(true);

    try {
      const nextSettings = await loadOpenClawAgentSettings();

      setAgentSettings(nextSettings);
      showToast("Agent settings refreshed", "neutral");
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Could not load the OpenClaw runtime settings.";

      showToast("Agent refresh failed", "error");
      setAgentSettings((current) => ({
        ...current,
        runtimeStatus: "error",
        statusMessage: message,
      }));
    } finally {
      setIsAgentRefreshing(false);
    }
  }

  async function handleInitializeAgentRuntime() {
    setIsAgentInitializing(true);

    try {
      const nextSettings = await initializeOpenClawAgentRuntime(
        modelUrlRef.current,
      );

      setAgentSettings(nextSettings);
      showToast("Agent runtime created", "success");
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Could not create the OpenClaw runtime.";

      showToast("Agent setup failed", "error");
      setAgentSettings((current) => ({
        ...current,
        runtimeStatus: "error",
        statusMessage: message,
      }));
    } finally {
      setIsAgentInitializing(false);
    }
  }

  async function handleStartAgentRuntime() {
    setIsAgentStarting(true);

    try {
      const nextSettings = await startOpenClawAgentRuntime();

      setAgentSettings(nextSettings);
      showToast("Agent runtime started", "success");
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Could not start the OpenClaw runtime.";

      showToast("Agent start failed", "error");
      setAgentSettings((current) => ({
        ...current,
        runtimeStatus: current.configured ? "error" : current.runtimeStatus,
        statusMessage: message,
      }));
    } finally {
      setIsAgentStarting(false);
    }
  }

  async function handleSaveAgentSettings() {
    setIsAgentSaving(true);

    try {
      const nextSettings = await saveOpenClawAgentSettings(agentSettings);

      setAgentSettings(nextSettings);
      showToast("Agent settings saved", "success");
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Could not save the OpenClaw runtime settings.";

      showToast("Agent save failed", "error");
      setAgentSettings((current) => ({
        ...current,
        runtimeStatus: current.configured ? "error" : current.runtimeStatus,
        statusMessage: message,
      }));
    } finally {
      setIsAgentSaving(false);
    }
  }

  async function handleConnectModel() {
    setConnectionStatus("checking");
    setConnectionMessage("Checking the LM Studio server…");

    try {
      const result = await checkModelServer(modelUrlRef.current);
      const nextModelUrl = result.serverUrl;

      syncModelUrl(nextModelUrl);
      setConnectedModelUrl(result.serverUrl);
      setConnectedModelCount(result.modelCount);
      setConnectionStatus("connected");
      setConnectionMessage(
        buildConnectionMessage(
          result.endpointUrl,
          result.defaultModelId,
          result.modelCount,
        ),
      );
      persistState({ modelUrl: nextModelUrl });
      showToast("Model connected", "success");
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Could not reach the model server.";

      setConnectedModelUrl(null);
      setConnectedModelCount(null);
      setConnectionStatus("error");
      setConnectionMessage(message);
      showToast("Model connection failed", "error");
    }
  }

  function handleDisconnectModel() {
    setConnectedModelUrl(null);
    setConnectedModelCount(null);
    setConnectionStatus("idle");
    setConnectionMessage(
      "Use the LM Studio server root URL and Scribe will verify it before connecting.",
    );
    showToast("Model disconnected", "neutral");
  }

  function handleCreateThread() {
    const nextThread = createEmptyThread();
    const nextThreads = [nextThread, ...chatThreadsRef.current];

    syncThreads(nextThreads);
    syncActiveThreadId(nextThread.id);
    persistState({
      activeThreadId: nextThread.id,
      threads: nextThreads,
    });
    setActiveView("threads");
    setSidebarCollapsed(false);
    setThreadsExpanded(true);
    setDraftMessage("");
    showToast("New thread ready", "neutral");
  }

  function handleSelectThread(threadId: string) {
    const nextThread = chatThreadsRef.current.find((thread) => thread.id === threadId);

    syncActiveThreadId(threadId);
    persistState({ activeThreadId: threadId });
    setActiveView("threads");
    scrollTranscriptToBottom();

    if (nextThread?.sessionKey) {
      void hydrateThreadFromGatewayHistory(threadId, nextThread.sessionKey);
    }
  }

  function handleDeleteThread(threadId: string) {
    const remainingThreads = chatThreadsRef.current.filter(
      (thread) => thread.id !== threadId,
    );
    const nextActiveThreadId = resolveActiveThreadId(
      remainingThreads,
      activeThreadIdRef.current === threadId ? "" : activeThreadIdRef.current,
    );

    syncThreads(remainingThreads);
    syncActiveThreadId(nextActiveThreadId);
    persistState({
      activeThreadId: nextActiveThreadId,
      threads: remainingThreads,
    });
    showToast("Thread deleted", "neutral");
  }

  async function handleCancelMessage() {
    const requestId = activeRequestIdRef.current;

    if (!requestId) {
      return;
    }

    try {
      await cancelGatewayChatStream(requestId);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Could not stop the current run.";

      showToast(message, "error");
    }
  }

  function handleStreamEvent(
    threadId: string,
    assistantMessageId: string,
    agentId: string,
    sessionKey: string,
    event: ChatStreamEvent,
  ) {
    const anchorMessageId = streamAnchorMessageIdRef.current;

    if (event.type === "thinking") {
      if (anchorMessageId) {
        scrollMessageIntoView(anchorMessageId, "smooth");
      }
      return;
    }

    if (event.type === "delta" && event.content) {
      const nextThreads = updateTextMessage(
        chatThreadsRef.current,
        threadId,
        assistantMessageId,
        (message) => ({
          ...message,
          content: `${message.content}${event.content ?? ""}`,
          status: "streaming",
        }),
      );

      syncThreads(nextThreads);
      if (anchorMessageId) {
        scrollMessageIntoView(anchorMessageId, "auto");
      }
      return;
    }

    if (event.type === "done") {
      const nextThreads = updateThread(chatThreadsRef.current, threadId, (thread) => ({
        ...thread,
        agentId,
        messages: thread.messages.map((message) =>
          message.id === assistantMessageId && isTextChatMessage(message)
            ? {
                content: (event.content ?? message.content).trim(),
                id: message.id,
                kind: "text",
                role: message.role,
              }
            : message,
        ),
        sessionKey,
      }));

      syncThreads(nextThreads);
      persistState({ threads: nextThreads });
      cleanupStreamSubscription();
      setIsSendingMessage(false);
      void hydrateThreadFromGatewayHistory(threadId, sessionKey);
      if (anchorMessageId) {
        scrollMessageIntoView(anchorMessageId, "auto");
      }
      return;
    }

    if (event.type === "cancelled") {
      const nextThreads = updateThread(chatThreadsRef.current, threadId, (thread) => {
        const assistantMessage = thread.messages.find(
          (message) => message.id === assistantMessageId,
        );
        const partialContent = (
          event.content ??
          (assistantMessage && isTextChatMessage(assistantMessage)
            ? assistantMessage.content
            : "")
        ).trim();

        return {
          ...thread,
          messages:
            partialContent.length > 0
              ? thread.messages.map((message) =>
                  message.id === assistantMessageId &&
                    isTextChatMessage(message)
                  ? {
                      content: partialContent,
                      id: message.id,
                      kind: "text",
                      role: message.role,
                    }
                  : message,
                )
              : thread.messages.filter((message) => message.id !== assistantMessageId),
          sessionKey: undefined,
        };
      });

      syncThreads(nextThreads);
      persistState({ threads: nextThreads });
      cleanupStreamSubscription();
      setIsSendingMessage(false);
      showToast("Generation stopped", "neutral");
      void hydrateThreadFromGatewayHistory(threadId, sessionKey, {
        preserveSessionKey: false,
      });
      if (anchorMessageId) {
        scrollMessageIntoView(anchorMessageId, "auto");
      }
      return;
    }

    if (event.type === "error") {
      const nextThreads = updateThread(chatThreadsRef.current, threadId, (thread) => ({
        ...thread,
        messages: thread.messages.filter((message) => message.id !== assistantMessageId),
        sessionKey: undefined,
      }));

      syncThreads(nextThreads);
      persistState({ threads: nextThreads });
      cleanupStreamSubscription();
      setIsSendingMessage(false);
      setAgentSettings((current) => ({
        ...current,
        statusMessage: event.error ?? current.statusMessage,
      }));
      showToast("Message failed to send", "error");
      if (anchorMessageId) {
        scrollMessageIntoView(anchorMessageId, "auto");
      }
    }
  }

  async function handleSendMessage() {
    const nextContent = draftMessage.trim();

    if (!nextContent || isSendingMessage) {
      return;
    }

    if (!agentSettings.configured) {
      showToast("Create the Agent runtime before sending", "error");
      setActiveView("agent");
      return;
    }

    if (
      agentSettings.runtimeStatus !== "reachable" ||
      agentSettings.gatewayUrl.trim().length === 0
    ) {
      showToast("Start the Agent runtime before sending", "error");
      setActiveView("agent");
      return;
    }

    const userMessage: ChatMessage = {
      content: nextContent,
      id: createId("message"),
      kind: "text",
      role: "user",
    };

    const assistantPlaceholder: ChatMessage = {
      content: "",
      id: createId("assistant"),
      kind: "text",
      role: "assistant",
      status: "thinking",
    };

    const thread = activeThread ?? createEmptyThread();
    const threadAgentId =
      thread.agentId?.trim() || agentSettings.activeAgentId.trim() || "main";
    const threadSessionKey = resolveGatewaySessionKey(thread, threadAgentId);
    const reusedSessionKey =
      thread.sessionKey?.trim() === threadSessionKey ? threadSessionKey : undefined;
    const nextTitle =
      thread.title === "New thread" || thread.messages.length === 0
        ? buildThreadTitle(nextContent)
        : thread.title;
    const requestId = createId("request");
    const uiThread: ChatThread = {
      ...thread,
      agentId: threadAgentId,
      messages: [...thread.messages, userMessage, assistantPlaceholder],
      sessionKey: reusedSessionKey,
      title: nextTitle,
    };
    const persistedThread: ChatThread = {
      ...thread,
      agentId: threadAgentId,
      messages: [...thread.messages, userMessage],
      sessionKey: reusedSessionKey,
      title: nextTitle,
    };
    const nextUiThreads = moveThreadToTop(chatThreadsRef.current, uiThread);
    const nextPersistedThreads = moveThreadToTop(
      chatThreadsRef.current,
      persistedThread,
    );
    const nextActiveThreadId = thread.id;
    const outgoingMessages = buildGatewayMessages(
      reusedSessionKey ? [userMessage] : [...thread.messages, userMessage],
    );

    cleanupStreamSubscription();
    activeRequestIdRef.current = requestId;
    streamAnchorMessageIdRef.current = userMessage.id;
    streamCleanupRef.current = subscribeToChatStream(requestId, (event) => {
      handleStreamEvent(
        nextActiveThreadId,
        assistantPlaceholder.id,
        threadAgentId,
        threadSessionKey,
        event,
      );
    });

    syncThreads(nextUiThreads);
    syncActiveThreadId(nextActiveThreadId);
    persistState({
      activeThreadId: nextActiveThreadId,
      threads: nextPersistedThreads,
    });
    setActiveView("threads");
    setDraftMessage("");
    setIsSendingMessage(true);
    scrollMessageIntoView(userMessage.id, "smooth");

    try {
      await startGatewayChatStream(
        requestId,
        agentSettings.gatewayUrl,
        threadAgentId,
        threadSessionKey,
        outgoingMessages,
      );
    } catch (error) {
      cleanupStreamSubscription();
      setIsSendingMessage(false);

      const nextThreads = updateThread(
        chatThreadsRef.current,
        nextActiveThreadId,
        (threadState) => ({
          ...threadState,
          messages: threadState.messages.filter(
            (message) => message.id !== assistantPlaceholder.id,
          ),
          sessionKey: undefined,
        }),
      );
      const message =
        error instanceof Error ? error.message : "The Gateway request failed.";

      syncThreads(nextThreads);
      persistState({ threads: nextThreads });
      setAgentSettings((current) => ({
        ...current,
        runtimeStatus: current.configured ? "error" : current.runtimeStatus,
        statusMessage: message,
      }));
      showToast("Message failed to send", "error");
    }
  }

  return (
    <main
      className={styles.shell}
      style={{ "--sidebar-width": sidebarCollapsed ? "74px" : "272px" } as CSSProperties}
    >
      <Sidebar
        activeView={activeView}
        agentRuntimeStatus={agentSettings.runtimeStatus}
        collapsed={sidebarCollapsed}
        modelConnectionStatus={connectionStatus}
        onCreateThread={handleCreateThread}
        onDeleteThread={handleDeleteThread}
        onSelectThread={handleSelectThread}
        onSelectView={setActiveView}
        onToggleSidebar={handleToggleSidebar}
        onToggleThreadsExpanded={() => setThreadsExpanded((current) => !current)}
        threads={threadSummaries}
        threadsExpanded={threadsExpanded}
      />
      <section className={styles.workspace}>
        <AnimatePresence mode="sync">
          {toast ? (
            <div className={styles.toastLayer}>
              <motion.div
                animate="visible"
                className={`${styles.toast} ${toast.tone === "success" ? styles.toastSuccess : ""} ${toast.tone === "error" ? styles.toastError : ""}`}
                exit="exit"
                initial="hidden"
                key={toast.id}
                role="status"
                variants={toastVariants}
              >
                {toast.message}
              </motion.div>
            </div>
          ) : null}
        </AnimatePresence>
        {activeView === "threads" ? (
          <>
            <MessageList
              messages={activeThread?.messages ?? []}
              viewportRef={transcriptRef}
            />
            <Composer
              disabled={isSendingMessage}
              isRunning={isSendingMessage}
              onChange={setDraftMessage}
              onCancel={handleCancelMessage}
              onSend={handleSendMessage}
              placeholder={composerPlaceholder}
              value={draftMessage}
            />
          </>
        ) : activeView === "agent" ? (
          <AgentView
            canInitialize={modelUrl.trim().length > 0}
            isInitializing={isAgentInitializing}
            isStarting={isAgentStarting}
            isRefreshing={isAgentRefreshing}
            isSaving={isAgentSaving}
            onChange={handleAgentSettingsChange}
            onInitialize={handleInitializeAgentRuntime}
            onStart={handleStartAgentRuntime}
            onRefresh={handleRefreshAgentSettings}
            onSave={handleSaveAgentSettings}
            settings={agentSettings}
          />
        ) : (
          <ModelView
            connectedModelCount={connectedModelCount}
            connectedModelUrl={connectedModelUrl}
            connectionMessage={connectionMessage}
            connectionStatus={connectionStatus}
            modelUrl={modelUrl}
            onConnectModel={handleConnectModel}
            onDisconnectModel={handleDisconnectModel}
            onModelUrlChange={handleModelUrlChange}
          />
        )}
      </section>
    </main>
  );
}

export default App;
