import { useEffect, useState } from "react";
import {
  BadgeCheck,
  Copy,
  Eye,
  EyeOff,
  Info,
  KeyRound,
  LogOut,
  MessageSquare,
  Moon,
  Sun,
} from "lucide-react";

import "../styles/registration.css";
import "../styles/workspace.css";

import Sidebar from "../components/Sidebar.jsx";
import DeviceManager from "../components/DeviceManager.jsx";
import NotificationList from "../components/NotificationList.jsx";
import UserSearch from "../components/UserSearch.jsx";
import IncomingRequests from "../components/IncomingRequests.jsx";
import ContactsList from "../components/ContactsList.jsx";
import BlockedUsers from "../components/BlockedUsers.jsx";
import DirectChat from "../components/DirectChat.jsx";
import ChatHistory from "../components/ChatHistory.jsx";
import GroupManager from "../components/GroupManager.jsx";
import KeyPromptDialog from "../components/KeyPromptDialog.jsx";
import Icon from "../components/Icon.jsx";
import { useRealtime } from "../hooks/useRealtime.js";
import useMediaQuery from "../hooks/useMediaQuery.js";
import { getAccountKeys, revealPrivateKey } from "../services/accounts.js";
import { findUserByKey, getUserPublicProfile } from "../services/users.js";
import {
  connectRealtime,
  disconnectRealtime,
  getRealtimeStatus,
} from "../services/realtime.js";

const SECTION_TITLES = {
  chats: "Chats",
  contacts: "Contacts",
  groups: "Groups",
  notifications: "Notifications",
  settings: "Profile",
};

const EMPTY_KEYS = {
  history: 0,
  contacts: 0,
  requests: 0,
  notifications: 0,
  groups: 0,
};

export default function DashboardPage({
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
  const [selectedContact, setSelectedContact] = useState(null);
  const [contactProfile, setContactProfile] = useState(null);
  const [liveKeys, setLiveKeys] = useState(EMPTY_KEYS);
  const [publicKey, setPublicKey] = useState("");
  const [privateKey, setPrivateKey] = useState("");
  const [keyError, setKeyError] = useState("");
  const [copyNote, setCopyNote] = useState("");
  const [keyDialogOpen, setKeyDialogOpen] = useState(false);
  const [keyDialogBusy, setKeyDialogBusy] = useState(false);
  const [keyDialogError, setKeyDialogError] = useState("");
  const [historyTarget, setHistoryTarget] = useState(null);
  const [historyBusy, setHistoryBusy] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const [liveStatus, setLiveStatus] = useState(getRealtimeStatus);
  const isWide = useMediaQuery("(min-width: 1101px)");

  useEffect(() => {
    connectRealtime(sessionToken);
    setLiveStatus(getRealtimeStatus());

    return () => {
      disconnectRealtime();
    };
  }, [sessionToken]);

  useEffect(() => {
    let cancelled = false;

    getAccountKeys(sessionToken)
      .then((result) => {
        if (!cancelled) setPublicKey(result.public_key || "");
      })
      .catch((error) => {
        if (!cancelled) {
          setKeyError(error.message || "Could not load your public key.");
        }
      });

    return () => {
      cancelled = true;
    };
  }, [sessionToken]);

  useEffect(() => {
    let cancelled = false;
    setContactProfile(null);

    if (!selectedContact?.user_id) return () => {};

    getUserPublicProfile(sessionToken, selectedContact.user_id)
      .then((profile) => {
        if (!cancelled) setContactProfile(profile);
      })
      .catch(() => {
        if (!cancelled) setContactProfile(null);
      });

    return () => {
      cancelled = true;
    };
  }, [sessionToken, selectedContact]);

  useRealtime((event) => {
    if (event.type === "realtime_unauthorized") {
      onCurrentDeviceRevoked();
      return;
    }

    if (event.type === "realtime_status") {
      setLiveStatus(event.status);
      return;
    }

    if (event.type === "notification") {
      setLiveKeys((current) => ({
        ...current,
        notifications: current.notifications + 1,
      }));
      return;
    }

    if (event.type === "relationship_update") {
      setLiveKeys((current) => ({
        ...current,
        requests: current.requests + 1,
        contacts: current.contacts + 1,
        history: current.history + 1,
      }));
      return;
    }

    if (
      event.type === "direct_message" ||
      event.type === "direct_message_status"
    ) {
      setLiveKeys((current) => ({
        ...current,
        history: current.history + 1,
        contacts: current.contacts + 1,
      }));
      return;
    }

    if (event.type === "message_request") {
      setLiveKeys((current) => ({
        ...current,
        requests: current.requests + 1,
        notifications: current.notifications + 1,
        contacts:
          event.result === "accepted"
            ? current.contacts + 1
            : current.contacts,
      }));
      return;
    }

    if (
      event.type === "group_update" ||
      event.type === "group_message" ||
      event.type === "group_invitation"
    ) {
      setLiveKeys((current) => ({
        ...current,
        groups: current.groups + 1,
        notifications:
          event.type === "group_invitation"
            ? current.notifications + 1
            : current.notifications,
      }));
    }
  });

  function openChat(contact) {
    setSelectedContact(contact);
    setSection("chats");
  }

  async function copyValue(value, label) {
    try {
      await navigator.clipboard.writeText(value);
      setCopyNote(`${label} copied.`);
    } catch {
      setCopyNote("Copy failed. Please copy it manually.");
    }
  }

  async function unlockPrivateKey(accountKey) {
    if (keyDialogBusy) return;

    setKeyDialogBusy(true);
    setKeyDialogError("");

    try {
      const result = await revealPrivateKey(sessionToken, accountKey);
      setPrivateKey(result.private_key || "");
      setKeyDialogOpen(false);
    } catch (error) {
      setKeyDialogError(error.message || "Could not unlock the private key.");
    } finally {
      setKeyDialogBusy(false);
    }
  }

  function askForHistoryKey(contact) {
    setHistoryTarget(contact);
    setHistoryError("");
  }

  async function confirmHistoryKey(key) {
    if (!historyTarget || historyBusy) return;

    setHistoryBusy(true);
    setHistoryError("");

    try {
      const result = await findUserByKey(sessionToken, key);
      const match = result.users.find((user) => user.key_type === "private");

      if (!match || match.user_id !== historyTarget.user_id) {
        setHistoryError(
          `That private key does not belong to ${historyTarget.display_name}.`,
        );
        return;
      }

      const contact = historyTarget;
      setHistoryTarget(null);
      openChat(contact);
    } catch (error) {
      setHistoryError(error.message || "Could not check that key.");
    } finally {
      setHistoryBusy(false);
    }
  }

  const hasPublicKey = Boolean(publicKey);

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
          <span
            className={
              "ws-live-pill" +
              (liveStatus === "connected" ? "" : " connecting")
            }
          >
            <span className="presence-dot" aria-hidden="true" />
            {liveStatus === "connected" ? "Live" : "Connecting"}
          </span>
        </header>

        {message && (
          <p className="ws-banner" role="status">
            <Icon icon={Info} size={16} />
            {message}
          </p>
        )}

        <div className="ws-body" key={section}>
          {section === "chats" &&
            (selectedContact ? (
              <DirectChat
                key={selectedContact.user_id}
                account={account}
                contact={selectedContact}
                sessionToken={sessionToken}
                onChooseContact={() => setSection("contacts")}
              />
            ) : (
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
                    refreshKey={liveKeys.history}
                    onOpenChat={askForHistoryKey}
                  />
                )}
              </div>
            ))}

          {section === "contacts" && (
            <div className="ws-section">
              <UserSearch
                sessionToken={sessionToken}
                onOpenChat={openChat}
                onRequestChanged={() =>
                  setLiveKeys((current) => ({
                    ...current,
                    requests: current.requests + 1,
                    contacts: current.contacts + 1,
                  }))
                }
              />
              <IncomingRequests
                sessionToken={sessionToken}
                refreshKey={liveKeys.requests}
                onAccepted={() =>
                  setLiveKeys((current) => ({
                    ...current,
                    requests: current.requests + 1,
                    contacts: current.contacts + 1,
                  }))
                }
              />

              <ContactsList
                sessionToken={sessionToken}
                refreshKey={liveKeys.contacts}
                onChanged={() =>
                  setLiveKeys((current) => ({
                    ...current,
                    contacts: current.contacts + 1,
                  }))
                }
                onOpenChat={openChat}
              />

              <BlockedUsers
                sessionToken={sessionToken}
                refreshKey={liveKeys.requests}
                onChanged={() =>
                  setLiveKeys((current) => ({
                    ...current,
                    requests: current.requests + 1,
                    contacts: current.contacts + 1,
                  }))
                }
              />
            </div>
          )}

          {section === "groups" && (
            <div className="ws-section">
              <GroupManager
                sessionToken={sessionToken}
                account={account}
                refreshKey={liveKeys.groups}
              />
            </div>
          )}

          {section === "notifications" && (
            <div className="ws-section">
              <NotificationList
                sessionToken={sessionToken}
                refreshKey={liveKeys.notifications}
              />
            </div>
          )}

          {section === "settings" && (
            <div className="ws-section">
              <section>
                <div className="section-header">
                  <span className="section-icon"><Icon icon={KeyRound} size={18} /></span>
                  <h3>Your keys</h3>
                </div>
                <div className="profile-keys">
                  <div className="key-card">
                    <div className="key-card-head">
                      <span className="key-badge public">Public key</span>
                      <small>Share openly</small>
                    </div>
                    <p className="user-search-note">
                      People use this to find your profile and send a message request.
                    </p>
                    <input
                      id="settings-public-key"
                      value={publicKey || (keyError ? "Unavailable" : "Loading...")}
                      readOnly
                      spellCheck={false}
                      aria-label="Public key"
                    />
                    <button
                      type="button"
                      disabled={!hasPublicKey}
                      onClick={() => copyValue(publicKey, "Public key")}
                    >
                      <Icon icon={Copy} size={15} /> Copy public key
                    </button>
                  </div>

                  <div className="key-card">
                    <div className="key-card-head">
                      <span className="key-badge private">Private key</span>
                      <small>Share only with people you trust</small>
                    </div>
                    <p className="user-search-note">
                      They enter this key to send you a chat request. Confirm your
                      account key to see it.
                    </p>
                    <input
                      id="settings-private-key"
                      value={privateKey || "Hidden"}
                      readOnly
                      spellCheck={false}
                      aria-label="Private key"
                    />
                    <div className="button-row">
                      <button
                        type="button"
                        className="secondary"
                        onClick={() => {
                          if (privateKey) {
                            setPrivateKey("");
                            return;
                          }
                          setKeyDialogError("");
                          setKeyDialogOpen(true);
                        }}
                      >
                        <Icon icon={privateKey ? EyeOff : Eye} size={15} />
                        {privateKey ? "Hide private key" : "Show private key"}
                      </button>
                      {privateKey && (
                        <button
                          type="button"
                          onClick={() => copyValue(privateKey, "Private key")}
                        >
                          <Icon icon={Copy} size={15} /> Copy private key
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {keyError && (
                  <p className="registration-notice" role="alert">
                    {keyError}
                  </p>
                )}
                {copyNote && <p role="status">{copyNote}</p>}
              </section>

              <DeviceManager
                sessionToken={sessionToken}
                onCurrentDeviceRevoked={onCurrentDeviceRevoked}
              />

              <section className="ws-mobile-preferences">
                <h3>This device</h3>
                <p className="device-hint">
                  Signed in as {account.display_name}
                </p>
                <div className="ws-theme">
                  <span className="ws-theme-label">
                    <Icon icon={theme === "dark" ? Moon : Sun} size={15} /> Theme
                  </span>
                  <div className="ws-theme-buttons">
                    <button
                      type="button"
                      className={theme === "light" ? "active" : ""}
                      onClick={() => onThemeChange("light")}
                      aria-pressed={theme === "light"}
                    >
                      Light
                    </button>
                    <button
                      type="button"
                      className={theme === "dark" ? "active" : ""}
                      onClick={() => onThemeChange("dark")}
                      aria-pressed={theme === "dark"}
                    >
                      Dark
                    </button>
                  </div>
                </div>
                <button
                  type="button"
                  className="secondary"
                  onClick={onLogout}
                  disabled={busy}
                >
                  <Icon icon={LogOut} size={15} /> Log out
                </button>
              </section>
            </div>
          )}
        </div>
      </div>

      <aside className="ws-aside" aria-label="Details">
        <div className="ws-card centered">
          <div className="ws-card-icon"><Icon icon={MessageSquare} size={22} /></div>
          <h3>{selectedContact ? selectedContact.display_name : "No active conversation"}</h3>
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
          <h3><Icon icon={BadgeCheck} size={16} /> Your public key</h3>
          <p className="ws-key">
            {publicKey || (keyError ? "Unavailable" : "Loading...")}
          </p>
          <button
            type="button"
            className="secondary"
            disabled={!hasPublicKey}
            onClick={() => copyValue(publicKey, "Public key")}
          >
            <Icon icon={Copy} size={15} /> Copy key
          </button>
          <p>Share this publicly so anyone can find your profile.</p>
        </div>

        <div className="ws-aside-history">
          {isWide && (
            <ChatHistory
              sessionToken={sessionToken}
              refreshKey={liveKeys.history}
              onOpenChat={askForHistoryKey}
            />
          )}
        </div>
      </aside>

      {keyDialogOpen && (
        <KeyPromptDialog
          title="Show your private key"
          description="Confirm the account key you keep for signing in. The private key is shown only after it checks out."
          label="Account key"
          placeholder="Paste your 64-character account key"
          confirmLabel="Show private key"
          busy={keyDialogBusy}
          error={keyDialogError}
          onConfirm={unlockPrivateKey}
          onClose={() => {
            if (!keyDialogBusy) setKeyDialogOpen(false);
          }}
        />
      )}

      {historyTarget && (
        <KeyPromptDialog
          title={`Open chat with ${historyTarget.display_name}`}
          description="Enter the private key they shared with you to reopen this conversation. The public key will not work here."
          label="Private key"
          placeholder="Paste their 64-character private key"
          confirmLabel="Open chat"
          busy={historyBusy}
          error={historyError}
          onConfirm={confirmHistoryKey}
          onClose={() => {
            if (!historyBusy) setHistoryTarget(null);
          }}
        />
      )}
    </div>
  );
}
