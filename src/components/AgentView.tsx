import { motion } from "motion/react";
import { motionTransitions } from "../lib/motion";
import type { OpenClawAgentSettings } from "../types/agent";
import styles from "./AgentView.module.css";

type AgentViewProps = {
  canInitialize: boolean;
  isInitializing: boolean;
  isStarting: boolean;
  isRefreshing: boolean;
  isSaving: boolean;
  onChange: (next: Partial<OpenClawAgentSettings>) => void;
  onInitialize: () => void | Promise<void>;
  onStart: () => void | Promise<void>;
  onRefresh: () => void | Promise<void>;
  onSave: () => void | Promise<void>;
  settings: OpenClawAgentSettings;
};

function runtimeCopy(settings: OpenClawAgentSettings) {
  if (settings.runtimeStatus === "reachable") {
    return {
      label: "Runtime reachable",
      tone: "reachable",
    } as const;
  }

  if (settings.runtimeStatus === "offline") {
    return {
      label: "Configured, runtime offline",
      tone: "offline",
    } as const;
  }

  if (settings.runtimeStatus === "error") {
    return {
      label: "Could not inspect runtime",
      tone: "error",
    } as const;
  }

  return {
    label: "OpenClaw not configured",
    tone: "idle",
  } as const;
}

export function AgentView({
  canInitialize,
  isInitializing,
  isStarting,
  isRefreshing,
  isSaving,
  onChange,
  onInitialize,
  onStart,
  onRefresh,
  onSave,
  settings,
}: AgentViewProps) {
  const runtime = runtimeCopy(settings);
  const fieldsDisabled = !settings.configured || isSaving;

  return (
    <section className={styles.panel}>
      <motion.div className={styles.card} layout transition={motionTransitions.layout}>
        <p className={styles.eyebrow}>Agent</p>
        <h2 className={styles.title}>OpenClaw runtime</h2>
        <p className={styles.copy}>
          Keep the local runtime separate from the chat model. The{" "}
          <code className={styles.inlineCode}>Model</code> screen is Scribe’s
          direct local model path; this screen is for the OpenClaw runtime,
          workspace files, and heartbeat behavior inside Scribe’s app-managed{" "}
          <code className={styles.inlineCode}>openclaw/</code> runtime root.
        </p>

        <div className={styles.section}>
          <div className={styles.sectionHeader}>
            <div>
              <p className={styles.sectionLabel}>Runtime</p>
              <h3 className={styles.sectionTitle}>Gateway and workspace</h3>
            </div>
            <div className={styles.actions}>
              {settings.configured ? (
                <button
                  className={styles.secondaryButton}
                  disabled={isStarting || settings.runtimeStatus === "reachable"}
                  onClick={onStart}
                  type="button"
                >
                  {isStarting
                    ? "Starting…"
                    : settings.runtimeStatus === "reachable"
                      ? "Running"
                      : "Start"}
                </button>
              ) : null}
              <button
                className={styles.secondaryButton}
                disabled={isRefreshing}
                onClick={onRefresh}
                type="button"
              >
                {isRefreshing ? "Refreshing…" : "Refresh"}
              </button>
            </div>
          </div>

          <div className={styles.statusRow} data-tone={runtime.tone}>
            <span className={styles.statusDot} />
            <div>
              <p className={styles.statusText}>{runtime.label}</p>
              <p className={styles.statusMeta}>{settings.statusMessage}</p>
            </div>
          </div>

          <div className={styles.metaGrid}>
            <div className={styles.metaItem}>
              <p className={styles.metaLabel}>Gateway</p>
              <p className={styles.metaValue}>{settings.gatewayUrl}</p>
            </div>
            <div className={styles.metaItem}>
              <p className={styles.metaLabel}>Active agent</p>
              <p className={styles.metaValue}>{settings.activeAgentId}</p>
            </div>
            <div className={styles.metaItem}>
              <p className={styles.metaLabel}>Config</p>
              <p className={styles.metaValue}>{settings.configPath}</p>
            </div>
            <div className={styles.metaItem}>
              <p className={styles.metaLabel}>Workspace</p>
              <p className={styles.metaValue}>{settings.workspacePath}</p>
            </div>
          </div>
        </div>

        <div className={styles.section}>
          <div className={styles.sectionHeader}>
            <div>
              <p className={styles.sectionLabel}>Heartbeat</p>
              <h3 className={styles.sectionTitle}>Runtime cadence and context</h3>
            </div>
          </div>

          <div className={styles.grid}>
            <label className={styles.field}>
              <span className={styles.fieldLabel}>Every</span>
              <input
                className={styles.input}
                disabled={fieldsDisabled}
                onChange={(event) =>
                  onChange({ heartbeatEvery: event.currentTarget.value })
                }
                placeholder="e.g. 5m"
                type="text"
                value={settings.heartbeatEvery}
              />
            </label>

            <label className={styles.field}>
              <span className={styles.fieldLabel}>Target</span>
              <input
                className={styles.input}
                disabled={fieldsDisabled}
                onChange={(event) =>
                  onChange({ heartbeatTarget: event.currentTarget.value })
                }
                placeholder="none"
                type="text"
                value={settings.heartbeatTarget}
              />
            </label>
          </div>

          <label className={styles.field}>
            <span className={styles.fieldLabel}>Heartbeat prompt</span>
            <textarea
              className={styles.textarea}
              disabled={fieldsDisabled}
              onChange={(event) =>
                onChange({ heartbeatPrompt: event.currentTarget.value })
              }
              placeholder="Short runtime reminder or maintenance prompt"
              rows={4}
              value={settings.heartbeatPrompt}
            />
          </label>

          <div className={styles.toggleRow}>
            <label className={styles.toggle}>
              <input
                checked={settings.heartbeatLightContext}
                disabled={fieldsDisabled}
                onChange={(event) =>
                  onChange({
                    heartbeatLightContext: event.currentTarget.checked,
                  })
                }
                type="checkbox"
              />
              <span>Light context</span>
            </label>

            <label className={styles.toggle}>
              <input
                checked={settings.heartbeatIsolatedSession}
                disabled={fieldsDisabled}
                onChange={(event) =>
                  onChange({
                    heartbeatIsolatedSession: event.currentTarget.checked,
                  })
                }
                type="checkbox"
              />
              <span>Isolated session</span>
            </label>
          </div>
        </div>

        <div className={styles.section}>
          <div className={styles.sectionHeader}>
            <div>
              <p className={styles.sectionLabel}>Workspace files</p>
              <h3 className={styles.sectionTitle}>Behavior and identity</h3>
            </div>
          </div>

          <label className={styles.field}>
            <span className={styles.fieldLabel}>SOUL.md</span>
            <textarea
              className={styles.editor}
              disabled={fieldsDisabled}
              onChange={(event) => onChange({ soulMd: event.currentTarget.value })}
              placeholder="Agent identity, values, and voice"
              rows={7}
              value={settings.soulMd}
            />
          </label>

          <label className={styles.field}>
            <span className={styles.fieldLabel}>AGENTS.md</span>
            <textarea
              className={styles.editor}
              disabled={fieldsDisabled}
              onChange={(event) =>
                onChange({ agentsMd: event.currentTarget.value })
              }
              placeholder="Agent instructions and runtime conventions"
              rows={6}
              value={settings.agentsMd}
            />
          </label>

          <label className={styles.field}>
            <span className={styles.fieldLabel}>HEARTBEAT.md</span>
            <textarea
              className={styles.editor}
              disabled={fieldsDisabled}
              onChange={(event) =>
                onChange({ heartbeatMd: event.currentTarget.value })
              }
              placeholder="Recurring reminders or background maintenance context"
              rows={5}
              value={settings.heartbeatMd}
            />
          </label>
        </div>

        <div className={styles.footer}>
          <p className={styles.footerNote}>
            {settings.configured
              ? "Edits here write back to Scribe’s app-managed OpenClaw config and workspace files."
              : "Create the app-managed runtime from the current local model first. Once the config exists, this panel manages the runtime and workspace files here."}
          </p>
          {settings.configured ? (
            <button
              className={styles.button}
              disabled={isSaving}
              onClick={onSave}
              type="button"
            >
              {isSaving ? "Saving…" : "Save agent"}
            </button>
          ) : (
            <button
              className={styles.button}
              disabled={!canInitialize || isInitializing}
              onClick={onInitialize}
              type="button"
            >
              {isInitializing ? "Creating…" : "Create runtime"}
            </button>
          )}
        </div>
      </motion.div>
    </section>
  );
}
