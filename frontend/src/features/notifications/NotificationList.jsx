import { Bell, Check, Inbox, LoaderCircle } from "lucide-react";
import { formatDateTime } from "../../utils/time.js";
import Icon from "../../components/Icon.jsx";

export default function NotificationList({
  notifications,
  loading,
  error,
  markingId,
  markRead,
}) {
  return (
    <section className="notification-list">
      <div className="section-header">
        <span className="section-icon">
          <Icon icon={Bell} size={18} />
        </span>
        <h3>Notifications</h3>
      </div>

      {loading && (
        <p>
          <Icon icon={LoaderCircle} size={15} className="spin" /> Loading
          notifications...
        </p>
      )}
      {error && (
        <p className="registration-notice" role="alert">
          {error}
        </p>
      )}

      {!loading && !error && notifications.length === 0 && (
        <div className="empty-state">
          <div className="empty-state-icon">
            <Icon icon={Inbox} size={24} />
          </div>
          <p>No notifications yet.</p>
        </div>
      )}

      {notifications.map((notification) => (
        <div
          className={
            "notification-card" + (notification.read_at ? " read" : "")
          }
          key={notification.notification_id}
        >
          <span>{notification.message}</span>
          <small>{formatDateTime(notification.created_at)}</small>

          {!notification.read_at && (
            <button
              type="button"
              className="secondary"
              disabled={markingId === notification.notification_id}
              onClick={() => markRead(notification)}
            >
              {markingId === notification.notification_id ? (
                <>
                  <Icon icon={LoaderCircle} size={14} className="spin" />{" "}
                  Updating...
                </>
              ) : (
                <>
                  <Icon icon={Check} size={14} /> Mark as read
                </>
              )}
            </button>
          )}
        </div>
      ))}
    </section>
  );
}
