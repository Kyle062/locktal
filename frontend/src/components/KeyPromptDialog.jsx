import { useEffect, useRef, useState } from "react";
import { Eye, EyeOff, LoaderCircle, X } from "lucide-react";
import Icon from "./Icon.jsx";

export default function KeyPromptDialog({
  title,
  description,
  label,
  placeholder,
  confirmLabel = "Unlock",
  secret = true,
  busy = false,
  error = "",
  onConfirm,
  onClose,
}) {
  const [value, setValue] = useState("");
  const [visible, setVisible] = useState(!secret);
  const inputRef = useRef(null);

  useEffect(() => {
    inputRef.current?.focus();

    function handleKeyDown(event) {
      if (event.key === "Escape" && !busy) onClose();
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [busy, onClose]);

  function handleSubmit(event) {
    event.preventDefault();

    const trimmed = value.trim();
    if (!trimmed || busy) return;

    onConfirm(trimmed);
  }

  return (
    <div
      className="key-dialog-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <div
        className="key-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="key-dialog-title"
      >
        <div className="key-dialog-head">
          <h3 id="key-dialog-title">{title}</h3>
          <button
            type="button"
            className="key-dialog-close"
            onClick={onClose}
            disabled={busy}
            aria-label="Close"
          >
            <Icon icon={X} size={18} />
          </button>
        </div>

        <p className="key-dialog-text">{description}</p>

        <form className="registration-form" onSubmit={handleSubmit}>
          <label htmlFor="key-dialog-input">{label}</label>
          <div className="key-dialog-field">
            <input
              id="key-dialog-input"
              ref={inputRef}
              type={visible ? "text" : "password"}
              value={value}
              onChange={(event) => setValue(event.target.value)}
              maxLength={64}
              autoComplete="off"
              spellCheck={false}
              placeholder={placeholder}
            />
            {secret && (
              <button
                type="button"
                className="key-dialog-eye"
                onClick={() => setVisible((current) => !current)}
                aria-pressed={visible}
                aria-label={visible ? "Hide key" : "Show key"}
              >
                <Icon icon={visible ? EyeOff : Eye} size={16} />
              </button>
            )}
          </div>

          {error && (
            <p className="registration-notice" role="alert">
              {error}
            </p>
          )}

          <div className="key-dialog-actions">
            <button type="button" className="secondary" onClick={onClose} disabled={busy}>
              Cancel
            </button>
            <button type="submit" disabled={busy || !value.trim()}>
              {busy ? (
                <>
                  <Icon icon={LoaderCircle} size={15} className="spin" /> Checking...
                </>
              ) : (
                confirmLabel
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
