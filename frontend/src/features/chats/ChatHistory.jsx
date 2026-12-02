import { useEffect, useRef, useState } from "react";
import { Clock3, LoaderCircle, MessageSquare } from "lucide-react";
import { listChatHistory } from "./chatsApi.js";
import { formatChatTime } from "../../utils/time.js";
import Icon from "../../components/Icon.jsx";

export default function ChatHistory({
  sessionToken,
  currentUserId,
  refreshKey,
  onOpenChat,
}) {
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const firstLoad = useRef(true);

  useEffect(() => {
    let cancelled = false;
    let requestInProgress = false;

    async function load(showLoading) {
      if (requestInProgress) return;
      requestInProgress = true;

      if (showLoading) setLoading(true);
      setError("");

      try {
        const result = await listChatHistory(sessionToken, currentUserId);
        if (!cancelled) setHistory(result.history || []);
      } catch (err) {
        if (!cancelled && showLoading) {
          setError(err.message || "Could not load chat history.");
        }
      } finally {
        requestInProgress = false;
        if (!cancelled && showLoading) setLoading(false);
      }
    }

    load(firstLoad.current);
    firstLoad.current = false;

    return () => {
      cancelled = true;
    };
  }, [sessionToken, currentUserId, refreshKey]);

  return (
    <section className="contacts-list">
      <div className="section-header">
        <span className="section-icon"><Icon icon={Clock3} size={18} /></span>
        <h3>Recent chats</h3>
      </div>

      {loading && <p><Icon icon={LoaderCircle} size={15} className="spin" /> Loading history...</p>}
      {error && <p className="registration-notice" role="alert">{error}</p>}

      {!loading && !error && history.length === 0 && (
        <div className="empty-state">
          <div className="empty-state-icon"><Icon icon={MessageSquare} size={24} /></div>
          <p>No previous chats yet. Start by messaging a contact.</p>
        </div>
      )}

      {!loading && !error && history.map((item) => (
        <button
          type="button"
          className="chat-row"
          key={item.user_id}
          onClick={() => onOpenChat({ user_id: item.user_id, display_name: item.display_name })}
        >
          <span className="ws-chat-avatar" aria-hidden="true">
            {Array.from(item.display_name.trim())[0]?.toUpperCase() || "?"}
          </span>

          <span className="chat-row-text">
            <span className="chat-row-head">
              <strong>{item.display_name}</strong>
              <small>{formatChatTime(item.last_message_at)}</small>
            </span>
            <span className="chat-row-preview">
              {item.last_message_from_me ? "You: " : ""}{item.last_message}
            </span>
          </span>

          {Number(item.unread_count || 0) > 0 && (
            <span className="unread-badge">{item.unread_count}</span>
          )}
        </button>
      ))}
    </section>
  );
}
