import { useEffect, useRef } from "react";
import { LoaderCircle, X } from "lucide-react";
import Icon from "./Icon.jsx";

export default function ConfirmModal({
  open,
  title,
  message,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  danger = false,
  busy = false,
  onConfirm,
  onCancel,
}) {
  const cancelRef = useRef(null);

  useEffect(() => {
    if (!open) return;

    cancelRef.current?.focus();

    function handleKeyDown(event) {
      if (event.key === "Escape" && !busy) onCancel?.();
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, busy, onCancel]);

  if (!open) return null;

  return (
    <div
      className="key-dialog-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onCancel?.();
      }}
    >
      <div
        className="key-dialog confirm-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
      >
        <div className="key-dialog-head">
          <h3 id="confirm-dialog-title">{title}</h3>
          <button
            type="button"
            className="key-dialog-close"
            onClick={onCancel}
            disabled={busy}
            aria-label="Close"
          >
            <Icon icon={X} size={18} />
          </button>
        </div>

        <p className="key-dialog-text">{message}</p>

        <div className="key-dialog-actions">
          <button
            ref={cancelRef}
            type="button"
            className="secondary"
            onClick={onCancel}
            disabled={busy}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            className={danger ? "danger" : ""}
            onClick={onConfirm}
            disabled={busy}
          >
            {busy ? (
              <><Icon icon={LoaderCircle} size={15} className="spin" /> Working...</>
            ) : (
              confirmLabel
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
