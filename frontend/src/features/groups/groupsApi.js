import { API_URL, authHeaders, readResponse } from "../../services/httpClient.js";
import { encryptMessage, decryptMessages } from "../../crypto/e2ee.js";
import { listGroupEncryptionKeys, ensureCurrentDeviceEncryptionKey } from "../../services/e2eeApi.js";
// Group encryption keys come from the backend; no private keys leave the browser.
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
      headers: auth(token),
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
      headers: auth(token),
    }),
  );
}

export async function listGroupMessages(token, groupId, userId) {
  const result = await readResponse(
    await fetch(`${API_URL}/groups/${groupId}/messages`, {
      headers: auth(token),
    }),
  );

  const currentDevice = await ensureCurrentDeviceEncryptionKey(token, userId);
  const messages = await decryptMessages(result.messages || [], currentDevice);
  return { ...result, messages };
}

export async function sendGroupMessage(token, groupId, body, userId) {
  if (!userId) throw new Error("Missing current user for encryption.");

  await ensureCurrentDeviceEncryptionKey(token, userId);

  const targets = await listGroupEncryptionKeys(token, groupId);

  const targetDevices = (targets.targets || [])
    .filter((target) => target.encryption_public_key_spki);

  if (targetDevices.length === 0) {
    throw new Error("Group has no encrypted devices yet. Ask members to open the updated app.");
  }

  const encryptedBody = await encryptMessage(body, targetDevices);

  return readResponse(
    await fetch(`${API_URL}/groups/${groupId}/messages`, {
      method: "POST",
      headers: authHeaders(token, true),
      body: JSON.stringify({ body: encryptedBody }),
    }),
  );
}
