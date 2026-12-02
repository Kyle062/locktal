import { API_URL, authHeaders, readResponse } from "../../services/httpClient.js";

function auth(token) {
  return authHeaders(token);
}

export async function listGroups(token) {
  return readResponse(
    await fetch(`${API_URL}/groups`, { headers: auth(token) }),
  );
}

export async function createGroup(token, name) {
  return readResponse(
    await fetch(`${API_URL}/groups`, {
      method: "POST",
      headers: authHeaders(token, true),
      body: JSON.stringify({ name }),
    }),
  );
}

export async function renameGroup(token, groupId, name) {
  return readResponse(
    await fetch(`${API_URL}/groups/${groupId}/name`, {
      method: "PATCH",
      headers: authHeaders(token, true),
      body: JSON.stringify({ name }),
    }),
  );
}

export async function listGroupDetails(token, groupId) {
  return readResponse(
    await fetch(`${API_URL}/groups/${groupId}/members`, {
      headers: authHeaders(token),
    }),
  );
}

export async function proposeGroupVote(
  token,
  groupId,
  actionType,
  targetIdentifier,
) {
  return readResponse(
    await fetch(`${API_URL}/groups/${groupId}/votes`, {
      method: "POST",
      headers: authHeaders(token, true),
      body: JSON.stringify({
        action_type: actionType,
        target_identifier: targetIdentifier,
      }),
    }),
  );
}

export async function castGroupVote(token, groupId, voteId, payload) {
  return readResponse(
    await fetch(`${API_URL}/groups/${groupId}/votes/${voteId}/cast`, {
      method: "POST",
      headers: authHeaders(token, true),
      body: JSON.stringify(payload),
    }),
  );
}

export async function listGroupInvitations(token) {
  return readResponse(
    await fetch(`${API_URL}/groups/invitations`, { headers: auth(token) }),
  );
}

export async function respondGroupInvitation(token, invitationId, action) {
  return readResponse(
    await fetch(`${API_URL}/groups/invitations/${invitationId}/respond`, {
      method: "POST",
      headers: authHeaders(token, true),
      body: JSON.stringify({ action }),
    }),
  );
}

export async function leaveGroup(token, groupId) {
  return readResponse(
    await fetch(`${API_URL}/groups/${groupId}/leave`, {
      method: "POST",
      headers: authHeaders(token),
    }),
  );
}

export async function listGroupMessages(token, groupId) {
  return readResponse(
    await fetch(`${API_URL}/groups/${groupId}/messages`, {
      headers: authHeaders(token),
    }),
  );
}

export async function sendGroupMessage(token, groupId, body) {
  return readResponse(
    await fetch(`${API_URL}/groups/${groupId}/messages`, {
      method: "POST",
      headers: authHeaders(token, true),
      body: JSON.stringify({ body }),
    }),
  );
}
