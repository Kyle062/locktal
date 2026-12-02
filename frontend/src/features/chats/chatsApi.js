import { API_URL, authHeaders, readResponse } from "../../services/httpClient.js";

function normalizeId(value) {
  return String(value || "").trim().toLowerCase();
}

export async function listMessages(token, contactId) {
  const response = await fetch(
    `${API_URL}/direct-messages/${encodeURIComponent(normalizeId(contactId))}`,
    { headers: authHeaders(token) },
  );

  return readResponse(response);
}

export async function sendMessage(token, recipientId, body) {
  const response = await fetch(`${API_URL}/direct-messages`, {
    method: "POST",
    headers: authHeaders(token, true),
    body: JSON.stringify({
      recipient_user_id: normalizeId(recipientId),
      body,
    }),
  });

  return readResponse(response);
}

export async function acknowledgeDelivery(token, contactId, messageIds) {
  const response = await fetch(
    `${API_URL}/direct-messages/${encodeURIComponent(normalizeId(contactId))}/delivered`,
    {
      method: "POST",
      headers: authHeaders(token, true),
      body: JSON.stringify({ message_ids: messageIds }),
    },
  );

  return readResponse(response);
}

export async function markMessagesSeen(token, contactId, messageIds) {
  const response = await fetch(
    `${API_URL}/direct-messages/${encodeURIComponent(normalizeId(contactId))}/seen`,
    {
      method: "POST",
      headers: authHeaders(token, true),
      body: JSON.stringify({ message_ids: messageIds }),
    },
  );

  return readResponse(response);
}

export async function listChatHistory(token) {
  const response = await fetch(`${API_URL}/direct-messages/history`, {
    headers: authHeaders(token),
  });

  return readResponse(response);
}
