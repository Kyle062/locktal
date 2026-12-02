import { API_URL, authHeaders, readResponse } from "../../services/httpClient.js";

export async function findUserByKey(token, key) {
  const response = await fetch(`${API_URL}/users/find`, {
    method: "POST",
    headers: authHeaders(token, true),
    body: JSON.stringify({ key }),
  });

  return readResponse(response, "Could not search users.");
}

export async function getUserPublicProfile(token, userId) {
  const response = await fetch(
    `${API_URL}/users/${encodeURIComponent(userId)}/public-key`,
    { headers: authHeaders(token) },
  );

  return readResponse(response, "Could not load public key.");
}

export async function sendMessageRequest(token, recipientUserId) {
  const response = await fetch(`${API_URL}/message-requests`, {
    method: "POST",
    headers: authHeaders(token, true),
    body: JSON.stringify({ recipient_user_id: recipientUserId }),
  });

  return readResponse(response);
}

export async function listIncomingRequests(token) {
  const response = await fetch(`${API_URL}/message-requests/incoming`, {
    headers: authHeaders(token),
  });

  return readResponse(response);
}

export async function respondToRequest(token, requestId, action) {
  const response = await fetch(
    `${API_URL}/message-requests/${requestId}/respond`,
    {
      method: "POST",
      headers: authHeaders(token, true),
      body: JSON.stringify({ action }),
    },
  );

  return readResponse(response);
}

export async function listContacts(token) {
  const response = await fetch(`${API_URL}/message-requests/contacts`, {
    headers: authHeaders(token),
  });

  return readResponse(response);
}

export async function listBlockedUsers(token) {
  const response = await fetch(`${API_URL}/message-requests/blocks`, {
    headers: authHeaders(token),
  });

  return readResponse(response);
}

export async function blockUser(token, userId) {
  const response = await fetch(
    `${API_URL}/message-requests/blocks/${userId}`,
    {
      method: "POST",
      headers: authHeaders(token),
    },
  );

  return readResponse(response);
}

export async function unblockUser(token, userId) {
  const response = await fetch(
    `${API_URL}/message-requests/blocks/${userId}/unblock`,
    {
      method: "POST",
      headers: authHeaders(token),
    },
  );

  return readResponse(response);
}
