import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Check, CheckCheck, LoaderCircle, MessageSquare, Send } from "lucide-react";
import {
  acknowledgeDelivery,
  listMessages,
  markMessagesSeen,
  sendMessage,
} from "./chatsApi.js";
import { useRealtime } from "../../hooks/useRealtime.js";
import useStickToBottom from "../../hooks/useStickToBottom.js";
import { formatDateTime } from "../../utils/time.js";
import Icon from "../../components/Icon.jsx";
import MessageText from "../../components/MessageText.jsx";
import { decryptMessages, encryptMessage } from "../../crypto/e2ee.js";
import {
  ensureCurrentDeviceEncryptionKey,
  listUserEncryptionKeys,
} from "../../services/e2eeApi.js";

export default function DirectChat({
  account,
  contact,
  sessionToken,
  onChooseContact,
}) {
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  const mounted = useRef(false);
  const requestInProgress = useRef(false);
  const refreshQueued = useRef(false);
  const { endRef, pinToBottom } = useStickToBottom(messages.length);

  // Message IDs whose acknowledgment is currently being sent.
  const acknowledging = useRef(new Set());

  // Incoming IDs already marked as seen in this chat session.
  const seenSent = useRef(new Set());

  useEffect(() => {
    mounted.current = true;

    return () => {
      mounted.current = false;
    };
  }, []);

  const loadMessages = useCallback(
    async (showLoading = false) => {
      if (requestInProgress.current) {
        // A newer message arrived while this request was running.
        refreshQueued.current = true;
        return;
      }

      requestInProgress.current = true;
      refreshQueued.current = false;

      if (showLoading) setLoading(true);

      async function acknowledgeReceived(loadedMessages) {
        const ids = loadedMessages
          .filter(
            (item) =>
              item.sender_user_id === contact.user_id &&
              item.recipient_user_id === account.user_id &&
              !item.delivered_at &&
              !acknowledging.current.has(item.message_id),
          )
          .map((item) => item.message_id);

        if (ids.length === 0) return;

        ids.forEach((id) => acknowledging.current.add(id));

        try {
          await acknowledgeDelivery(sessionToken, contact.user_id, ids);
        } catch {
          // The next live update will try again.
        } finally {
          ids.forEach((id) => acknowledging.current.delete(id));
        }
      }

      async function markLoadedSeen(loadedMessages) {
        const ids = loadedMessages
          .filter(
            (item) =>
              item.sender_user_id === contact.user_id &&
              item.recipient_user_id === account.user_id &&
              !seenSent.current.has(item.message_id),
          )
          .map((item) => item.message_id);

        if (ids.length === 0) return;

        ids.forEach((id) => seenSent.current.add(id));

        try {
          await markMessagesSeen(sessionToken, contact.user_id, ids);
        } catch {
          ids.forEach((id) => seenSent.current.delete(id));
        }
      }

      try {
        const currentDevice = await ensureCurrentDeviceEncryptionKey(
          sessionToken,
          account.user_id,
        );
        const result = await listMessages(sessionToken, contact.user_id);
        const decryptedMessages = await decryptMessages(
          result.messages || [],
          currentDevice,
        );

        if (mounted.current) {
          setMessages(decryptedMessages);
          setError("");
          acknowledgeReceived(decryptedMessages);
          markLoadedSeen(decryptedMessages);
        }
      } catch (err) {
        if (mounted.current) {
          setError(err.message || "Could not load messages.");
        }
      } finally {
        requestInProgress.current = false;

        if (mounted.current && showLoading) {
          setLoading(false);
        }

        if (refreshQueued.current && mounted.current) {
          refreshQueued.current = false;
          loadMessages(false);
        }
      }
    },
    [sessionToken, contact.user_id, account.user_id],
  );

  useEffect(() => {
    loadMessages(true);
  }, [loadMessages]);

  useRealtime((event) => {
    if (event.type !== "direct_message" && event.type !== "direct_message_status") {
      return;
    }

    if (
      event.type === "direct_message_status" &&
      event.actor_user_id === account.user_id
    ) {
      return;
    }

    const participants = Array.isArray(event.participants)
      ? event.participants
      : [];

    if (
      !participants.includes(account.user_id) ||
      !participants.includes(contact.user_id)
    ) {
      return;
    }

    loadMessages(false);
  });

  async function handleSend(event) {
    event.preventDefault();

    const body = draft.trim();
    if (!body || sending || loading) return;

    setSending(true);
    setError("");

    try {
      await ensureCurrentDeviceEncryptionKey(sessionToken, account.user_id);
      const [recipientKeys, ownKeys] = await Promise.all([
        listUserEncryptionKeys(sessionToken, contact.user_id),
        listUserEncryptionKeys(sessionToken, account.user_id),
      ]);

      const recipientTargets = recipientKeys.targets || [];
      const targets = [...(ownKeys.targets || []), ...recipientTargets];
      const uniqueTargets = targets.filter(
        (target, index) =>
          targets.findIndex((item) => item.device_id === target.device_id) ===
          index,
      );

      // Legacy contacts without an ECDH device key can still receive a message.
      // Messages are encrypted for every device that has a key.
      const encryptedBody =
        recipientTargets.length > 0
          ? await encryptMessage(body, uniqueTargets)
          : body;

      await sendMessage(sessionToken, contact.user_id, encryptedBody);

      if (mounted.current) {
        setDraft("");
        pinToBottom();
        loadMessages(false);
      }
    } catch (err) {
      if (mounted.current) {
        setError(err.message || "Could not send the message. Please try again.");
      }
    } finally {
      if (mounted.current) {
        setSending(false);
      }
    }
  }

  const initial = Array.from(contact.display_name.trim())[0]?.toUpperCase() || "?";

  return (
    <div className="direct-chat">
      <div className="ws-chat-contact">
        <div className="ws-chat-contact-info">
          <span className="ws-chat-avatar" aria-hidden="true">{initial}</span>
          <div>
            <h3>{contact.display_name}</h3>
            <p className="chat-presence">
              <span className="presence-dot" aria-hidden="true" /> Live chat
            </p>
          </div>
        </div>

        <button type="button" onClick={onChooseContact}>
          <Icon icon={ArrowLeft} size={16} /> Back
        </button>
      </div>

      {error && (
        <p className="direct-chat-error" role="alert">
          {error}
        </p>
      )}

      {loading && messages.length === 0 && (
        <div className="direct-chat-empty">
          <Icon icon={LoaderCircle} size={24} className="spin" />
          <span>Loading messages...</span>
        </div>
      )}

      {!loading && !error && messages.length === 0 && (
        <div className="direct-chat-empty">
          <div className="empty-state-icon"><Icon icon={MessageSquare} size={24} /></div>
          <span>No messages yet. Say hello.</span>
        </div>
      )}

      <div className="direct-chat-messages" aria-label="Messages">
        {messages.map((item) => {
          const mine = item.sender_user_id === account.user_id;

          return (
            <article
              className={`direct-message ${mine ? "mine" : "theirs"}`}
              key={item.message_id}
            >
              <p><MessageText text={item.body} /></p>
              <div className="direct-message-meta">
                <span>{formatDateTime(item.created_at)}</span>
                {mine && (
                  <span
                    className={`direct-message-status ${
                      item.recipient_seen_at || item.delivered_at ? "delivered" : "sent"
                    }`}
                  >
                    <Icon
                      icon={item.recipient_seen_at || item.delivered_at ? CheckCheck : Check}
                      size={14}
                    />
                    {item.recipient_seen_at
                      ? "Seen"
                      : item.delivered_at
                        ? "Delivered"
                        : "Sent"}
                  </span>
                )}
              </div>
            </article>
          );
        })}
        <div ref={endRef} aria-hidden="true" />
      </div>

      <form className="direct-chat-composer" onSubmit={handleSend}>
        <label htmlFor="direct-message-input">Message</label>
        <div className="direct-chat-composer-row">
          <textarea
            id="direct-message-input"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                handleSend(event);
              }
            }}
            maxLength={4000}
            rows={1}
            placeholder="Write a message..."
            disabled={sending}
          />

          <button
            type="submit"
            disabled={sending || loading || !draft.trim()}
            aria-label={sending ? "Sending message" : "Send message"}
          >
            {sending ? <Icon icon={LoaderCircle} size={18} className="spin" /> : <Icon icon={Send} size={18} />}
            <span className="composer-button-label">{sending ? "Sending" : "Send"}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
