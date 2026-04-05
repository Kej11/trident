import type { RefObject } from "react";
import type { ChatMessage } from "../types/chat";
import { MessageBubble } from "./MessageBubble";
import styles from "./MessageList.module.css";

type MessageListProps = {
  messages: ChatMessage[];
  viewportRef?: RefObject<HTMLElement | null>;
};

export function MessageList({ messages, viewportRef }: MessageListProps) {
  if (messages.length === 0) {
    return (
      <section
        className={styles.list}
        aria-label="Conversation transcript"
        ref={viewportRef}
      >
        <div className={styles.column} />
      </section>
    );
  }

  return (
    <section
      className={styles.list}
      aria-label="Conversation transcript"
      ref={viewportRef}
    >
      <div className={styles.column}>
        {messages.map((message) => (
          <MessageBubble key={message.id} message={message} />
        ))}
      </div>
    </section>
  );
}
