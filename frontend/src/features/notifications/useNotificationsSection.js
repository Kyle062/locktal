import { useCallback, useEffect, useState } from "react";
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "./notificationsApi.js";
import { useRealtime } from "../../hooks/useRealtime.js";

export default function useNotificationsSection({ sessionToken }) {
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [markingId, setMarkingId] = useState(null);
  const [markingAll, setMarkingAll] = useState(false);

  const load = useCallback(
    async (showLoading = true) => {
      if (showLoading) setLoading(true);

      try {
        const result = await listNotifications(sessionToken);
        setNotifications(result.notifications || []);
        setError("");
      } catch {
        setError("Could not load notifications.");
      } finally {
        if (showLoading) setLoading(false);
      }
    },
    [sessionToken],
  );

  useEffect(() => {
    load();
  }, [load]);

  useRealtime((event) => {
    if (
      event.type === "notification" ||
      event.type === "group_invitation" ||
      event.type === "message_request"
    ) {
      load(false);
    }
  });

  async function markRead(notification) {
    if (markingId || notification.read_at) return;

    setMarkingId(notification.notification_id);
    setError("");

    try {
      await markNotificationRead(sessionToken, notification.notification_id);

      setNotifications((current) =>
        current.map((item) =>
          item.notification_id === notification.notification_id
            ? { ...item, read_at: new Date().toISOString() }
            : item,
        ),
      );
    } catch {
      setError("Could not mark the notification as read.");
    } finally {
      setMarkingId(null);
    }
  }

  async function markAllRead() {
    if (markingAll || markingId) return;

    setMarkingAll(true);
    setError("");

    try {
      await markAllNotificationsRead(sessionToken);
      const readAt = new Date().toISOString();
      setNotifications((current) =>
        current.map((item) => ({ ...item, read_at: item.read_at || readAt })),
      );
    } catch {
      setError("Could not mark all notifications as read.");
    } finally {
      setMarkingAll(false);
    }
  }

  return {
    notifications,
    loading,
    error,
    markingId,
    markRead,
    markingAll,
    markAllRead,
  };
}
