import {
  MAX_ACCOUNT_KEY_LENGTH,
  MIN_ACCOUNT_KEY_LENGTH,
  normalizeKey,
  validateAccountKey,
} from "../logic/keyValidation.js";

// Client-side key stretching.
//
// A generated account key is 32 random bytes (64 lowercase hex characters).
// Before the key is sent to the existing register and login endpoints, the
// browser runs PBKDF2-HMAC-SHA256 over it with a fixed, domain-separated salt.
// The result is always 32 bytes, formatted as 64 lowercase hex characters.
//
// This is a client-side normalization step, not end-to-end encryption. The
// backend still stores only a SHA-256 hash of the submitted value, and messages
// remain plaintext in MySQL. The raw key is never persisted by this module.
// These values are part of the login contract. Changing the salt or iteration
// count would invalidate every account created with this client-side stretch.
export const ACCOUNT_KEY_KDF = "PBKDF2-HMAC-SHA256";
export const ACCOUNT_KEY_KDF_ITERATIONS = 210000;
export const ACCOUNT_KEY_KDF_SALT = "locktalk-account-key-stretch-v1";
export const ACCOUNT_KEY_ALGORITHM_LABEL = "CSPRNG + PBKDF2-SHA256";

const sessionGeneratedKeys = new Set();
let currentGeneratedKey = "";
let collisionCount = 0;

function bytesToHex(bytes) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join(
    "",
  );
}

export function generateAccountKey() {
  const bytes = new Uint8Array(32);
  window.crypto.getRandomValues(bytes);

  return bytesToHex(bytes);
}

// Generates a key and keeps a session-only record so a duplicate generated in
// this tab is never handed to the user. A CSPRNG collision is vanishingly
// unlikely, but the loop makes the guarantee explicit.
export function generateUniqueAccountKey() {
  const attempts = 8;

  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const candidate = generateAccountKey();

    if (!sessionGeneratedKeys.has(candidate)) {
      sessionGeneratedKeys.add(candidate);
      currentGeneratedKey = candidate;
      return candidate;
    }

    collisionCount += 1;
  }

  throw new Error(
    "Could not generate a unique account key. Please try again.",
  );
}

// The active generated key is considered unique. Previously generated keys are
// remembered so the same value cannot be presented twice in one session.
export function isAccountKeyUniqueInSession(key) {
  const normalized = normalizeKey(key);

  if (!normalized) return true;

  return (
    normalized === currentGeneratedKey || !sessionGeneratedKeys.has(normalized)
  );
}

export function getAccountKeySessionStats() {
  return {
    generatedCount: sessionGeneratedKeys.size,
    collisionCount,
  };
}

// Derives the value sent as `account_key`. The input may be shorter when the
// configured minimum is lowered, but the output is always 64 lowercase hex
// characters because the backend contract requires that exact format.
export async function deriveAccountKeyForSubmission(rawKey) {
  const validation = validateAccountKey(rawKey);

  if (!validation.valid) {
    throw new Error(validation.message);
  }

  if (!window.crypto?.subtle) {
    throw new Error(
      "Web Crypto is not available in this browser. Use localhost or HTTPS.",
    );
  }

  const encoder = new TextEncoder();
  const keyMaterial = await window.crypto.subtle.importKey(
    "raw",
    encoder.encode(validation.normalized),
    "PBKDF2",
    false,
    ["deriveBits"],
  );

  const derivedBits = await window.crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: encoder.encode(ACCOUNT_KEY_KDF_SALT),
      iterations: ACCOUNT_KEY_KDF_ITERATIONS,
      hash: "SHA-256",
    },
    keyMaterial,
    256,
  );

  return bytesToHex(new Uint8Array(derivedBits));
}

export { MIN_ACCOUNT_KEY_LENGTH, MAX_ACCOUNT_KEY_LENGTH };
