import { useState } from "react";
import { LoaderCircle, ShieldBan } from "lucide-react";
import { blockUser } from "./contactsApi.js";
import Icon from "../../components/Icon.jsx";
import ConfirmModal from "../../components/ConfirmModal.jsx";

export default function BlockButton({
  sessionToken,
  userId,
  displayName,
  onBlocked,
  inline = false,
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [confirming, setConfirming] = useState(false);

  async function confirmBlock() {
    if (busy) return;

    setBusy(true);
    setMessage("");

    try {
      await blockUser(sessionToken, userId);
      setMessage("User blocked.");
      setConfirming(false);
      onBlocked?.();
    } catch (error) {
      setMessage(error.message || "Could not block this user.");
    } finally {
      setBusy(false);
    }
  }

  const button = (
    <button type="button" className="secondary danger" onClick={() => setConfirming(true)} disabled={busy}>
      {busy ? <><Icon icon={LoaderCircle} size={15} className="spin" /> Blocking...</> : <><Icon icon={ShieldBan} size={15} /> Block</>}
    </button>
  );

  const modal = (
    <ConfirmModal
      open={confirming}
      title={`Block ${displayName}?`}
      message="Any pending request or accepted contact relationship will be removed. Unblocking later will not restore it."
      confirmLabel="Block"
      danger
      busy={busy}
      onConfirm={confirmBlock}
      onCancel={() => !busy && setConfirming(false)}
    />
  );

  if (inline) {
    return (
      <>
        {button}
        {message && <p className="registration-notice" role="status" style={{ width: "100%" }}>{message}</p>}
        {modal}
      </>
    );
  }

  return (
    <div className="button-row">
      {button}
      {message && <p className="registration-notice" role="status" style={{ width: "100%" }}>{message}</p>}
      {modal}
    </div>
  );
}
