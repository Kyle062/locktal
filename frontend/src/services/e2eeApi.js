import { API_URL, authHeaders, readResponse } from "./httpClient.js";
import { exportPublicKey, generateEncryptionKeys } from "../crypto/deviceCrypto.js";
import { getDevice, saveDevice } from "../storage/deviceStorage.js";

export async function listUserEncryptionKeys(token, userId) {
  const response = await fetch(
    `${API_URL}/users/${encodeURIComponent(userId)}/encryption-keys`,
    { headers: authHeaders(token) },
  );

  const result = await readResponse(response, "Could not load encryption keys.");
  return {
    ...result,
    targets: result.targets ?? result.devices ?? [],
  };
}

export async function listGroupEncryptionKeys(token, groupId) {
  const response = await fetch(
    `${API_URL}/groups/${encodeURIComponent(groupId)}/encryption-keys`,
    { headers: authHeaders(token) },
  );

  return readResponse(response, "Could not load group encryption keys.");
}

export async function ensureCurrentDeviceEncryptionKey(token, userId) {
  const device = await getDevice(userId);

  if (!device?.deviceId) {
    throw new Error("This device is not registered.");
  }

  let nextDevice = device;

  if (!device.encryptionPrivateKey || !device.encryptionPublicKeySpki) {
    const keys = await generateEncryptionKeys();
    const encryptionPublicKeySpki = await exportPublicKey(keys.publicKey);

    nextDevice = {
      ...device,
      encryptionPrivateKey: keys.privateKey,
      encryptionPublicKey: keys.publicKey,
      encryptionPublicKeySpki,
    };
  }

  // Publish or refresh the public key; private key material never leaves this device.
  const response = await fetch(
    `${API_URL}/devices/${encodeURIComponent(nextDevice.deviceId)}/encryption-key`,
    {
      method: "POST",
      headers: authHeaders(token, true),
      body: JSON.stringify({
        encryption_public_key_spki: nextDevice.encryptionPublicKeySpki,
      }),
    },
  );

  await readResponse(response, "Could not publish encryption key.");

  const savedDevice = {
    ...nextDevice,
    encryptionKeyPublishedAt: new Date().toISOString(),
  };

  await saveDevice(savedDevice);
  return savedDevice;
}
