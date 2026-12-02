import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Check,
  Crown,
  LoaderCircle,
  LogOut,
  Mail,
  Pencil,
  Plus,
  Send,
  ShieldAlert,
  UserPlus,
  Users,
  Vote,
  X,
} from "lucide-react";
import {
  castGroupVote,
  createGroup,
  leaveGroup,
  listGroupDetails,
  listGroupMessages,
  proposeGroupVote,
  renameGroup,
  respondGroupInvitation,
  sendGroupMessage,
} from "./groupsApi.js";
import { useRealtime } from "../../hooks/useRealtime.js";
import useStickToBottom from "../../hooks/useStickToBottom.js";
import { formatDateTime } from "../../utils/time.js";
import {
  ACTION_LABELS,
  ROLE_LABELS,
  isValidMemberIdentifier,
  voteStatusClass,
} from "../../logic/groupRules.js";
import Icon from "../../components/Icon.jsx";
import MessageText from "../../components/MessageText.jsx";
import GroupMembersList from "./GroupMembersList.jsx";
import ConfirmModal from "../../components/ConfirmModal.jsx";

export default function GroupManager({
  sessionToken,
  account,
  groups,
  invitations,
  loading,
  error,
  reloadGroups,
  onOpenGroup,
  initialGroupId,
  fullView = false,
}) {
  const [newName, setNewName] = useState("");
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");

  const [activeGroup, setActiveGroup] = useState(null);
  const [members, setMembers] = useState([]);
  const [votes, setVotes] = useState([]);
  const [messages, setMessages] = useState([]);
  const [suggestKey, setSuggestKey] = useState("");
  const [draft, setDraft] = useState("");
  const [chatError, setChatError] = useState("");
  const [chatLoading, setChatLoading] = useState(false);

  const [editingName, setEditingName] = useState(false);
  const [renameDraft, setRenameDraft] = useState("");
  const [shareHistoryChoice, setShareHistoryChoice] = useState({});
  const [candidateChoice, setCandidateChoice] = useState({});
  const [leaveConfirmation, setLeaveConfirmation] = useState(null);

  const { endRef, pinToBottom } = useStickToBottom(messages.length);

  const refreshActiveGroup = useCallback(
    async (groupId, showLoading = false) => {
      if (!groupId) return;
      if (showLoading) setChatLoading(true);
      setChatError("");
      try {
        const [detailsResult, messagesResult] = await Promise.all([
          listGroupDetails(sessionToken, groupId),
          listGroupMessages(sessionToken, groupId, account?.user_id),
        ]);
        setActiveGroup(detailsResult.group);
        setMembers(detailsResult.members || []);
        setVotes(detailsResult.votes || []);
        setMessages(messagesResult.messages || []);
      } catch (err) {
        const msg = err.message || "Could not load group.";
        if (msg.toLowerCase().includes("not found")) {
          setActiveGroup(null);
          setMembers([]);
          setVotes([]);
          setMessages([]);
          setActionError("That group is no longer available.");
        } else {
          setChatError(msg);
        }
      } finally {
        if (showLoading) setChatLoading(false);
      }
    },
    [sessionToken, account?.user_id],
  );

  useRealtime((event) => {
    if (event.type === "group_update" || event.type === "group_invitation") {
      if (activeGroup && (!event.group_id || event.group_id === activeGroup.group_id)) {
        refreshActiveGroup(activeGroup.group_id, false);
      }
    }

    if (
      event.type === "group_message" &&
      activeGroup &&
      event.group_id === activeGroup.group_id
    ) {
      listGroupMessages(sessionToken, activeGroup.group_id, account?.user_id)
        .then((result) => setMessages(result.messages || []))
        .catch(() => {});
    }
  });

  async function openGroup(group) {
    setEditingName(false);
    setRenameDraft(group.name || "");
    onOpenGroup?.(group);
    await refreshActiveGroup(group.group_id, true);
  }

  async function handleCreate(event) {
    event.preventDefault();
    if (busy) return;
    const name = newName.trim();
    if (!name) return;
    setBusy(true);
    setActionError("");
    try {
      const created = await createGroup(sessionToken, name);
      setNewName("");
      await reloadGroups(false);
      if (created.group) {
        await openGroup(created.group);
      }
    } catch (err) {
      setActionError(err.message || "Could not create group.");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!initialGroupId) return;

    refreshActiveGroup(initialGroupId, true).catch(() => {});
  }, [initialGroupId, refreshActiveGroup]);

  async function handleInvitation(invitationId, action) {
    if (busy) return;
    setBusy(true);
    setActionError("");
    try {
      const res = await respondGroupInvitation(sessionToken, invitationId, action);
      await reloadGroups(false);
      if (action === "accept" && res.group_id) {
        onOpenGroup?.({ group_id: res.group_id });
        await refreshActiveGroup(res.group_id, true);
      }
    } catch (err) {
      setActionError(err.message || "Could not respond to invitation.");
    } finally {
      setBusy(false);
    }
  }

  async function handleRename(event) {
    event.preventDefault();
    if (!activeGroup || busy) return;
    const trimmed = renameDraft.trim();
    if (!trimmed) return;
    setBusy(true);
    setChatError("");
    try {
      await renameGroup(sessionToken, activeGroup.group_id, trimmed);
      setEditingName(false);
      await Promise.all([
        reloadGroups(false),
        refreshActiveGroup(activeGroup.group_id, false),
      ]);
    } catch (err) {
      setChatError(err.message || "Could not rename group.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSuggestMember(event) {
    event.preventDefault();
    if (!activeGroup || busy) return;
    const value = suggestKey.trim().toLowerCase();
    if (!isValidMemberIdentifier(value)) {
      setChatError("Enter a full 64-character public key.");
      return;
    }
    setBusy(true);
    setChatError("");
    try {
      await proposeGroupVote(sessionToken, activeGroup.group_id, "add_member", value);
      setSuggestKey("");
      await refreshActiveGroup(activeGroup.group_id, false);
    } catch (err) {
      setChatError(err.message || "Could not suggest member.");
    } finally {
      setBusy(false);
    }
  }

  async function handleProposeAction(actionType, targetUserId) {
    if (!activeGroup || busy) return;
    setBusy(true);
    setChatError("");
    try {
      await proposeGroupVote(sessionToken, activeGroup.group_id, actionType, targetUserId);
      await refreshActiveGroup(activeGroup.group_id, false);
    } catch (err) {
      setChatError(err.message || "Could not start vote.");
    } finally {
      setBusy(false);
    }
  }

  async function handleCastNormalVote(vote, decision) {
    if (!activeGroup || busy) return;
    setBusy(true);
    setChatError("");
    try {
      const shareHistory = Boolean(
        shareHistoryChoice[vote.vote_id] ?? vote.my_ballot?.share_history ?? false,
      );
      await castGroupVote(sessionToken, activeGroup.group_id, vote.vote_id, {
        decision,
        share_history: decision === "approve" ? shareHistory : false,
      });
      await Promise.all([
        reloadGroups(false),
        refreshActiveGroup(activeGroup.group_id, false),
      ]);
    } catch (err) {
      setChatError(err.message || "Could not cast vote.");
    } finally {
      setBusy(false);
    }
  }

  async function handleCastElectionVote(vote) {
    if (!activeGroup || busy) return;
    const candidateId =
      candidateChoice[vote.vote_id] ||
      vote.my_ballot?.candidate_user_id ||
      members[0]?.user_id ||
      "";
    if (!candidateId) return;

    setBusy(true);
    setChatError("");
    try {
      await castGroupVote(sessionToken, activeGroup.group_id, vote.vote_id, {
        candidate_user_id: candidateId,
      });
      await Promise.all([
        reloadGroups(false),
        refreshActiveGroup(activeGroup.group_id, false),
      ]);
    } catch (err) {
      setChatError(err.message || "Could not cast election vote.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSend(event) {
    event.preventDefault();
    if (!activeGroup || busy) return;
    const body = draft.trim();
    if (!body) return;
    setBusy(true);
    setChatError("");
    try {
      await sendGroupMessage(sessionToken, activeGroup.group_id, body, account?.user_id);
      setDraft("");
      pinToBottom();
      const result = await listGroupMessages(sessionToken, activeGroup.group_id, account?.user_id);
      setMessages(result.messages || []);
    } catch (err) {
      setChatError(err.message || "Could not send group message.");
    } finally {
      setBusy(false);
    }
  }

  function handleLeave() {
    if (!activeGroup || busy) return;

    const msg =
      activeGroup.role === "main_admin"
        ? activeGroup.member_count <= 1
          ? `Leave and close "${activeGroup.name}"? No other members remain.`
          : `Leave "${activeGroup.name}"? Pending votes will be cancelled and remaining members/admins will elect a new main admin.`
        : `Leave "${activeGroup.name}"?`;

    setLeaveConfirmation({ message: msg, groupId: activeGroup.group_id });
  }

  async function confirmLeave() {
    if (!leaveConfirmation || busy) return;

    setBusy(true);
    setChatError("");
    try {
      await leaveGroup(sessionToken, leaveConfirmation.groupId);
      setActiveGroup(null);
      setMembers([]);
      setVotes([]);
      setMessages([]);
      setLeaveConfirmation(null);
      await reloadGroups(false);
    } catch (err) {
      setChatError(err.message || "Could not leave group.");
    } finally {
      setBusy(false);
    }
  }

  const isAdmin =
    activeGroup?.role === "main_admin" || activeGroup?.role === "admin";
  const isPaused = Boolean(activeGroup?.membership_paused);

  return (
    <section className={`contacts-list ${fullView ? "group-chat-full-view" : ""}`}>
      {invitations.length > 0 && (
        <section className="contacts-list" style={{ marginTop: 0, marginBottom: 16 }}>
          <div className="section-header">
            <span className="section-icon">
              <Icon icon={Mail} size={18} />
            </span>
            <h3>Group invitations</h3>
          </div>

          {invitations.map((inv) => (
            <div className="user-result" key={inv.invitation_id}>
              <div className="contact-header">
                <strong>{inv.group_name}</strong>
                <span className="status-pill active">
                  {inv.member_count}/{inv.max_members} members
                </span>
              </div>
              <small>
                Invited by {inv.invited_by_name} •{" "}
                {inv.share_history
                  ? "Earlier chat history shared"
                  : "New messages only (history not shared)"}
              </small>
              {inv.membership_paused && (
                <p className="warning">
                  Membership is paused while this group elects a new main admin.
                </p>
              )}
              <div className="button-row">
                <button
                  type="button"
                  disabled={busy || inv.membership_paused}
                  onClick={() => handleInvitation(inv.invitation_id, "accept")}
                >
                  <Icon icon={Check} size={15} /> Accept
                </button>
                <button
                  type="button"
                  className="secondary"
                  disabled={busy}
                  onClick={() => handleInvitation(inv.invitation_id, "decline")}
                >
                  <Icon icon={X} size={15} /> Decline
                </button>
              </div>
            </div>
          ))}
        </section>
      )}

      <div className="section-header">
        <span className="section-icon">
          <Icon icon={Users} size={18} />
        </span>
        <h3>Private groups</h3>
      </div>

      <p className="device-hint">
        Groups are private, unsearchable, and capped at 60 active members.
      </p>

      <form className="registration-form" onSubmit={handleCreate}>
        <label htmlFor="group-name">New group name</label>
        <div className="inline-input-row">
          <input
            id="group-name"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            maxLength={100}
            placeholder="e.g. Project team"
          />
          <button type="submit" disabled={busy || !newName.trim()}>
            {busy ? (
              <Icon icon={LoaderCircle} size={15} className="spin" />
            ) : (
              <Icon icon={Plus} size={15} />
            )}{" "}
            Create
          </button>
        </div>
      </form>

      {loading && (
        <p>
          <Icon icon={LoaderCircle} size={15} className="spin" /> Loading groups...
        </p>
      )}
      {(error || actionError) && (
        <p className="registration-notice" role="alert">
          {error || actionError}
        </p>
      )}

      {!loading && !(error || actionError) && groups.length === 0 && (
        <div className="empty-state">
          <div className="empty-state-icon">
            <Icon icon={Users} size={24} />
          </div>
          <p>No groups yet. Create one or accept an invitation.</p>
        </div>
      )}

      {!loading &&
        groups.map((group) => {
          const isSelected = activeGroup?.group_id === group.group_id;
          return (
            <div
              className={`user-result ${isSelected ? "user-result-active" : ""}`}
              key={group.group_id}
            >
              <div className="contact-header">
                <strong>{group.name}</strong>
                <span className="status-pill active">
                  {ROLE_LABELS[group.role] || group.role}
                </span>
                {group.membership_paused && (
                  <span className="status-pill revoked">Election pending</span>
                )}
              </div>
              <small>
                {group.member_count} / {group.max_members || 60} members
              </small>
              <div className="button-row">
                <button
                  type="button"
                  className={isSelected ? "secondary" : ""}
                  onClick={() => openGroup(group)}
                >
                  {isSelected ? "Reload" : "Open"}
                </button>
              </div>
            </div>
          );
        })}

      {activeGroup && (
        <div className="user-result group-chat-active" style={{ gap: 14 }}>
          <div className="contact-header">
            <strong>{activeGroup.name}</strong>
            <span className="status-pill active">
              {ROLE_LABELS[activeGroup.role] || activeGroup.role}
            </span>
            <span className="status-pill">
              {activeGroup.member_count}/{activeGroup.max_members || 60}
            </span>
            {activeGroup.role === "main_admin" && !editingName && (
              <button
                type="button"
                className="secondary btn-sm"
                onClick={() => {
                  setRenameDraft(activeGroup.name);
                  setEditingName(true);
                }}
              >
                <Icon icon={Pencil} size={14} /> Rename
              </button>
            )}
          </div>

          {editingName && (
            <form className="registration-form" onSubmit={handleRename}>
              <label htmlFor="rename-group-input">New group name</label>
              <div className="inline-input-row">
                <input
                  id="rename-group-input"
                  value={renameDraft}
                  onChange={(e) => setRenameDraft(e.target.value)}
                  maxLength={100}
                  required
                />
                <button type="submit" disabled={busy || !renameDraft.trim()}>
                  Save
                </button>
                <button
                  type="button"
                  className="secondary"
                  disabled={busy}
                  onClick={() => setEditingName(false)}
                >
                  Cancel
                </button>
              </div>
            </form>
          )}

          <p className="direct-chat-warning">
            <Icon icon={ShieldAlert} size={16} />
            <span>
              Group messages are end-to-end encrypted in your browser; the
              server relays opaque ciphertext. Removed members retain anything
              they previously viewed or copied.
            </span>
          </p>

          {isPaused && (
            <p className="registration-notice warning" role="status">
              <Icon icon={AlertTriangle} size={16} />
              <span>
                The main admin left. Membership changes are paused until
                eligible voters elect a new main admin (&gt; 50% majority).
              </span>
            </p>
          )}

          {chatLoading ? (
            <p>
              <Icon icon={LoaderCircle} size={15} className="spin" /> Loading group...
            </p>
          ) : (
            <>
              <GroupMembersList
                members={members}
                maxMembers={activeGroup.max_members || 60}
                isAdmin={isAdmin}
                isPaused={isPaused}
                busy={busy}
                onProposeAction={handleProposeAction}
              />

              {!isPaused && (
                <form className="registration-form" onSubmit={handleSuggestMember}>
                  <label htmlFor="group-member-id">
                    Suggest a member to invite (by public key)
                  </label>
                  <div className="inline-input-row">
                    <input
                      id="group-member-id"
                      value={suggestKey}
                      onChange={(e) => setSuggestKey(e.target.value)}
                      maxLength={64}
                      placeholder="64-character public key"
                      autoComplete="off"
                      spellCheck={false}
                    />
                    <button type="submit" disabled={busy || !suggestKey.trim()}>
                      <Icon icon={UserPlus} size={15} /> Suggest
                    </button>
                  </div>
                </form>
              )}

              {votes.length > 0 && (
                <div style={{ display: "grid", gap: 10 }}>
                  <small style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                    <Icon icon={Vote} size={14} /> Group votes
                  </small>
                  {votes.map((vote) => {
                    const isElection = vote.action_type === "elect_main_admin";
                    const currentShareHistory =
                      shareHistoryChoice[vote.vote_id] ??
                      vote.my_ballot?.share_history ??
                      false;
                    const currentCandidate =
                      candidateChoice[vote.vote_id] ||
                      vote.my_ballot?.candidate_user_id ||
                      members[0]?.user_id ||
                      "";

                    return (
                      <div
                        key={vote.vote_id}
                        className="device-card"
                        style={{ padding: 12 }}
                      >
                        <div className="contact-header">
                          <strong>
                            {ACTION_LABELS[vote.action_type] || vote.action_type}
                            {vote.target_display_name ? `: ${vote.target_display_name}` : ""}
                          </strong>
                          <span
                            className={`status-pill ${voteStatusClass(vote.status)}`}
                          >
                            {vote.status}
                          </span>
                        </div>

                        <small>
                          Started by {vote.proposed_by_name} •{" "}
                          {vote.eligible_voters
                            .map((v) => `${v.display_name} (${v.weight_percent}%)`)
                            .join(", ")}
                        </small>

                        {!isElection && (
                          <small>
                            Approve: {vote.approve_percent}% • Reject: {vote.reject_percent}%
                            {vote.action_type === "add_member"
                              ? ` • Share history: ${vote.share_history_percent}%`
                              : ""}
                          </small>
                        )}

                        {vote.ballots.length > 0 && (
                          <small>
                            Ballots:{" "}
                            {vote.ballots
                              .map((b) =>
                                isElection
                                  ? `${b.voter_display_name} -> ${b.candidate_display_name || "?"}`
                                  : `${b.voter_display_name}: ${b.decision}${
                                      vote.action_type === "add_member" && b.decision === "approve"
                                        ? b.share_history
                                          ? " (+history)"
                                          : " (no history)"
                                        : ""
                                    }`,
                              )
                              .join(" | ")}
                          </small>
                        )}

                        {vote.status === "pending" && vote.is_eligible && !isElection && (
                          <div style={{ display: "grid", gap: 8 }}>
                            {vote.action_type === "add_member" && (
                              <label className="checkbox-label">
                                <input
                                  type="checkbox"
                                  checked={currentShareHistory}
                                  onChange={(e) =>
                                    setShareHistoryChoice((prev) => ({
                                      ...prev,
                                      [vote.vote_id]: e.target.checked,
                                    }))
                                  }
                                />
                                Share earlier chat history if approved (default: no)
                              </label>
                            )}
                            <div className="button-row">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleCastNormalVote(vote, "approve")}
                              >
                                <Icon icon={Check} size={14} />{" "}
                                {vote.my_ballot?.decision === "approve" ? "Approved (update)" : "Approve"}
                              </button>
                              <button
                                type="button"
                                className="secondary"
                                disabled={busy}
                                onClick={() => handleCastNormalVote(vote, "reject")}
                              >
                                <Icon icon={X} size={14} />{" "}
                                {vote.my_ballot?.decision === "reject" ? "Rejected" : "Reject"}
                              </button>
                            </div>
                          </div>
                        )}

                        {vote.status === "pending" && vote.is_eligible && isElection && (
                          <div className="inline-input-row">
                            <select
                              aria-label="Select main admin candidate"
                              value={currentCandidate}
                              onChange={(e) =>
                                setCandidateChoice((prev) => ({
                                  ...prev,
                                  [vote.vote_id]: e.target.value,
                                }))
                              }
                            >
                              {members.map((m) => (
                                <option key={m.user_id} value={m.user_id}>
                                  {m.display_name} ({ROLE_LABELS[m.role] || m.role})
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              disabled={busy || !currentCandidate}
                              onClick={() => handleCastElectionVote(vote)}
                            >
                              <Icon icon={Crown} size={14} /> Vote for main admin
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              <div
                className="direct-chat-messages"
                aria-label="Group messages"
                style={{ minHeight: 180 }}
              >
                {messages.length === 0 && (
                  <p className="device-hint">No visible messages yet.</p>
                )}
                {messages.map((item) => {
                  const mine = item.sender_user_id === account.user_id;
                  return (
                    <article
                      className={`direct-message ${mine ? "mine" : "theirs"}`}
                      key={item.message_id}
                    >
                      <strong>{mine ? "You" : item.sender_display_name}</strong>
                      <p>
                        <MessageText text={item.body} />
                      </p>
                      <small>{formatDateTime(item.created_at)}</small>
                    </article>
                  );
                })}
                <div ref={endRef} aria-hidden="true" />
              </div>

              <form className="direct-chat-composer" onSubmit={handleSend}>
                <label htmlFor="group-message">Group message</label>
                <div className="direct-chat-composer-row">
                  <textarea
                    id="group-message"
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" && !event.shiftKey) {
                        event.preventDefault();
                        handleSend(event);
                      }
                    }}
                    maxLength={4000}
                    rows={2}
                    placeholder="Type a group message..."
                    disabled={busy}
                  />
                  <button
                    type="submit"
                    disabled={busy || !draft.trim()}
                    aria-label="Send group message"
                  >
                    <Icon icon={Send} size={18} />
                    <span className="composer-button-label">Send</span>
                  </button>
                </div>
              </form>

              <div className="button-row">
                <button
                  type="button"
                  className={
                    activeGroup.role === "main_admin" && activeGroup.member_count <= 1
                      ? "secondary danger"
                      : "secondary"
                  }
                  onClick={handleLeave}
                  disabled={busy}
                >
                  <Icon icon={LogOut} size={15} />{" "}
                  {activeGroup.role === "main_admin" && activeGroup.member_count <= 1
                    ? "Leave and close group"
                    : "Leave group"}
                </button>
              </div>
            </>
          )}

          {chatError && (
            <p className="registration-notice" role="alert">
              {chatError}
            </p>
          )}
        </div>
      )}

      <ConfirmModal
        open={Boolean(leaveConfirmation)}
        title="Leave group"
        message={leaveConfirmation?.message || ""}
        confirmLabel="Leave group"
        danger
        busy={busy}
        onConfirm={confirmLeave}
        onCancel={() => !busy && setLeaveConfirmation(null)}
      />
    </section>
  );
}
