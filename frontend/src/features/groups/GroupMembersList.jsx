import {
  ArrowDownRight,
  ArrowUpRight,
  Crown,
  Shield,
  UserMinus,
} from "lucide-react";
import Icon from "../../components/Icon.jsx";
import { ROLE_LABELS } from "../../logic/groupRules.js";

export default function GroupMembersList({
  members,
  maxMembers,
  isAdmin,
  isPaused,
  busy,
  onProposeAction,
}) {
  return (
    <div>
      <small>
        Members ({members.length} / {maxMembers})
      </small>
      <div style={{ display: "grid", gap: 8, marginTop: 8 }}>
        {members.map((member) => (
          <div
            key={member.user_id}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
              flexWrap: "wrap",
            }}
          >
            <span
              style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
            >
              <span
                className="presence-dot"
                style={{
                  background: member.is_online ? "#31a24c" : "#9ca3af",
                }}
                title={member.is_online ? "Online" : "Offline"}
              />
              {member.role === "main_admin" && (
                <Icon icon={Crown} size={14} />
              )}
              {member.role === "admin" && <Icon icon={Shield} size={14} />}
              <strong>{member.display_name}</strong>
              <small>({ROLE_LABELS[member.role] || member.role})</small>
            </span>

            {isAdmin && !isPaused && member.role !== "main_admin" && (
              <div
                style={{ display: "inline-flex", gap: 6, flexWrap: "wrap" }}
              >
                {member.role === "member" && (
                  <button
                    type="button"
                    className="secondary btn-sm"
                    disabled={busy}
                    onClick={() =>
                      onProposeAction("promote_admin", member.user_id)
                    }
                  >
                    <Icon icon={ArrowUpRight} size={13} /> Vote promote
                  </button>
                )}
                {member.role === "admin" && (
                  <button
                    type="button"
                    className="secondary btn-sm"
                    disabled={busy}
                    onClick={() =>
                      onProposeAction("demote_admin", member.user_id)
                    }
                  >
                    <Icon icon={ArrowDownRight} size={13} /> Vote demote
                  </button>
                )}
                <button
                  type="button"
                  className="secondary danger btn-sm"
                  disabled={busy}
                  onClick={() =>
                    onProposeAction("remove_member", member.user_id)
                  }
                >
                  <Icon icon={UserMinus} size={13} /> Vote remove
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
