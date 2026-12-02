import { API_URL, authHeaders, readResponse } from "../../services/httpClient.js";
import { decryptMessages } from "../../crypto/e2ee.js";
import { getDevice } from "../../storage/deviceStorage.js";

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

export async function listChatHistory(token, currentUserId) {
  const response = await fetch(`${API_URL}/direct-messages/history`, {
    headers: authHeaders(token),
  });

  const result = await readResponse(response);
  const currentDevice = currentUserId
    ? await getDevice(currentUserId).catch(() => null)
    : null;
  const history = await Promise.all(
    (result.history || []).map(async (item) => {
      if (!item.last_message || !currentUserId) return item;

      const contactId = item.user_id;
      const [decrypted] = await decryptMessages(
        [
          {
            message_id: `history-${item.user_id}`,
            body: item.last_message,
            sender_user_id: item.last_message_from_me ? currentUserId : contactId,
            recipient_user_id: item.last_message_from_me ? contactId : currentUserId,
          },
        ],
        currentDevice,
      );

      return { ...item, last_message: decrypted.body };
    }),
  );

  return { ...result, history };
}
