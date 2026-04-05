import { AnimatePresence, motion } from "motion/react";
import { motionTransitions, revealVariants } from "../lib/motion";
import type { ModelConnectionStatus } from "../types/model";
import styles from "./ModelView.module.css";

type ModelViewProps = {
  connectedModelCount: number | null;
  connectedModelUrl: string | null;
  connectionMessage: string;
  connectionStatus: ModelConnectionStatus;
  modelUrl: string;
  onConnectModel: () => void | Promise<void>;
  onDisconnectModel: () => void;
  onModelUrlChange: (value: string) => void;
};

export function ModelView({
  connectedModelCount,
  connectedModelUrl,
  connectionMessage,
  connectionStatus,
  modelUrl,
  onConnectModel,
  onDisconnectModel,
  onModelUrlChange,
}: ModelViewProps) {
  const connected = connectionStatus === "connected";
  const checking = connectionStatus === "checking";
  const failed = connectionStatus === "error";

  const statusRowAnimation = connected
    ? {
        backgroundColor: "rgba(87, 216, 143, 0.08)",
        borderColor: "rgba(87, 216, 143, 0.26)",
      }
    : checking
      ? {
          backgroundColor: "rgba(26, 140, 114, 0.06)",
          borderColor: "rgba(26, 140, 114, 0.18)",
        }
      : failed
        ? {
            backgroundColor: "rgba(164, 74, 74, 0.06)",
            borderColor: "rgba(164, 74, 74, 0.22)",
          }
        : {
            backgroundColor: "#f8fcfa",
            borderColor: "rgba(168, 200, 194, 0.52)",
          };

  const statusDotAnimation = connected
    ? {
        backgroundColor: "#57d88f",
        opacity: 1,
        scale: 1,
      }
    : checking
      ? {
          backgroundColor: "#1a8c72",
          opacity: [0.45, 0.95, 0.45],
          scale: [0.9, 1, 0.9],
        }
      : failed
        ? {
            backgroundColor: "#a44a4a",
            opacity: 1,
            scale: 1,
          }
        : {
            backgroundColor: "#a8c8c2",
            opacity: 1,
            scale: 0.92,
          };

  return (
    <section className={styles.panel}>
      <motion.div className={styles.card} layout transition={motionTransitions.layout}>
        <p className={styles.eyebrow}>Model</p>
        <h2 className={styles.title}>Local model connection</h2>
        <p className={styles.copy}>
          Point Scribe at the LM Studio server root URL. The app checks the
          OpenAI-compatible <code className={styles.inlineCode}>/v1/models</code>{" "}
          endpoint before marking the connection live.
        </p>

        <motion.div
          animate={statusRowAnimation}
          className={styles.statusRow}
          layout
          transition={motionTransitions.smooth}
        >
          <motion.span
            animate={statusDotAnimation}
            className={styles.statusDot}
            transition={
              checking
                ? {
                    duration: 1.1,
                    ease: "easeInOut",
                    repeat: Number.POSITIVE_INFINITY,
                  }
                : motionTransitions.micro
            }
          />
          <div>
            <p className={styles.statusText}>
              {connected
                ? "Connected"
                : checking
                  ? "Checking connection"
                  : connectionStatus === "error"
                    ? "Connection failed"
                    : "Not connected"}
            </p>
            <p className={styles.statusMeta}>{connectionMessage}</p>
          </div>
        </motion.div>

        <label className={styles.label} htmlFor="model-url-main">
          LM Studio server URL
        </label>
        <input
          className={styles.input}
          id="model-url-main"
          onChange={(event) => onModelUrlChange(event.currentTarget.value)}
          placeholder="http://127.0.0.1:1234"
          type="url"
          value={modelUrl}
        />

        <motion.div className={styles.footer} layout transition={motionTransitions.layout}>
          <div>
            <p className={styles.statusLabel}>Current connection</p>
            <p className={styles.statusValue}>
              {connectedModelUrl ?? "No active model server"}
            </p>
            <AnimatePresence mode="wait">
              {connected && connectedModelCount !== null ? (
                <motion.p
                  animate="visible"
                  className={styles.connectionMeta}
                  exit="exit"
                  initial="hidden"
                  key="connection-meta"
                  variants={revealVariants}
                >
                  {connectedModelCount} model
                  {connectedModelCount === 1 ? "" : "s"} visible to Scribe
                </motion.p>
              ) : null}
            </AnimatePresence>
          </div>
          <motion.div className={styles.actions} layout transition={motionTransitions.layout}>
            <AnimatePresence initial={false}>
              {connected ? (
                <motion.button
                  animate="visible"
                  className={styles.secondaryButton}
                  disabled={checking}
                  exit="exit"
                  initial="hidden"
                  key="disconnect"
                  onClick={onDisconnectModel}
                  type="button"
                  variants={revealVariants}
                >
                  Disconnect
                </motion.button>
              ) : null}
            </AnimatePresence>
            <button
              className={styles.button}
              disabled={checking || modelUrl.trim().length === 0}
              onClick={onConnectModel}
              type="button"
            >
              {checking ? "Checking…" : connected ? "Reconnect" : "Connect"}
            </button>
          </motion.div>
        </motion.div>
      </motion.div>
    </section>
  );
}
