const E2EE_PREFIX = "e2ee:v1:";
const E2EE_ALGORITHM = "ECDH-P256-AES-GCM";
const P256 = { name: "ECDH", namedCurve: "P-256" };
const AES_GCM = { name: "AES-GCM", length: 256 };

function bytesToBase64(bytes) {
  const input = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binary = "";

  for (const byte of input) {
    binary += String.fromCharCode(byte);
  }

  return btoa(binary);
}

function base64ToBytes(value) {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);

  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }

  return bytes;
}

function randomBytes(length) {
  const bytes = new Uint8Array(length);
  window.crypto.getRandomValues(bytes);
  return bytes;
}

async function importPublicKey(spkiBase64) {
  return window.crypto.subtle.importKey(
    "spki",
    base64ToBytes(spkiBase64),
    P256,
    false,
    [],
  );
}

async function deriveSharedKey(privateKey, publicKey) {
  return window.crypto.subtle.deriveKey(
    { name: "ECDH", public: publicKey },
    privateKey,
    AES_GCM,
    false,
    ["encrypt", "decrypt"],
  );
}

async function importMessageKey(keyBytes) {
  return window.crypto.subtle.importKey("raw", keyBytes, AES_GCM, false, [
    "encrypt",
    "decrypt",
  ]);
}

function encodeEnvelope(envelope) {
  const json = new TextEncoder().encode(JSON.stringify(envelope));
  return E2EE_PREFIX + bytesToBase64(json);
}

function parseEnvelope(body) {
  if (typeof body !== "string" || !body.startsWith(E2EE_PREFIX)) {
    return null;
  }

  try {
    const json = base64ToBytes(body.slice(E2EE_PREFIX.length));
    return JSON.parse(new TextDecoder().decode(json));
  } catch {
    return null;
  }
}

export function isEncryptedMessage(body) {
  return parseEnvelope(body) !== null;
}

export async function encryptMessage(plaintext, targets) {
  if (!window.crypto?.subtle) {
    throw new Error("This browser cannot encrypt messages.");
  }

  const validTargets = (targets || []).filter(
    (target) =>
      target?.device_id &&
      target?.encryption_public_key_spki,
  );

  if (validTargets.length === 0) {
    throw new Error("No encryption keys found for this chat.");
  }

  const ephemeralKeyPair = await window.crypto.subtle.generateKey(
    P256,
    true,
    ["deriveKey"],
  );

  const ephemeralPublicSpki = bytesToBase64(
    await window.crypto.subtle.exportKey("spki", ephemeralKeyPair.publicKey),
  );

  const messageKey = randomBytes(32);
  const messageIv = randomBytes(12);
  const messageKeyForEncryption = await importMessageKey(messageKey);
  const plaintextBytes = new TextEncoder().encode(String(plaintext));

  const ciphertext = await window.crypto.subtle.encrypt(
    { name: "AES-GCM", iv: messageIv },
    messageKeyForEncryption,
    plaintextBytes,
  );

  const wrappedKeys = await Promise.all(
    validTargets.map(async (target) => {
      const recipientPublicKey = await importPublicKey(
        target.encryption_public_key_spki,
      );
      const sharedKey = await deriveSharedKey(
        ephemeralKeyPair.privateKey,
        recipientPublicKey,
      );
      const wrappingIv = randomBytes(12);
      const wrapped = await window.crypto.subtle.encrypt(
        { name: "AES-GCM", iv: wrappingIv },
        sharedKey,
        messageKey,
      );

      return {
        device_id: target.device_id,
        user_id: target.user_id ?? null,
        iv: bytesToBase64(wrappingIv),
        key: bytesToBase64(new Uint8Array(wrapped)),
      };
    }),
  );

  return encodeEnvelope({
    version: 1,
    algorithm: E2EE_ALGORITHM,
    ephemeral_public_key_spki: ephemeralPublicSpki,
    iv: bytesToBase64(messageIv),
    ciphertext: bytesToBase64(new Uint8Array(ciphertext)),
    wrapped_keys: wrappedKeys,
  });
}

export async function decryptMessage(body, currentDevice) {
  const envelope = parseEnvelope(body);

  if (!envelope) {
    return body;
  }

  if (!currentDevice?.deviceId || !currentDevice?.encryptionPrivateKey) {
    return "[Not encrypted for this device]";
  }

  const wrappedKey = envelope.wrapped_keys?.find(
    (item) => item.device_id === currentDevice.deviceId,
  );

  if (!wrappedKey) {
    return "[Not encrypted for this device]";
  }

  try {
    const ephemeralPublicKey = await importPublicKey(
      envelope.ephemeral_public_key_spki,
    );
    const sharedKey = await deriveSharedKey(
      currentDevice.encryptionPrivateKey,
      ephemeralPublicKey,
    );
    const messageKeyBytes = new Uint8Array(
      await window.crypto.subtle.decrypt(
        { name: "AES-GCM", iv: base64ToBytes(wrappedKey.iv) },
        sharedKey,
        base64ToBytes(wrappedKey.key),
      ),
    );
    const messageKey = await importMessageKey(messageKeyBytes);
    const plaintextBytes = await window.crypto.subtle.decrypt(
      { name: "AES-GCM", iv: base64ToBytes(envelope.iv) },
      messageKey,
      base64ToBytes(envelope.ciphertext),
    );

    return new TextDecoder().decode(plaintextBytes);
  } catch {
    return "[Unable to decrypt this message on this device]";
  }
}

export async function decryptMessages(messages, currentDevice) {
  return Promise.all(
    messages.map(async (message) => ({
      ...message,
      body: await decryptMessage(message.body, currentDevice),
    })),
  );
}
