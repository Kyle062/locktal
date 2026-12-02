import { MessageSquare } from "lucide-react";
import Icon from "../../components/Icon.jsx";
import DirectChat from "./DirectChat.jsx";
import ChatHistory from "./ChatHistory.jsx";

export default function ChatsSection({
  account,
  sessionToken,
  selectedContact,
  onChooseContact,
  historyKey,
  onOpenChatHistory,
  isWide,
}) {
  if (selectedContact) {
    return (
      <DirectChat
        key={selectedContact.user_id}
        account={account}
        contact={selectedContact}
        sessionToken={sessionToken}
        onChooseContact={onChooseContact}
      />
    );
  }

  return (
    <div className="ws-section">
      <div className="ws-empty" style={{ minHeight: 220 }}>
        <div className="ws-empty-icon">
          <Icon icon={MessageSquare} size={34} strokeWidth={1.5} />
        </div>
        <h3>Your messages</h3>
        <p>Pick up a recent chat or find someone with their private key.</p>
      </div>
      {!isWide && (
        <ChatHistory
          sessionToken={sessionToken}
          refreshKey={historyKey}
          onOpenChat={onOpenChatHistory}
        />
      )}
    </div>
  );
}
