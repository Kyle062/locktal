import { API_URL, authHeaders, readResponse } from "../../services/httpClient.js";

export {
  getAccountKeys,
  revealPrivateKey,
} from "../../services/accountsApi.js";

export async function listDevices(token) {
  const response = await fetch(`${API_URL}/devices`, {
    headers: authHeaders(token),
  });

  return readResponse(response, "Could not load devices.");
}

export async function renameDevice(token, deviceId, deviceName) {
  const response = await fetch(`${API_URL}/devices/${deviceId}/name`, {
    method: "PATCH",
    headers: authHeaders(token, true),
    body: JSON.stringify({ device_name: deviceName }),
  });

  return readResponse(response, "Could not rename the device.");
}

export async function revokeDevice(token, deviceId) {
  const response = await fetch(`${API_URL}/devices/${deviceId}/revoke`, {
    method: "POST",
    headers: authHeaders(token),
  });

  return readResponse(response, "Could not revoke the device.");
}

export async function logoutDevice(token, deviceId) {
  const response = await fetch(`${API_URL}/devices/${deviceId}/logout`, {
    method: "POST",
    headers: authHeaders(token),
  });

  return readResponse(response, "Could not sign out that device.");
}
