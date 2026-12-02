export const ROLE_LABELS = {
  main_admin: "Main admin",
  admin: "Admin",
  member: "Member",
};

export const ACTION_LABELS = {
  add_member: "Invite member",
  promote_admin: "Promote to admin",
  demote_admin: "Demote admin",
  remove_member: "Remove member",
  elect_main_admin: "Elect main admin",
};

export function isValidMemberIdentifier(value) {
  // Group membership is identified by the public profile key, never a private key.
  return /^[0-9a-f]{64}$/.test(String(value || "").trim());
}

export function voteStatusClass(status) {
  if (status === "approved") return "active";
  if (status === "rejected" || status === "cancelled") return "revoked";
  return "pending";
}
