import NotificationList from "./NotificationList.jsx";
import useNotificationsSection from "./useNotificationsSection.js";

export default function NotificationsSection({ sessionToken }) {
  const notifications = useNotificationsSection({ sessionToken });

  return (
    <div className="ws-section">
      <NotificationList {...notifications} />
    </div>
  );
}
