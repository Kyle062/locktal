import { Bell, Check, Inbox, LoaderCircle } from "lucide-react";
import { formatDateTime } from "../../utils/time.js";
import Icon from "../../components/Icon.jsx";

function notificationLabel(type) {
  return String(type || "notification").replaceAll("_", " ");
}

export default function NotificationList({
  notifications,
  loading,
  error,
  markingId,
  markRead,
  markingAll,
  markAllRead,
}) {
  return (
    <section className="notification-list" aria-label="Notifications" aria-live="polite">
      <div className="section-header">
        <span className="section-icon">
          <Icon icon={Bell} size={18} />
        </span>
        <h3>Notifications</h3>
        {markAllRead && (
          <button
            type="button"
            className="secondary notification-read-all"
            disabled={
              markingAll ||
              markingId !== null ||
              !notifications.some((notification) => !notification.read_at)
            }
            onClick={markAllRead}
          >
            {markingAll ? (
              <><Icon icon={LoaderCircle} size={14} className="spin" /> Marking...</>
            ) : (
              <><Icon icon={Check} size={14} /> Mark all as read</>
            )}
          </button>
        )}
      </div>

      {loading && (
        <p className="notification-status">
          <Icon icon={LoaderCircle} size={15} className="spin" /> Loading notifications...
        </p>
      )}

      {error && (
        <p className="registration-notice notification-error" role="alert">
          {error}
        </p>
      )}

      {!loading && !error && notifications.length === 0 && (
        <div className="empty-state notification-empty">
          <div className="empty-state-icon">
            <Icon icon={Inbox} size={24} />
          </div>
          <p>No notifications yet.</p>
        </div>
      )}

      {!loading && !error && notifications.map((notification) => (
        <article
          className={
            "notification-card" + (notification.read_at ? " read" : " unread")
          }
          key={notification.notification_id}
        >
          <div className="notification-card-main">
            <span className="notification-type">{notificationLabel(notification.notification_type)}</span>
            <p className="notification-message">{notification.message}</p>
            <small>{formatDateTime(notification.created_at)}</small>
          </div>

          {!notification.read_at && (
            <button
              type="button"
              className="secondary notification-mark-read"
              disabled={markingId === notification.notification_id}
              onClick={() => markRead(notification)}
            >
              {markingId === notification.notification_id ? (
                <><Icon icon={LoaderCircle} size={14} className="spin" /> Updating...</>
              ) : (
                <><Icon icon={Check} size={14} /> Mark as read</>
              )}
            </button>
          )}
        </article>
      ))}
    </section>
  );
}
