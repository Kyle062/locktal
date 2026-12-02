import NotificationList from "../features/notifications/NotificationList.jsx";
import useNotificationsSection from "../features/notifications/useNotificationsSection.js";

export default function NotificationsPage({ sessionToken }) {
  const notifications = useNotificationsSection({ sessionToken });

  return (
    <div className="ws-section notification-page">
      <NotificationList {...notifications} />
    </div>
  );
}
