import { BadgeCheck, Copy, MessageSquare } from "lucide-react";
import ChatHistory from "../features/chats/ChatHistory.jsx";
import Icon from "./Icon.jsx";

export default function RightDetailsPanel({
  selectedContact,
  contactProfile,
  publicKey,
  keyError,
  hasPublicKey,
  onCopyPublicKey,
  isWide,
  historyKey,
  onOpenChatHistory,
  sessionToken,
  currentUserId,
}) {
  return (
    <aside className="ws-aside" aria-label="Details">
      <div className="ws-card centered">
        <div className="ws-card-icon">
          <Icon icon={MessageSquare} size={22} />
        </div>
        <h3>
          {selectedContact
            ? selectedContact.display_name
            : "No active conversation"}
        </h3>
        <p>
          {selectedContact
            ? "Active direct chat."
            : "Select a contact to start chatting."}
        </p>
        {selectedContact && contactProfile?.fingerprint && (
          <p className="ws-id" title="Contact public key fingerprint">
            Key fingerprint: {contactProfile.fingerprint}
          </p>
        )}
      </div>

      <div className="ws-card">
        <h3>
          <Icon icon={BadgeCheck} size={16} /> Your public key
        </h3>
        <p className="ws-key">
          {publicKey || (keyError ? "Unavailable" : "Loading...")}
        </p>
        <button
          type="button"
          className="secondary"
          disabled={!hasPublicKey}
          onClick={onCopyPublicKey}
        >
          <Icon icon={Copy} size={15} /> Copy key
        </button>
        <p>Share this publicly so anyone can find your profile.</p>
      </div>

      <div className="ws-aside-history">
        {isWide && (
          <ChatHistory
            sessionToken={sessionToken}
            currentUserId={currentUserId}
            refreshKey={historyKey}
            onOpenChat={onOpenChatHistory}
          />
        )}
      </div>
    </aside>
  );
}
