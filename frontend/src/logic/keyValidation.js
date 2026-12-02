export const KEY_PATTERN = /^[0-9a-f]{64}$/;
export const USER_ID_PATTERN = /^[0-9a-f]{32}$/i;

// Account key length settings. Generation always produces 64 hex characters.
// The minimum can be lowered (for example to 32) without changing the backend:
// every key is stretched to 64 lowercase hex characters before it is sent.
export const MIN_ACCOUNT_KEY_LENGTH = 64;
export const MAX_ACCOUNT_KEY_LENGTH = 64;
export const ACCOUNT_KEY_PATTERN = new RegExp(
  `^[0-9a-f]{${MIN_ACCOUNT_KEY_LENGTH},${MAX_ACCOUNT_KEY_LENGTH}}$`,
);

export function normalizeKey(value) {
  return String(value || "").trim().toLowerCase();
}

export function isAccountKey(value) {
  return ACCOUNT_KEY_PATTERN.test(normalizeKey(value));
}

export function isFullLengthAccountKey(value) {
  return KEY_PATTERN.test(normalizeKey(value));
}

export function isUserId(value) {
  return USER_ID_PATTERN.test(String(value || "").trim());
}

export function looksLikeUserId(value) {
  return isUserId(value);
}

export function accountKeyLengthMessage() {
  return MIN_ACCOUNT_KEY_LENGTH === MAX_ACCOUNT_KEY_LENGTH
    ? `Use exactly ${MIN_ACCOUNT_KEY_LENGTH} hex characters.`
    : `Use between ${MIN_ACCOUNT_KEY_LENGTH} and ${MAX_ACCOUNT_KEY_LENGTH} hex characters.`;
}

export function validateAccountKey(value) {
  const normalized = normalizeKey(value);
  const length = normalized.length;
  const validLength =
    length >= MIN_ACCOUNT_KEY_LENGTH && length <= MAX_ACCOUNT_KEY_LENGTH;
  // Uppercase input is normalized above. Only hex characters are accepted.
  const validFormat = /^[0-9a-f]*$/.test(normalized);
  const valid = validLength && validFormat && length > 0;

  let message = "";

  if (length === 0) {
    message = "Enter your account key.";
  } else if (!validLength) {
    message = accountKeyLengthMessage();
  } else if (!validFormat) {
    message = "Account keys use only hexadecimal characters (0-9 and a-f).";
  }

  return {
    normalized,
    length,
    validLength,
    validFormat,
    valid,
    message,
  };
}
