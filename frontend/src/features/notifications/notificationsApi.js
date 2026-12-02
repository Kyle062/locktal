import { API_URL, authHeaders } from "../../services/httpClient.js";

export async function listNotifications(token) {
  const response = await fetch(`${API_URL}/notifications`, {
    headers: authHeaders(token),
  });

  if (!response.ok) {
    throw new Error("Could not load notifications.");
  }

  return response.json();
}

export async function markNotificationRead(token, notificationId) {
  const response = await fetch(
    `${API_URL}/notifications/${notificationId}/read`,
    {
      method: "POST",
      headers: authHeaders(token),
    },
  );

  if (!response.ok) {
    throw new Error("Could not mark notification as read.");
  }

  return response.json();
}


export async function markAllNotificationsRead(token) {
  const response = await fetch(`${API_URL}/notifications/read-all`, {
    method: "POST",
    headers: authHeaders(token),
  });

  if (!response.ok) {
    throw new Error("Could not mark all notifications as read.");
  }

  return response.json();
}

