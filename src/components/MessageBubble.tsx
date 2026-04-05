import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  CheckCircle2,
  ChevronDown,
  CircleAlert,
  LoaderCircle,
  Wrench,
} from "lucide-react";
import { Streamdown } from "streamdown";
import { motionTransitions } from "../lib/motion";
import {
  isToolChatMessage,
  type ChatMessage,
  type ChatToolMessage,
} from "../types/chat";
import styles from "./MessageBubble.module.css";

type MessageBubbleProps = {
  message: ChatMessage;
};

type ToolMessageBubbleProps = {
  message: ChatToolMessage;
};

function ToolMessageBubble({ message }: ToolMessageBubbleProps) {
  const [expanded, setExpanded] = useState(
    message.state === "running" || message.state === "error",
  );

  const statusLabel =
    message.state === "error"
      ? "Failed"
      : message.state === "running"
        ? "Running"
        : message.state === "pending"
          ? "Queued"
          : "Completed";

  return (
    <article
      className={`${styles.row} ${styles.assistant}`}
      data-message-id={message.id}
    >
      <div className={`${styles.bubble} ${styles.toolBubble}`}>
        <button
          className={styles.toolHeader}
          onClick={() => setExpanded((current) => !current)}
          type="button"
        >
          <span className={styles.toolHeaderMeta}>
            <span className={styles.toolIconWrap} aria-hidden="true">
              <Wrench className={styles.toolIcon} />
            </span>
            <span className={styles.toolTitleBlock}>
              <span className={styles.toolEyebrow}>Tool</span>
              <span className={styles.toolName}>{message.toolName}</span>
            </span>
          </span>
          <span className={styles.toolHeaderActions}>
            <span
              className={`${styles.toolState} ${
                message.state === "error"
                  ? styles.toolStateError
                  : message.state === "running" || message.state === "pending"
                    ? styles.toolStateRunning
                    : styles.toolStateComplete
              }`}
            >
              {message.state === "error" ? (
                <CircleAlert className={styles.toolStateIcon} />
              ) : message.state === "running" || message.state === "pending" ? (
                <motion.span
                  animate={{ rotate: 360 }}
                  className={styles.toolSpinner}
                  transition={{
                    duration: 0.95,
                    ease: "linear",
                    repeat: Number.POSITIVE_INFINITY,
                  }}
                >
                  <LoaderCircle className={styles.toolStateIcon} />
                </motion.span>
              ) : (
                <CheckCircle2 className={styles.toolStateIcon} />
              )}
              <span>{statusLabel}</span>
            </span>
            <motion.span
              animate={{ rotate: expanded ? 0 : -90 }}
              className={styles.toolDisclosure}
              transition={motionTransitions.micro}
            >
              <ChevronDown className={styles.toolDisclosureIcon} />
            </motion.span>
          </span>
        </button>
        <AnimatePresence initial={false}>
          {expanded ? (
            <motion.div
              animate={{ height: "auto", opacity: 1 }}
              className={styles.toolBody}
              exit={{ height: 0, opacity: 0 }}
              initial={{ height: 0, opacity: 0 }}
              transition={motionTransitions.micro}
            >
              {message.input ? (
                <section className={styles.toolSection}>
                  <span className={styles.toolSectionLabel}>Input</span>
                  <pre className={styles.toolCodeBlock}>{message.input}</pre>
                </section>
              ) : null}
              <section className={styles.toolSection}>
                <span className={styles.toolSectionLabel}>Output</span>
                {message.output ? (
                  <div className={styles.toolOutput}>
                    <Streamdown className={styles.markdown} mode="static">
                      {message.output}
                    </Streamdown>
                  </div>
                ) : (
                  <p className={styles.toolPendingText}>
                    Waiting for the tool result.
                  </p>
                )}
              </section>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>
    </article>
  );
}

export function MessageBubble({ message }: MessageBubbleProps) {
  if (isToolChatMessage(message)) {
    return <ToolMessageBubble message={message} />;
  }

  const markdown = message.content;

  return (
    <article
      className={`${styles.row} ${styles[message.role]}`}
      data-message-id={message.id}
    >
      <div className={`${styles.bubble} ${styles[`${message.role}Bubble`]}`}>
        <div className={styles.content}>
          {message.status === "thinking" ? (
            <span className={styles.thinkingText} data-text="Thinking">
              Thinking
            </span>
          ) : (
            <Streamdown
              animated={
                message.status === "streaming"
                  ? {
                      animation: "fadeIn",
                      duration: 120,
                      sep: "word",
                      stagger: 0,
                    }
                  : false
              }
              className={styles.markdown}
              caret={message.status === "streaming" ? "block" : undefined}
              isAnimating={message.status === "streaming"}
              mode={message.status === "streaming" ? "streaming" : "static"}
              parseIncompleteMarkdown
            >
              {markdown}
            </Streamdown>
          )}
        </div>
      </div>
    </article>
  );
}
