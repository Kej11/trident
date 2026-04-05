import styles from "./Composer.module.css";

type ComposerProps = {
  disabled?: boolean;
  isRunning?: boolean;
  onChange: (value: string) => void;
  onCancel?: () => void;
  onSend: () => void;
  placeholder: string;
  value: string;
};

export function Composer({
  disabled = false,
  isRunning = false,
  onChange,
  onCancel,
  onSend,
  placeholder,
  value,
}: ComposerProps) {
  const actionDisabled = isRunning ? false : disabled || value.trim().length === 0;
  const handlePrimaryAction = isRunning ? onCancel : onSend;

  return (
    <footer className={styles.shell}>
      <div className={styles.composer}>
        <label className={styles.textareaLabel} htmlFor="composer-input">
          Message composer
        </label>
        <textarea
          autoCapitalize="off"
          autoComplete="off"
          autoCorrect="off"
          className={styles.textarea}
          data-gramm="false"
          data-lpignore="true"
          disabled={disabled}
          id="composer-input"
          onChange={(event) => onChange(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              onSend();
            }
          }}
          placeholder={placeholder}
          spellCheck={false}
          value={value}
        />

        <div className={styles.footerRow}>
          <div className={styles.utilityDock}>
            <span className={styles.utilityLabel}>
              {isRunning ? "OpenClaw is working…" : "Shift+Enter for newline"}
            </span>
            <span className={styles.utilityHint}>
              {isRunning ? "Click the spinner to stop" : "Enter to send"}
            </span>
          </div>
          <button
            aria-label={isRunning ? "Stop generation" : "Send message"}
            className={`${styles.sendButton} ${isRunning ? styles.sendButtonRunning : ""}`}
            disabled={actionDisabled}
            onClick={handlePrimaryAction}
            type="button"
          >
            {isRunning ? <span aria-hidden="true" className={styles.spinner} /> : "Send"}
          </button>
        </div>
      </div>
    </footer>
  );
}
