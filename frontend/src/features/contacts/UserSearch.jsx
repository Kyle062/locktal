import { useState } from "react";
import {
  BadgeCheck,
  LoaderCircle,
  MessageSquare,
  Search,
  Send,
  ShieldCheck,
  UserSearch as UserSearchIcon,
} from "lucide-react";
import { findUserByKey, sendMessageRequest } from "./contactsApi.js";
import { KEY_PATTERN, normalizeKey } from "../../logic/keyValidation.js";
import {
  RELATIONSHIP_LABELS,
  REQUEST_RESULT_MESSAGES,
  canSendRequest,
  relationshipPillClass,
} from "../../logic/contactRules.js";
import BlockButton from "./BlockButton.jsx";
import Icon from "../../components/Icon.jsx";

export default function UserSearch({ sessionToken, onRequestChanged, onOpenChat }) {
  const [query, setQuery] = useState("");
  const [users, setUsers] = useState([]);
  const [searched, setSearched] = useState(false);
  const [loading, setLoading] = useState(false);
  const [sendingId, setSendingId] = useState(null);
  const [message, setMessage] = useState("");

  async function handleSearch(event) {
    event.preventDefault();
    if (loading) return;

    const value = normalizeKey(query);
    setUsers([]);
    setSearched(false);
    setMessage("");

    if (!KEY_PATTERN.test(value)) {
      setMessage("Enter the full public key: 64 letters and numbers.");
      return;
    }

    setLoading(true);

    try {
      const result = await findUserByKey(sessionToken, value);
      const matches = (result.users || []).filter((user) => user.key_type === "public");
      setUsers(matches);
      setSearched(true);
    } catch (error) {
      setMessage(error.message || "Could not search users. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  async function handleSend(user) {
    if (sendingId) return;

    setSendingId(user.user_id);
    setMessage("");

    try {
      const result = await sendMessageRequest(sessionToken, user.user_id);
      setMessage(REQUEST_RESULT_MESSAGES[result.result] || "Request processed.");
      onRequestChanged();
    } catch (error) {
      setMessage(error.message || "Could not send the request.");
    } finally {
      setSendingId(null);
    }
  }

  return (
    <section className="user-search">
      <div className="section-header">
        <span className="section-icon"><Icon icon={UserSearchIcon} size={18} /></span>
        <h3>Find people</h3>
      </div>

      <p className="user-search-note">
        Enter a contact's 64-character public key. The private key is never used for contact lookup.
      </p>

      <form className="registration-form" onSubmit={handleSearch}>
        <label htmlFor="user-search-query">Public key</label>
        <input
          id="user-search-query"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          maxLength={64}
          autoComplete="off"
          spellCheck={false}
          placeholder="64-character public key"
          required
        />
        <button type="submit" disabled={loading}>
          {loading ? <><Icon icon={LoaderCircle} size={16} className="spin" /> Searching...</> : <><Icon icon={Search} size={16} /> Search</>}
        </button>
      </form>

      {message && <p className="registration-notice" role="status">{message}</p>}

      {searched && !loading && users.length === 0 && (
        <p className="device-hint">No public profile matches that key.</p>
      )}

      {users.map((user) => {
        const status = user.relationship_status || "none";
        const canRequest = canSendRequest(status);

        return (
          <div className="user-result" key={user.user_id}>
            <div className="contact-header">
              <span className="ws-chat-avatar" aria-hidden="true">
                {Array.from(user.display_name.trim())[0]?.toUpperCase() || "?"}
              </span>
              <div>
                <strong>{user.display_name}</strong>
                {user.fingerprint && (
                  <small style={{ display: "block", fontFamily: "ui-monospace, Consolas, monospace" }}>
                    Fingerprint: {user.fingerprint}
                  </small>
                )}
              </div>
            </div>

            <div className="device-meta">
              <span className="user-key-note">
                <Icon icon={BadgeCheck} size={14} />
                Public profile verified
              </span>
              <span className={`status-pill ${relationshipPillClass(status)}`}>
                <Icon icon={ShieldCheck} size={12} />
                {RELATIONSHIP_LABELS[status] || "Not connected"}
              </span>
            </div>

            <div className="button-row">
              {status === "accepted" && onOpenChat && (
                <button
                  type="button"
                  onClick={() => onOpenChat({ user_id: user.user_id, display_name: user.display_name })}
                >
                  <Icon icon={MessageSquare} size={15} /> Open chat
                </button>
              )}

              {canRequest && (
                <button
                  type="button"
                  disabled={Boolean(sendingId)}
                  onClick={() => handleSend(user)}
                >
                  {sendingId === user.user_id ? (
                    <><Icon icon={LoaderCircle} size={15} className="spin" /> Sending...</>
                  ) : (
                    <><Icon icon={Send} size={15} /> Send chat request</>
                  )}
                </button>
              )}

              {status !== "blocked" && (
                <BlockButton
                  inline
                  sessionToken={sessionToken}
                  userId={user.user_id}
                  displayName={user.display_name}
                  onBlocked={onRequestChanged}
                />
              )}
            </div>
          </div>
        );
      })}
    </section>
  );
}
