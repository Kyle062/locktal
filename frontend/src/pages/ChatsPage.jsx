import { MessageSquare } from "lucide-react";
import Icon from "../components/Icon.jsx";
import DirectChat from "../features/chats/DirectChat.jsx";
import ChatHistory from "../features/chats/ChatHistory.jsx";
import GroupManager from "../features/groups/GroupManager.jsx";

export default function ChatsPage({
  account,
  sessionToken,
  selectedContact,
  onChooseContact,
  historyKey,
  onOpenChatHistory,
  isWide,
  selectedGroup,
  onOpenGroup,
  onGroupsChanged,
}) {
  if (selectedGroup) {
    return (
      <div className="ws-section group-chat-page">
        <GroupManager
          sessionToken={sessionToken}
          account={account}
          groups={[selectedGroup]}
          invitations={[]}
          loading={false}
          error=""
          reloadGroups={onGroupsChanged || (async () => {})}
          onOpenGroup={onOpenGroup}
          initialGroupId={selectedGroup.group_id}
          fullView
        />
      </div>
    );
  }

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
        <p>Pick up a recent chat or find someone with their public key.</p>
      </div>
      {!isWide && (
        <ChatHistory
          sessionToken={sessionToken}
          currentUserId={account?.user_id}
          refreshKey={historyKey}
          onOpenChat={onOpenChatHistory}
        />
      )}
    </div>
  );
}
