import { useEffect, useState } from "react";
import { Info } from "lucide-react";

import "../styles/registration.css";
import "../styles/workspace.css";

import Sidebar from "../components/Sidebar.jsx";
import KeyPromptDialog from "../components/KeyPromptDialog.jsx";
import RightDetailsPanel from "../components/RightDetailsPanel.jsx";
import Icon from "../components/Icon.jsx";
import ChatsPage from "./ChatsPage.jsx";
import ContactsPage from "./ContactsPage.jsx";
import GroupsPage from "./GroupsPage.jsx";
import NotificationsPage from "./NotificationsPage.jsx";
import NotificationCenter from "../features/notifications/NotificationCenter.jsx";
import ProfilePage from "./ProfilePage.jsx";
import useChatSection from "../features/chats/useChatSection.js";
import useContactsSection from "../features/contacts/useContactsSection.js";
import useProfileSection from "../features/profile/useProfileSection.js";
import { useRealtime } from "../hooks/useRealtime.js";
import useMediaQuery from "../hooks/useMediaQuery.js";
import { ensureCurrentDeviceEncryptionKey } from "../services/e2eeApi.js";
import {
  connectRealtime,
  disconnectRealtime,
  getRealtimeStatus,
} from "../services/realtimeClient.js";

const SECTION_TITLES = {
  chats: "Chats",
  contacts: "Contacts",
  groups: "Groups",
  notifications: "Notifications",
  settings: "Profile",
};

export default function WorkspacePage({
  account,
  sessionToken,
  onLogout,
  onCurrentDeviceRevoked,
  busy,
  message,
  theme,
  onThemeChange,
}) {
  const [section, setSection] = useState("chats");
  const [selectedGroup, setSelectedGroup] = useState(null);
  const [liveStatus, setLiveStatus] = useState(getRealtimeStatus);
  const isWide = useMediaQuery("(min-width: 1101px)");

  const chats = useChatSection({ sessionToken });
  const contacts = useContactsSection();
  const profile = useProfileSection({ sessionToken });

  useEffect(() => {
    connectRealtime(sessionToken);
    setLiveStatus(getRealtimeStatus());

    return () => {
      disconnectRealtime();
    };
  }, [sessionToken]);

  useEffect(() => {
    if (!sessionToken || !account?.user_id) return;

    ensureCurrentDeviceEncryptionKey(sessionToken, account.user_id).catch(() => {
      // Legacy devices keep working; encryption-key publishing can retry on send.
    });
  }, [sessionToken, account?.user_id]);

  useRealtime((event) => {
    if (event.type === "realtime_unauthorized") {
      onCurrentDeviceRevoked();
      return;
    }

    if (event.type === "realtime_status") {
      setLiveStatus(event.status);
    }
  });

  function openChat(contact) {
    setSelectedGroup(null);
    chats.openChat(contact);
    setSection("chats");
  }

  function openGroup(group) {
    setSelectedGroup(group);
    setSection("chats");
  }

  return (
    <div className="workspace" data-theme={theme}>
      <Sidebar
        section={section}
        onSelect={setSection}
        theme={theme}
        onThemeChange={onThemeChange}
        account={account}
        onLogout={onLogout}
        logoutBusy={busy}
      />

      <div className="ws-main">
        <header className="ws-header">
          <h2>{SECTION_TITLES[section]}</h2>
          <div className="ws-header-actions">
            <NotificationCenter
              sessionToken={sessionToken}
              onOpenNotifications={() => setSection("notifications")}
            />
            <span
              className={
                "ws-live-pill" +
                (liveStatus === "connected" ? "" : " connecting")
              }
            >
              <span className="presence-dot" aria-hidden="true" />
              {liveStatus === "connected" ? "Live" : "Connecting"}
            </span>
          </div>
        </header>

        {message && (
          <p className="ws-banner" role="status">
            <Icon icon={Info} size={16} />
            {message}
          </p>
        )}

        <div className="ws-body" key={section}>
          {section === "chats" && (
            <ChatsPage
              account={account}
              sessionToken={sessionToken}
              selectedContact={chats.selectedContact}
              onChooseContact={() => setSection("contacts")}
              historyKey={chats.historyKey}
              onOpenChatHistory={chats.askForHistoryKey}
              isWide={isWide}
              selectedGroup={selectedGroup}
              onOpenGroup={openGroup}
            />
          )}

          {section === "contacts" && (
            <ContactsPage
              sessionToken={sessionToken}
              requestsKey={contacts.requestsKey}
              contactsKey={contacts.contactsKey}
              onContactsChanged={contacts.refreshContacts}
              onRelationshipChanged={contacts.refreshBoth}
              onOpenChat={openChat}
            />
          )}

          {section === "groups" && (
            <GroupsPage
              sessionToken={sessionToken}
              account={account}
              onOpenGroup={openGroup}
            />
          )}

          {section === "notifications" && (
            <NotificationsPage sessionToken={sessionToken} />
          )}

          {section === "settings" && (
            <ProfilePage
              profile={profile}
              sessionToken={sessionToken}
              account={account}
              theme={theme}
              onThemeChange={onThemeChange}
              onLogout={onLogout}
              busy={busy}
              onCurrentDeviceRevoked={onCurrentDeviceRevoked}
            />
          )}
        </div>
      </div>

      <RightDetailsPanel
        selectedContact={chats.selectedContact}
        contactProfile={chats.contactProfile}
        publicKey={profile.publicKey}
        keyError={profile.keyError}
        hasPublicKey={profile.hasPublicKey}
        onCopyPublicKey={() =>
          profile.copyValue(profile.publicKey, "Public key")
        }
        isWide={isWide}
        historyKey={chats.historyKey}
        onOpenChatHistory={chats.askForHistoryKey}
        sessionToken={sessionToken}
        currentUserId={account?.user_id}
      />

      {profile.keyDialogOpen && (
        <KeyPromptDialog
          title="Show your private key"
          description="Confirm the account key you keep for signing in. The private key is shown only after it checks out."
          label="Account key"
          placeholder="Paste your 64-character account key"
          confirmLabel="Show private key"
          busy={profile.keyDialogBusy}
          error={profile.keyDialogError}
          onConfirm={profile.unlockPrivateKey}
          onClose={profile.closeKeyDialog}
        />
      )}

      {chats.historyTarget && (
        <KeyPromptDialog
          title={`Open chat with ${chats.historyTarget.display_name}`}
          description="Enter the private key they shared with you to reopen this conversation. The public key will not work here."
          label="Private key"
          placeholder="Paste their 64-character private key"
          confirmLabel="Open chat"
          busy={chats.historyBusy}
          error={chats.historyError}
          onConfirm={chats.confirmHistoryKey}
          onClose={chats.closeHistoryPrompt}
        />
      )}
    </div>
  );
}
