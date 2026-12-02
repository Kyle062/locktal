import { useState } from "react";
import { Bell, X } from "lucide-react";
import Icon from "../../components/Icon.jsx";
import NotificationList from "./NotificationList.jsx";
import useNotificationsSection from "./useNotificationsSection.js";

export default function NotificationCenter({ sessionToken, onOpenNotifications }) {
  const [open, setOpen] = useState(false);
  const notifications = useNotificationsSection({ sessionToken });
  const unreadCount = notifications.notifications.filter(
    (notification) => !notification.read_at,
  ).length;

  return (
    <div className="notification-center">
      <button
        type="button"
        className="notification-toggle"
        aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : "Notifications"}
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        <Icon icon={Bell} size={18} />
        {unreadCount > 0 && (
          <span className="notification-badge" aria-hidden="true">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          className="notification-dropdown"
          role="dialog"
          aria-modal="false"
          aria-label="Notification list"
          onKeyDown={(event) => {
            if (event.key === "Escape") setOpen(false);
          }}
        >
          <div className="notification-dropdown-header">
            <strong>Notifications</strong>
            <button
              type="button"
              className="notification-dropdown-close"
              aria-label="Close notifications"
              onClick={() => setOpen(false)}
            >
              <Icon icon={X} size={16} />
            </button>
          </div>

          <NotificationList {...notifications} />

          {onOpenNotifications && (
            <button
              type="button"
              className="secondary notification-view-all"
              onClick={() => {
                setOpen(false);
                onOpenNotifications();
              }}
            >
              View all notifications
            </button>
          )}
        </div>
      )}
    </div>
  );
}
