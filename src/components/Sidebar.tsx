import { AnimatePresence, motion } from "motion/react";
import { Cog } from "lucide-react";
import type { AgentRuntimeStatus } from "../types/agent";
import type { ThreadSummary } from "../types/chat";
import {
  disclosureVariants,
  listItemVariants,
  motionTransitions,
} from "../lib/motion";
import tridentLogo from "../assets/scribe-logo.svg";
import type { ModelConnectionStatus } from "../types/model";
import styles from "./Sidebar.module.css";

type SidebarProps = {
  activeView: "threads" | "model" | "agent";
  agentRuntimeStatus: AgentRuntimeStatus;
  collapsed: boolean;
  modelConnectionStatus: ModelConnectionStatus;
  onCreateThread: () => void;
  onDeleteThread: (threadId: string) => void;
  onSelectView: (view: "threads" | "model" | "agent") => void;
  onSelectThread: (threadId: string) => void;
  onToggleSidebar: () => void;
  onToggleThreadsExpanded: () => void;
  threads: ThreadSummary[];
  threadsExpanded: boolean;
};

export function Sidebar({
  activeView,
  agentRuntimeStatus,
  collapsed,
  modelConnectionStatus,
  onCreateThread,
  onDeleteThread,
  onSelectView,
  onSelectThread,
  onToggleSidebar,
  onToggleThreadsExpanded,
  threads,
  threadsExpanded,
}: SidebarProps) {
  const agentDotAnimation =
    agentRuntimeStatus === "reachable"
      ? {
          backgroundColor: "#57d88f",
          opacity: 1,
          scale: 1,
        }
      : agentRuntimeStatus === "offline"
        ? {
            backgroundColor: "#d8ab57",
            opacity: 1,
            scale: 1,
          }
        : agentRuntimeStatus === "error"
          ? {
              backgroundColor: "#a44a4a",
              opacity: 1,
              scale: 1,
            }
          : {
              backgroundColor: "#1a8c72",
              opacity: 0,
              scale: 0.65,
            };
  const dotAnimation =
    modelConnectionStatus === "connected"
      ? {
          backgroundColor: "#57d88f",
          opacity: 1,
          scale: 1,
        }
      : modelConnectionStatus === "checking"
        ? {
            backgroundColor: "#1a8c72",
            opacity: [0.45, 0.95, 0.45],
            scale: [0.9, 1, 0.9],
          }
        : {
            backgroundColor: "#1a8c72",
            opacity: 0,
            scale: 0.65,
          };

  return (
    <aside className={`${styles.sidebar} ${collapsed ? styles.collapsed : ""}`}>
      <div className={styles.header}>
        <div className={styles.topRow}>
          <button
            className={styles.newThreadButton}
            onClick={onCreateThread}
            type="button"
          >
            <span className={styles.newThreadIcon} aria-hidden="true">
              +
            </span>
            {!collapsed ? <span>New thread</span> : null}
          </button>
          <button
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className={styles.iconButton}
            onClick={onToggleSidebar}
            type="button"
          >
            <svg
              aria-hidden="true"
              className={styles.sidebarIcon}
              viewBox="0 0 18 18"
            >
              <rect
                className={styles.sidebarIconFrame}
                height="12"
                rx="2.5"
                width="14"
                x="2"
                y="3"
              />
              <rect
                className={styles.sidebarIconRail}
                height="8"
                rx="1.5"
                width="3"
                x="4"
                y="5"
              />
              <path
                className={styles.sidebarIconDivider}
                d="M8.5 5v8"
              />
            </svg>
          </button>
        </div>
      </div>

      <nav aria-label="Primary navigation" className={styles.nav}>
        <div className={styles.dropdown}>
          <button
            aria-expanded={!collapsed ? threadsExpanded : false}
            className={`${styles.menuButton} ${!collapsed && threadsExpanded ? styles.menuActive : ""}`}
            onClick={onToggleThreadsExpanded}
            type="button"
          >
            <span>{collapsed ? "T" : "Threads"}</span>
            {!collapsed ? (
              <motion.svg
                aria-hidden="true"
                animate={{ rotate: threadsExpanded ? 0 : -90, opacity: threadsExpanded ? 1 : 0.78 }}
                className={styles.dropdownIcon}
                initial={false}
                transition={motionTransitions.micro}
                viewBox="0 0 16 16"
              >
                <path d="M4 6.5 8 10l4-3.5" />
              </motion.svg>
            ) : null}
          </button>

          <AnimatePresence initial={false}>
            {!collapsed && threadsExpanded ? (
              <motion.div
                animate="visible"
                className={styles.threadList}
                exit="exit"
                initial="hidden"
                variants={disclosureVariants}
              >
                {threads.map((thread) => (
                  <motion.div
                    className={`${styles.threadRow} ${thread.active ? styles.threadActive : ""}`}
                    key={thread.id}
                    variants={listItemVariants}
                  >
                    <button
                      className={styles.threadButton}
                      onClick={() => onSelectThread(thread.id)}
                      type="button"
                    >
                      <span className={styles.threadMeta}>
                        <span className={styles.threadTitle}>{thread.title}</span>
                        {thread.activity ? (
                          <motion.span
                            animate={
                              thread.activity === "thinking"
                                ? {
                                    backgroundColor: ["rgba(126, 228, 208, 0.18)", "rgba(126, 228, 208, 0.34)", "rgba(126, 228, 208, 0.18)"],
                                    borderColor: ["rgba(126, 228, 208, 0.18)", "rgba(126, 228, 208, 0.38)", "rgba(126, 228, 208, 0.18)"],
                                  }
                                : {
                                    backgroundColor: ["rgba(87, 216, 143, 0.14)", "rgba(87, 216, 143, 0.28)", "rgba(87, 216, 143, 0.14)"],
                                    borderColor: ["rgba(87, 216, 143, 0.16)", "rgba(87, 216, 143, 0.32)", "rgba(87, 216, 143, 0.16)"],
                                  }
                            }
                            className={styles.threadStatus}
                            transition={{
                              duration: 1.25,
                              ease: "easeInOut",
                              repeat: Number.POSITIVE_INFINITY,
                            }}
                          >
                            <span
                              className={`${styles.threadStatusDot} ${thread.activity === "running" ? styles.threadStatusDotRunning : ""}`}
                            />
                            {thread.activity === "thinking" ? "Thinking" : "Running"}
                          </motion.span>
                        ) : null}
                      </span>
                    </button>
                    <button
                      aria-label={`Delete ${thread.title}`}
                      className={styles.threadDeleteButton}
                      onClick={() => onDeleteThread(thread.id)}
                      type="button"
                    >
                      <svg
                        aria-hidden="true"
                        className={styles.threadDeleteIcon}
                        viewBox="0 0 16 16"
                      >
                        <path d="M6 2.75h4" />
                        <path d="M3.75 4.25h8.5" />
                        <path d="M5.25 4.25v7.25c0 .83.67 1.5 1.5 1.5h2.5c.83 0 1.5-.67 1.5-1.5V4.25" />
                        <path d="M6.75 6.25v4.25" />
                        <path d="M9.25 6.25v4.25" />
                      </svg>
                    </button>
                  </motion.div>
                ))}
              </motion.div>
            ) : null}
          </AnimatePresence>
        </div>

        <button
          aria-pressed={activeView === "model"}
          className={`${styles.menuButton} ${activeView === "model" ? styles.menuActive : ""}`}
          onClick={() => onSelectView("model")}
          type="button"
        >
          <span>{collapsed ? "M" : "Model"}</span>
          <motion.span
            aria-hidden="true"
            animate={dotAnimation}
            className={styles.connectionDot}
            transition={
              modelConnectionStatus === "checking"
                ? {
                    duration: 1.1,
                    ease: "easeInOut",
                    repeat: Number.POSITIVE_INFINITY,
                  }
                : motionTransitions.micro
            }
          />
        </button>

        <button
          aria-pressed={activeView === "agent"}
          className={`${styles.menuButton} ${activeView === "agent" ? styles.menuActive : ""}`}
          onClick={() => onSelectView("agent")}
          type="button"
        >
          <span>{collapsed ? "A" : "Agent"}</span>
          <motion.span
            aria-hidden="true"
            animate={agentDotAnimation}
            className={styles.connectionDot}
            transition={motionTransitions.micro}
          />
        </button>
      </nav>

      <footer className={styles.footer}>
        <div className={styles.brandLockup} aria-label="Scribe" role="img">
          <img alt="" className={styles.brandMark} src={tridentLogo} />
          {!collapsed ? <span className={styles.brandWordmark}>Scribe</span> : null}
        </div>

        <button
          aria-label="Settings"
          className={`${styles.iconButton} ${styles.footerActionButton}`}
          disabled
          title="Settings"
          type="button"
        >
          <Cog aria-hidden="true" className={styles.settingsIcon} size={16} strokeWidth={1.8} />
        </button>
      </footer>
    </aside>
  );
}
