import { API_URL, authHeaders, readResponse } from "./httpClient.js";
import {
  exportPublicKey,
  generateDeviceKeys,
  generateEncryptionKeys,
  signMessage,
} from "../crypto/deviceCrypto.js";
import { saveDevice } from "../storage/deviceStorage.js";
import { USER_ID_PATTERN } from "../logic/keyValidation.js";

export class DeviceApiError extends Error {
  constructor(status, message) {
    super(message);
    this.name = "DeviceApiError";
    this.status = status;
  }
}

export async function registerAccount(displayName, accountKey) {
  const response = await fetch(`${API_URL}/accounts/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      display_name: displayName,
      account_key: accountKey,
    }),
  });

  return readResponse(response, "Registration failed.");
}

export async function login(identifier, accountKey) {
  const trimmed = identifier.trim();
  const body = {
    account_key: accountKey.trim(),
  };

  if (USER_ID_PATTERN.test(trimmed)) {
    body.user_id = trimmed.toLowerCase();
  } else {
    body.display_name = trimmed;
  }

  const response = await fetch(`${API_URL}/accounts/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  return readResponse(response, "Could not log in. Please try again.");
}

export async function getCurrentSession(token) {
  const response = await fetch(`${API_URL}/sessions/current`, {
    headers: authHeaders(token),
  });

  if (response.status === 401) return null;

  if (!response.ok) {
    throw new Error("Could not check the session.");
  }

  return response.json();
}

export async function getAccountKeys(token) {
  const response = await fetch(`${API_URL}/accounts/keys`, {
    headers: authHeaders(token),
  });

  return readResponse(response, "Could not load the account keys.");
}

export async function revealPrivateKey(token, accountKey) {
  const response = await fetch(`${API_URL}/accounts/reveal-private-key`, {
    method: "POST",
    headers: authHeaders(token, true),
    body: JSON.stringify({ account_key: accountKey }),
  });

  return readResponse(response, "Could not unlock the private key.");
}

export async function logout(token) {
  const response = await fetch(`${API_URL}/sessions/logout`, {
    method: "POST",
    headers: authHeaders(token),
  });

  if (!response.ok) {
    throw new Error("Could not end the server session.");
  }
}

async function postDeviceJson(path, body) {
  const response = await fetch(`${API_URL}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  let data = null;

  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    const detail =
      typeof data?.detail === "string" ? data.detail : "Request failed.";
    throw new DeviceApiError(response.status, detail);
  }

  return data;
}

export async function registerNewDevice(loginTicket, deviceName, userId) {
  const keys = await generateDeviceKeys();
  const publicKeySpki = await exportPublicKey(keys.publicKey);
  const encryptionKeys = await generateEncryptionKeys();
  const encryptionPublicKeySpki = await exportPublicKey(
    encryptionKeys.publicKey,
  );

  const challenge = await postDeviceJson("/devices/registration/challenge", {
    login_ticket: loginTicket,
    device_name: deviceName,
    public_key_spki: publicKeySpki,
    encryption_public_key_spki: encryptionPublicKeySpki,
  });

  // Save the key before completing. If the final response is lost, the next
  // login retries as a returning device instead of leaving an orphan record.
  await saveDevice({
    userId,
    deviceId: challenge.device_id,
    deviceName,
    privateKey: keys.privateKey,
    publicKey: keys.publicKey,
    encryptionPrivateKey: encryptionKeys.privateKey,
    encryptionPublicKey: encryptionKeys.publicKey,
    encryptionPublicKeySpki,
    createdAt: new Date().toISOString(),
  });

  const signature = await signMessage(keys.privateKey, challenge.message);

  return postDeviceJson("/devices/registration/complete", {
    login_ticket: loginTicket,
    device_id: challenge.device_id,
    challenge_id: challenge.challenge_id,
    signature,
  });
}

export async function loginReturningDevice(loginTicket, device) {
  const challenge = await postDeviceJson("/devices/login/challenge", {
    login_ticket: loginTicket,
    device_id: device.deviceId,
  });

  const signature = await signMessage(device.privateKey, challenge.message);

  return postDeviceJson("/devices/login/complete", {
    login_ticket: loginTicket,
    device_id: device.deviceId,
    challenge_id: challenge.challenge_id,
    signature,
  });
}
