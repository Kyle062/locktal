export const SEARCH_MODES = {
  private: {
    label: "Private key",
    title: "Chat with a private key",
    field: "Private key",
    placeholder: "Paste the 64-character private key",
    note: "Someone shares this key with you directly. Enter it to send a chat request or open an existing chat.",
    empty: "No account matches that private key.",
  },
  public: {
    label: "Public key",
    title: "Verify a public key",
    field: "Public key",
    placeholder: "Paste the 64-character public key",
    note: "Public keys let you verify someone's profile & key fingerprint, check your connection status, or send an introduction request.",
    empty: "No account matches that public key.",
  },
};

export const RELATIONSHIP_LABELS = {
  accepted: "Verified contact",
  pending_outgoing: "Request sent (pending)",
  pending_incoming: "Incoming request awaiting your response",
  blocked: "Blocked",
  none: "Not connected",
};

export const REQUEST_RESULT_MESSAGES = {
  sent: "Request sent.",
  accepted: "The existing request was accepted.",
  already_pending: "You already have a pending request to this user.",
  already_accepted: "Your request has already been accepted.",
};

export function canSendRequest(status) {
  return status === "none" || status === "pending_incoming";
}

export function keyTypeMismatchMessage(mode) {
  return mode === "private"
    ? "That is a public key. Switch to Public key lookup to view the profile."
    : "That is a private key. Switch to Private key to send a chat request.";
}

export function relationshipPillClass(status) {
  if (status === "accepted") return "active";
  if (status === "blocked") return "revoked";
  if (String(status).startsWith("pending")) return "pending";
  return "";
}
