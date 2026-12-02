export const KEY_PATTERN = /^[0-9a-f]{64}$/;
export const USER_ID_PATTERN = /^[0-9a-f]{32}$/i;

export function normalizeKey(value) {
  return String(value || "").trim().toLowerCase();
}

export function isAccountKey(value) {
  return KEY_PATTERN.test(normalizeKey(value));
}

export function isUserId(value) {
  return USER_ID_PATTERN.test(String(value || "").trim());
}

export function looksLikeUserId(value) {
  return isUserId(value);
}
