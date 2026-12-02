import base64
from fractions import Fraction
import re
import threading

import pymysql
from fastapi import APIRouter, Header, HTTPException
from pydantic import BaseModel, ConfigDict, Field

from app.api.chat_keys import resolve_contact_identifier
from app.api.realtime import hub
from app.api.sessions import get_session
from app.db.connection import get_connection

router = APIRouter(prefix="/groups", tags=["groups"])

MAX_GROUP_MEMBERS = 60
USER_ID_PATTERN = re.compile(r"^[0-9a-f]{32}$")
NORMAL_VOTE_ACTIONS = ("add_member", "promote_admin", "demote_admin", "remove_member")

_schema_lock = threading.Lock()
_schema_ready = False


class CreateGroupRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=100)


class RenameGroupRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=100)


class ProposeVoteRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    action_type: str
    target_identifier: str = Field(min_length=32, max_length=64)


class CastVoteRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    decision: str | None = None
    share_history: bool = False
    candidate_user_id: str | None = None


class RespondInvitationRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    action: str


class SendGroupMessageRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    body: str = Field(min_length=1, max_length=500000)


def ensure_tables(connection) -> None:
    """Create and migrate group tables once per process outside app transactions."""
    global _schema_ready
    if _schema_ready:
        return

    with _schema_lock:
        if _schema_ready:
            return

        with connection.cursor() as cursor:
            cursor.execute(
                """
                CREATE TABLE IF NOT EXISTS chat_groups (
                    group_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
                    name VARCHAR(100) NOT NULL,
                    created_by VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
                    membership_paused TINYINT(1) NOT NULL DEFAULT 0,
                    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    PRIMARY KEY (group_id),
                    KEY chat_groups_created_by_index (created_by),
                    CONSTRAINT chat_groups_created_by_fk
                        FOREIGN KEY (created_by) REFERENCES accounts (user_id)
                        ON DELETE CASCADE
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
                """
            )
            cursor.execute("SHOW COLUMNS FROM chat_groups")
            group_cols = {row[0] for row in cursor.fetchall()}
            if "membership_paused" not in group_cols:
                cursor.execute(
                    "ALTER TABLE chat_groups ADD COLUMN membership_paused TINYINT(1) NOT NULL DEFAULT 0 AFTER created_by"
                )

            cursor.execute(
                """
                CREATE TABLE IF NOT EXISTS group_members (
                    group_id BIGINT UNSIGNED NOT NULL,
                    user_id VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
                    role ENUM('main_admin', 'admin', 'member') NOT NULL DEFAULT 'member',
                    min_visible_message_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
                    joined_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    PRIMARY KEY (group_id, user_id),
                    KEY group_members_user_index (user_id),
                    CONSTRAINT group_members_group_fk
                        FOREIGN KEY (group_id) REFERENCES chat_groups (group_id)
                        ON DELETE CASCADE,
                    CONSTRAINT group_members_user_fk
                        FOREIGN KEY (user_id) REFERENCES accounts (user_id)
                        ON DELETE CASCADE
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
                """
            )
            cursor.execute("SHOW COLUMNS FROM group_members")
            member_cols = {row[0]: row[1] for row in cursor.fetchall()}
            if "owner" in member_cols.get("role", ""):
                cursor.execute(
                    "ALTER TABLE group_members MODIFY COLUMN role ENUM('main_admin', 'admin', 'member', 'owner') NOT NULL DEFAULT 'member'"
                )
                cursor.execute(
                    "UPDATE group_members SET role = 'main_admin' WHERE role = 'owner'"
                )
                cursor.execute(
                    "ALTER TABLE group_members MODIFY COLUMN role ENUM('main_admin', 'admin', 'member') NOT NULL DEFAULT 'member'"
                )
            cursor.execute(
                "UPDATE group_members SET role = 'main_admin' WHERE role = ''"
            )
            if "min_visible_message_id" not in member_cols:
                cursor.execute(
                    "ALTER TABLE group_members ADD COLUMN min_visible_message_id BIGINT UNSIGNED NOT NULL DEFAULT 0 AFTER role"
                )

            cursor.execute(
                """
                CREATE TABLE IF NOT EXISTS group_messages (
                    message_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
                    group_id BIGINT UNSIGNED NOT NULL,
                    sender_user_id VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
                    body TEXT NOT NULL,
                    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    PRIMARY KEY (message_id),
                    KEY group_messages_group_index (group_id, message_id),
                    CONSTRAINT group_messages_group_fk
                        FOREIGN KEY (group_id) REFERENCES chat_groups (group_id)
                        ON DELETE CASCADE,
                    CONSTRAINT group_messages_sender_fk
                        FOREIGN KEY (sender_user_id) REFERENCES accounts (user_id)
                        ON DELETE CASCADE
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
                """
            )
            cursor.execute(
                """
                CREATE TABLE IF NOT EXISTS group_votes (
                    vote_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
                    group_id BIGINT UNSIGNED NOT NULL,
                    action_type ENUM(
                        'add_member',
                        'promote_admin',
                        'demote_admin',
                        'remove_member',
                        'elect_main_admin'
                    ) NOT NULL,
                    target_user_id VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NULL,
                    proposed_by VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
                    status ENUM('pending', 'approved', 'rejected', 'cancelled') NOT NULL DEFAULT 'pending',
                    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    resolved_at TIMESTAMP NULL DEFAULT NULL,
                    PRIMARY KEY (vote_id),
                    KEY group_votes_group_status_index (group_id, status),
                    CONSTRAINT group_votes_group_fk
                        FOREIGN KEY (group_id) REFERENCES chat_groups (group_id)
                        ON DELETE CASCADE,
                    CONSTRAINT group_votes_proposer_fk
                        FOREIGN KEY (proposed_by) REFERENCES accounts (user_id)
                        ON DELETE CASCADE
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
                """
            )
            cursor.execute(
                """
                CREATE TABLE IF NOT EXISTS group_vote_eligibility (
                    vote_id BIGINT UNSIGNED NOT NULL,
                    user_id VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
                    role_at_start ENUM('main_admin', 'admin', 'member') NOT NULL,
                    weight_num INT UNSIGNED NOT NULL,
                    weight_den INT UNSIGNED NOT NULL,
                    PRIMARY KEY (vote_id, user_id),
                    CONSTRAINT group_vote_eligibility_vote_fk
                        FOREIGN KEY (vote_id) REFERENCES group_votes (vote_id)
                        ON DELETE CASCADE,
                    CONSTRAINT group_vote_eligibility_user_fk
                        FOREIGN KEY (user_id) REFERENCES accounts (user_id)
                        ON DELETE CASCADE
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
                """
            )
            cursor.execute(
                """
                CREATE TABLE IF NOT EXISTS group_vote_ballots (
                    vote_id BIGINT UNSIGNED NOT NULL,
                    voter_user_id VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
                    decision ENUM('approve', 'reject', 'candidate') NOT NULL,
                    share_history TINYINT(1) NOT NULL DEFAULT 0,
                    candidate_user_id VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NULL,
                    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    PRIMARY KEY (vote_id, voter_user_id),
                    CONSTRAINT group_vote_ballots_vote_fk
                        FOREIGN KEY (vote_id) REFERENCES group_votes (vote_id)
                        ON DELETE CASCADE,
                    CONSTRAINT group_vote_ballots_voter_fk
                        FOREIGN KEY (voter_user_id) REFERENCES accounts (user_id)
                        ON DELETE CASCADE
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
                """
            )
            cursor.execute(
                """
                CREATE TABLE IF NOT EXISTS group_invitations (
                    invitation_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
                    group_id BIGINT UNSIGNED NOT NULL,
                    invited_user_id VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
                    invited_by VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
                    vote_id BIGINT UNSIGNED NULL,
                    share_history TINYINT(1) NOT NULL DEFAULT 0,
                    status ENUM('pending', 'accepted', 'declined', 'cancelled') NOT NULL DEFAULT 'pending',
                    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    responded_at TIMESTAMP NULL DEFAULT NULL,
                    PRIMARY KEY (invitation_id),
                    KEY group_invitations_user_index (invited_user_id, status),
                    KEY group_invitations_group_index (group_id, status),
                    CONSTRAINT group_invitations_group_fk
                        FOREIGN KEY (group_id) REFERENCES chat_groups (group_id)
                        ON DELETE CASCADE,
                    CONSTRAINT group_invitations_user_fk
                        FOREIGN KEY (invited_user_id) REFERENCES accounts (user_id)
                        ON DELETE CASCADE,
                    CONSTRAINT group_invitations_inviter_fk
                        FOREIGN KEY (invited_by) REFERENCES accounts (user_id)
                        ON DELETE CASCADE
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
                """
            )
        connection.commit()
        _schema_ready = True


def _require_membership(cursor, group_id: int, user_id: str, for_update: bool = False) -> dict:
    lock = " FOR UPDATE" if for_update else ""
    cursor.execute(
        f"""
        SELECT gm.role, gm.min_visible_message_id, g.name, g.created_by, g.membership_paused
        FROM group_members gm
        JOIN chat_groups g ON g.group_id = gm.group_id
        WHERE gm.group_id = %s AND gm.user_id = %s{lock}
        """,
        (group_id, user_id),
    )
    row = cursor.fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="Group not found.")
    return {
        "role": row[0],
        "min_visible_message_id": int(row[1] or 0),
        "name": row[2],
        "created_by": row[3],
        "membership_paused": bool(row[4]),
    }


def _member_ids(cursor, group_id: int) -> list[str]:
    cursor.execute(
        "SELECT user_id FROM group_members WHERE group_id = %s",
        (group_id,),
    )
    return [row[0] for row in cursor.fetchall()]


def _has_block_between(cursor, user_a: str, user_b: str) -> bool:
    if not user_a or not user_b or user_a == user_b:
        return False
    cursor.execute(
        """
        SELECT 1 FROM user_blocks
        WHERE (blocker_user_id = %s AND blocked_user_id = %s)
           OR (blocker_user_id = %s AND blocked_user_id = %s)
        LIMIT 1
        """,
        (user_a, user_b, user_b, user_a),
    )
    return cursor.fetchone() is not None


def _compute_normal_weights(
    action_type: str,
    main_admin_id: str,
    other_eligible_admins: list[str],
) -> list[tuple[str, str, Fraction]]:
    """Return [(user_id, role_at_start, exact_fraction_weight)] per spec."""
    k = len(other_eligible_admins)
    if k == 0:
        return [(main_admin_id, "main_admin", Fraction(1, 1))]

    if action_type == "remove_member":
        main_w = Fraction(1, 2)
        other_w = Fraction(1, 2 * k)
    else:
        if k == 1:
            main_w = Fraction(1, 2)
            other_w = Fraction(1, 2)
        else:
            main_w = Fraction(3, 10)
            other_w = Fraction(7, 10 * k)

    entries = [(main_admin_id, "main_admin", main_w)]
    for uid in other_eligible_admins:
        entries.append((uid, "admin", other_w))
    return entries


def _cancel_pending_normal_votes(cursor, group_id: int, exclude_vote_id: int | None = None) -> None:
    if exclude_vote_id is not None:
        cursor.execute(
            """
            UPDATE group_votes
            SET status = 'cancelled', resolved_at = CURRENT_TIMESTAMP
            WHERE group_id = %s
              AND status = 'pending'
              AND action_type <> 'elect_main_admin'
              AND vote_id <> %s
            """,
            (group_id, exclude_vote_id),
        )
    else:
        cursor.execute(
            """
            UPDATE group_votes
            SET status = 'cancelled', resolved_at = CURRENT_TIMESTAMP
            WHERE group_id = %s
              AND status = 'pending'
              AND action_type <> 'elect_main_admin'
            """,
            (group_id,),
        )


def _start_main_admin_election(cursor, group_id: int, initiator_id: str) -> int:
    cursor.execute(
        """
        UPDATE group_votes
        SET status = 'cancelled', resolved_at = CURRENT_TIMESTAMP
        WHERE group_id = %s AND status = 'pending'
        """,
        (group_id,),
    )
    cursor.execute(
        "SELECT user_id, role FROM group_members WHERE group_id = %s ORDER BY user_id FOR UPDATE",
        (group_id,),
    )
    members = cursor.fetchall()
    admins = [uid for uid, role in members if role == "admin"]
    if admins:
        voters = [(uid, "admin") for uid in admins]
    else:
        voters = [(uid, "member") for uid, _ in members]

    cursor.execute(
        """
        INSERT INTO group_votes (group_id, action_type, target_user_id, proposed_by, status)
        VALUES (%s, 'elect_main_admin', NULL, %s, 'pending')
        """,
        (group_id, initiator_id),
    )
    vote_id = cursor.lastrowid
    den = len(voters)
    for uid, role in voters:
        cursor.execute(
            """
            INSERT INTO group_vote_eligibility (vote_id, user_id, role_at_start, weight_num, weight_den)
            VALUES (%s, %s, %s, 1, %s)
            """,
            (vote_id, uid, role, den),
        )
    return vote_id


def _load_votes(cursor, group_id: int, viewer_id: str) -> list[dict]:
    cursor.execute(
        """
        SELECT v.vote_id, v.action_type, v.target_user_id,
               ta.display_name, v.proposed_by, pa.display_name,
               v.status, v.created_at, v.resolved_at
        FROM group_votes v
        LEFT JOIN accounts ta ON ta.user_id = v.target_user_id
        JOIN accounts pa ON pa.user_id = v.proposed_by
        WHERE v.group_id = %s
          AND (v.status = 'pending' OR v.resolved_at >= DATE_SUB(CURRENT_TIMESTAMP, INTERVAL 1 DAY))
        ORDER BY CASE WHEN v.status = 'pending' THEN 0 ELSE 1 END, v.vote_id DESC
        LIMIT 25
        """,
        (group_id,),
    )
    vote_rows = cursor.fetchall()
    if not vote_rows:
        return []

    vote_ids = [row[0] for row in vote_rows]
    placeholders = ", ".join(["%s"] * len(vote_ids))

    cursor.execute(
        f"""
        SELECT e.vote_id, e.user_id, a.display_name, e.role_at_start, e.weight_num, e.weight_den
        FROM group_vote_eligibility e
        JOIN accounts a ON a.user_id = e.user_id
        WHERE e.vote_id IN ({placeholders})
        ORDER BY CASE WHEN e.role_at_start = 'main_admin' THEN 0 WHEN e.role_at_start = 'admin' THEN 1 ELSE 2 END,
                 a.display_name
        """,
        vote_ids,
    )
    eligibility_by_vote: dict[int, list[dict]] = {}
    for vid, uid, dname, role_at_start, wnum, wden in cursor.fetchall():
        pct = round(100.0 * wnum / wden, 2)
        eligibility_by_vote.setdefault(vid, []).append(
            {
                "user_id": uid,
                "display_name": dname,
                "role_at_start": role_at_start,
                "weight_num": wnum,
                "weight_den": wden,
                "weight_percent": pct,
            }
        )

    cursor.execute(
        f"""
        SELECT b.vote_id, b.voter_user_id, a.display_name, b.decision,
               b.share_history, b.candidate_user_id, ca.display_name
        FROM group_vote_ballots b
        JOIN accounts a ON a.user_id = b.voter_user_id
        LEFT JOIN accounts ca ON ca.user_id = b.candidate_user_id
        WHERE b.vote_id IN ({placeholders})
        """,
        vote_ids,
    )
    ballots_by_vote: dict[int, list[dict]] = {}
    for vid, uid, dname, decision, share_hist, cand_id, cand_name in cursor.fetchall():
        ballots_by_vote.setdefault(vid, []).append(
            {
                "voter_user_id": uid,
                "voter_display_name": dname,
                "decision": decision,
                "share_history": bool(share_hist),
                "candidate_user_id": cand_id,
                "candidate_display_name": cand_name,
            }
        )

    result = []
    for row in vote_rows:
        vid = row[0]
        elig = eligibility_by_vote.get(vid, [])
        ballots = ballots_by_vote.get(vid, [])
        weight_map = {
            e["user_id"]: Fraction(e["weight_num"], e["weight_den"])
            for e in elig
        }
        approve_w = sum(
            (weight_map.get(b["voter_user_id"], Fraction(0)) for b in ballots if b["decision"] == "approve"),
            Fraction(0),
        )
        reject_w = sum(
            (weight_map.get(b["voter_user_id"], Fraction(0)) for b in ballots if b["decision"] == "reject"),
            Fraction(0),
        )
        history_w = sum(
            (
                weight_map.get(b["voter_user_id"], Fraction(0))
                for b in ballots
                if b["decision"] == "approve" and b["share_history"]
            ),
            Fraction(0),
        )
        my_ballot = next((b for b in ballots if b["voter_user_id"] == viewer_id), None)
        result.append(
            {
                "vote_id": vid,
                "action_type": row[1],
                "target_user_id": row[2],
                "target_display_name": row[3],
                "proposed_by": row[4],
                "proposed_by_name": row[5],
                "status": row[6],
                "created_at": row[7].isoformat() if row[7] else None,
                "resolved_at": row[8].isoformat() if row[8] else None,
                "is_eligible": viewer_id in weight_map,
                "approve_percent": round(float(approve_w) * 100, 2),
                "reject_percent": round(float(reject_w) * 100, 2),
                "share_history_percent": round(float(history_w) * 100, 2),
                "my_ballot": my_ballot,
                "eligible_voters": elig,
                "ballots": ballots,
            }
        )
    return result


@router.post("")
def create_group(
    request: CreateGroupRequest,
    authorization: str | None = Header(default=None),
):
    session = get_session(authorization)
    user_id = session["user_id"]
    name = request.name.strip()
    if not name:
        raise HTTPException(status_code=400, detail="Group name cannot be empty.")

    connection = None
    committed = False
    try:
        connection = get_connection()
        ensure_tables(connection)
        connection.begin()
        with connection.cursor() as cursor:
            cursor.execute(
                "INSERT INTO chat_groups (name, created_by) VALUES (%s, %s)",
                (name, user_id),
            )
            group_id = cursor.lastrowid
            cursor.execute(
                """
                INSERT INTO group_members (group_id, user_id, role, min_visible_message_id)
                VALUES (%s, %s, 'main_admin', 0)
                """,
                (group_id, user_id),
            )
        connection.commit()
        committed = True
    except HTTPException:
        raise
    except (pymysql.MySQLError, OSError, KeyError, ValueError):
        raise HTTPException(status_code=503, detail="Could not create group.") from None
    finally:
        if connection is not None:
            if not committed:
                connection.rollback()
            connection.close()

    hub.publish([user_id], {"type": "group_update", "group_id": group_id})

    return {
        "group": {
            "group_id": group_id,
            "name": name,
            "role": "main_admin",
            "member_count": 1,
            "max_members": MAX_GROUP_MEMBERS,
            "membership_paused": False,
        }
    }


@router.get("")
def list_groups(authorization: str | None = Header(default=None)):
    session = get_session(authorization)
    user_id = session["user_id"]
    try:
        connection = get_connection()
        try:
            ensure_tables(connection)
            with connection.cursor() as cursor:
                cursor.execute(
                    """
                    SELECT g.group_id, g.name, gm.role, g.membership_paused,
                           (SELECT COUNT(*) FROM group_members m WHERE m.group_id = g.group_id) AS member_count
                    FROM group_members gm
                    JOIN chat_groups g ON g.group_id = gm.group_id
                    WHERE gm.user_id = %s
                    ORDER BY g.created_at DESC, g.group_id DESC
                    """,
                    (user_id,),
                )
                rows = cursor.fetchall()
        finally:
            connection.close()
    except (pymysql.MySQLError, OSError, KeyError, ValueError):
        raise HTTPException(status_code=503, detail="Could not load groups.") from None

    return {
        "groups": [
            {
                "group_id": row[0],
                "name": row[1],
                "role": row[2],
                "membership_paused": bool(row[3]),
                "member_count": row[4],
                "max_members": MAX_GROUP_MEMBERS,
            }
            for row in rows
        ]
    }


@router.get("/invitations")
def list_group_invitations(authorization: str | None = Header(default=None)):
    session = get_session(authorization)
    user_id = session["user_id"]
    try:
        connection = get_connection()
        try:
            ensure_tables(connection)
            with connection.cursor() as cursor:
                cursor.execute(
                    """
                    SELECT i.invitation_id, i.group_id, g.name, a.display_name,
                           i.share_history, g.membership_paused, i.created_at,
                           (SELECT COUNT(*) FROM group_members m WHERE m.group_id = g.group_id) AS member_count
                    FROM group_invitations i
                    JOIN chat_groups g ON g.group_id = i.group_id
                    JOIN accounts a ON a.user_id = i.invited_by
                    WHERE i.invited_user_id = %s AND i.status = 'pending'
                    ORDER BY i.invitation_id DESC
                    """,
                    (user_id,),
                )
                rows = cursor.fetchall()
        finally:
            connection.close()
    except (pymysql.MySQLError, OSError, KeyError, ValueError):
        raise HTTPException(status_code=503, detail="Could not load group invitations.") from None

    return {
        "invitations": [
            {
                "invitation_id": row[0],
                "group_id": row[1],
                "group_name": row[2],
                "invited_by_name": row[3],
                "share_history": bool(row[4]),
                "membership_paused": bool(row[5]),
                "created_at": row[6].isoformat() if row[6] else None,
                "member_count": row[7],
                "max_members": MAX_GROUP_MEMBERS,
            }
            for row in rows
        ]
    }


@router.post("/invitations/{invitation_id}/respond")
def respond_to_invitation(
    invitation_id: int,
    request: RespondInvitationRequest,
    authorization: str | None = Header(default=None),
):
    session = get_session(authorization)
    user_id = session["user_id"]
    if invitation_id <= 0 or request.action not in ("accept", "decline"):
        raise HTTPException(status_code=400, detail="Invalid response.")

    connection = None
    committed = False
    member_ids: list[str] = []
    group_id = 0
    try:
        connection = get_connection()
        ensure_tables(connection)
        connection.begin()
        with connection.cursor() as cursor:
            cursor.execute(
                """
                SELECT group_id, invited_user_id, invited_by, share_history, status
                FROM group_invitations
                WHERE invitation_id = %s
                FOR UPDATE
                """,
                (invitation_id,),
            )
            inv = cursor.fetchone()
            if inv is None or inv[1] != user_id or inv[4] != "pending":
                raise HTTPException(status_code=404, detail="Invitation not found.")

            group_id, _, invited_by, share_history, _ = inv

            cursor.execute(
                "SELECT membership_paused FROM chat_groups WHERE group_id = %s FOR UPDATE",
                (group_id,),
            )
            group_row = cursor.fetchone()
            if group_row is None:
                raise HTTPException(status_code=404, detail="Group no longer exists.")

            if request.action == "decline":
                cursor.execute(
                    """
                    UPDATE group_invitations
                    SET status = 'declined', responded_at = CURRENT_TIMESTAMP
                    WHERE invitation_id = %s
                    """,
                    (invitation_id,),
                )
                member_ids = _member_ids(cursor, group_id)
                result = "declined"
            else:
                if bool(group_row[0]):
                    raise HTTPException(
                        status_code=409,
                        detail="Membership changes are paused while a new main admin is being elected.",
                    )

                cursor.execute(
                    "SELECT user_id FROM group_members WHERE group_id = %s AND role = 'main_admin'",
                    (group_id,),
                )
                main_row = cursor.fetchone()
                main_admin_id = main_row[0] if main_row else None

                if _has_block_between(cursor, user_id, invited_by) or (
                    main_admin_id and _has_block_between(cursor, user_id, main_admin_id)
                ):
                    raise HTTPException(
                        status_code=403,
                        detail="This invitation cannot be accepted due to a user block.",
                    )

                cursor.execute(
                    "SELECT user_id FROM group_members WHERE group_id = %s FOR UPDATE",
                    (group_id,),
                )
                existing_members = [row[0] for row in cursor.fetchall()]
                if user_id in existing_members:
                    cursor.execute(
                        """
                        UPDATE group_invitations
                        SET status = 'accepted', responded_at = CURRENT_TIMESTAMP
                        WHERE invitation_id = %s
                        """,
                        (invitation_id,),
                    )
                    member_ids = existing_members
                    result = "already_member"
                else:
                    if len(existing_members) >= MAX_GROUP_MEMBERS:
                        raise HTTPException(
                            status_code=409,
                            detail=f"This group is full ({MAX_GROUP_MEMBERS} active members maximum).",
                        )

                    if share_history:
                        min_visible_message_id = 0
                    else:
                        cursor.execute(
                            "SELECT COALESCE(MAX(message_id), 0) FROM group_messages WHERE group_id = %s",
                            (group_id,),
                        )
                        min_visible_message_id = int(cursor.fetchone()[0] or 0)

                    cursor.execute(
                        """
                        INSERT INTO group_members (group_id, user_id, role, min_visible_message_id)
                        VALUES (%s, %s, 'member', %s)
                        """,
                        (group_id, user_id, min_visible_message_id),
                    )
                    cursor.execute(
                        """
                        UPDATE group_invitations
                        SET status = 'accepted', responded_at = CURRENT_TIMESTAMP
                        WHERE invitation_id = %s
                        """,
                        (invitation_id,),
                    )
                    member_ids = existing_members + [user_id]
                    result = "accepted"

            notification_type = (
                "group_invitation_accepted"
                if result in ("accepted", "already_member")
                else "group_invitation_declined"
            )
            notification_message = (
                "Your group invitation was accepted."
                if result in ("accepted", "already_member")
                else "Your group invitation was declined."
            )
            cursor.execute(
                """
                INSERT INTO notifications (user_id, notification_type, message)
                VALUES (%s, %s, %s)
                """,
                (invited_by, notification_type, notification_message),
            )

        connection.commit()
        committed = True
    except HTTPException:
        raise
    except (pymysql.MySQLError, OSError, KeyError, ValueError):
        raise HTTPException(status_code=503, detail="Could not respond to invitation.") from None
    finally:
        if connection is not None:
            if not committed:
                connection.rollback()
            connection.close()

    hub.publish(
        list(set(member_ids) | {user_id}),
        {"type": "group_update", "group_id": group_id},
    )
    hub.publish([invited_by], {"type": "notification"})

    return {"result": result, "group_id": group_id}


@router.patch("/{group_id}/name")
def rename_group(
    group_id: int,
    request: RenameGroupRequest,
    authorization: str | None = Header(default=None),
):
    session = get_session(authorization)
    user_id = session["user_id"]
    name = request.name.strip()
    if group_id <= 0 or not name:
        raise HTTPException(status_code=400, detail="Valid group ID and name are required.")

    connection = None
    committed = False
    member_ids: list[str] = []
    try:
        connection = get_connection()
        ensure_tables(connection)
        connection.begin()
        with connection.cursor() as cursor:
            membership = _require_membership(cursor, group_id, user_id, for_update=True)
            if membership["role"] != "main_admin":
                raise HTTPException(
                    status_code=403,
                    detail="Only the main admin can change the group name.",
                )
            cursor.execute(
                "UPDATE chat_groups SET name = %s WHERE group_id = %s",
                (name, group_id),
            )
            member_ids = _member_ids(cursor, group_id)
        connection.commit()
        committed = True
    except HTTPException:
        raise
    except (pymysql.MySQLError, OSError, KeyError, ValueError):
        raise HTTPException(status_code=503, detail="Could not rename group.") from None
    finally:
        if connection is not None:
            if not committed:
                connection.rollback()
            connection.close()

    hub.publish(member_ids, {"type": "group_update", "group_id": group_id})
    return {"group_id": group_id, "name": name}


@router.get("/{group_id}/members")
def list_group_members(group_id: int, authorization: str | None = Header(default=None)):
    session = get_session(authorization)
    user_id = session["user_id"]
    if group_id <= 0:
        raise HTTPException(status_code=400, detail="Invalid group.")
    try:
        connection = get_connection()
        try:
            ensure_tables(connection)
            with connection.cursor() as cursor:
                membership = _require_membership(cursor, group_id, user_id)
                cursor.execute(
                    """
                    SELECT a.user_id, a.display_name, gm.role
                    FROM group_members gm
                    JOIN accounts a ON a.user_id = gm.user_id
                    WHERE gm.group_id = %s
                    ORDER BY CASE
                        WHEN gm.role = 'main_admin' THEN 0
                        WHEN gm.role = 'admin' THEN 1
                        ELSE 2
                    END, a.display_name, a.user_id
                    """,
                    (group_id,),
                )
                rows = cursor.fetchall()
                votes = _load_votes(cursor, group_id, user_id)
        finally:
            connection.close()
    except HTTPException:
        raise
    except (pymysql.MySQLError, OSError, KeyError, ValueError):
        raise HTTPException(status_code=503, detail="Could not load group details.") from None

    return {
        "group": {
            "group_id": group_id,
            "name": membership["name"],
            "role": membership["role"],
            "membership_paused": membership["membership_paused"],
            "member_count": len(rows),
            "max_members": MAX_GROUP_MEMBERS,
        },
        "members": [
            {
                "user_id": row[0],
                "display_name": row[1],
                "role": row[2],
                "is_online": hub.is_user_online(row[0]),
            }
            for row in rows
        ],
        "votes": votes,
    }


@router.post("/{group_id}/votes")
def propose_group_vote(
    group_id: int,
    request: ProposeVoteRequest,
    authorization: str | None = Header(default=None),
):
    session = get_session(authorization)
    user_id = session["user_id"]
    action_type = request.action_type
    identifier = request.target_identifier.strip().lower()

    if group_id <= 0 or action_type not in NORMAL_VOTE_ACTIONS:
        raise HTTPException(status_code=400, detail="Invalid vote action.")
    if not re.fullmatch(r"[0-9a-f]{32}|[0-9a-f]{64}", identifier):
        raise HTTPException(status_code=400, detail="Invalid target identifier.")

    connection = None
    committed = False
    member_ids: list[str] = []
    vote_id = 0
    try:
        connection = get_connection()
        ensure_tables(connection)
        connection.begin()
        with connection.cursor() as cursor:
            membership = _require_membership(cursor, group_id, user_id, for_update=True)
            if membership["membership_paused"]:
                raise HTTPException(
                    status_code=409,
                    detail="Membership changes are paused until a new main admin is elected.",
                )

            if action_type != "add_member" and membership["role"] not in ("main_admin", "admin"):
                raise HTTPException(
                    status_code=403,
                    detail="Only admins can propose role or removal votes.",
                )

            target_id = resolve_contact_identifier(cursor, identifier, exclude_user_id=None)
            if target_id is None:
                raise HTTPException(status_code=404, detail="User not found.")

            cursor.execute(
                "SELECT user_id, role FROM group_members WHERE group_id = %s FOR UPDATE",
                (group_id,),
            )
            members_map = {row[0]: row[1] for row in cursor.fetchall()}
            member_ids = list(members_map.keys())
            main_admins = [uid for uid, role in members_map.items() if role == "main_admin"]
            if len(main_admins) != 1:
                raise HTTPException(
                    status_code=409,
                    detail="Group has no active main admin.",
                )
            main_admin_id = main_admins[0]

            target_role = members_map.get(target_id)
            if action_type == "add_member":
                if target_role is not None:
                    raise HTTPException(status_code=400, detail="User is already in this group.")
                if _has_block_between(cursor, user_id, target_id) or _has_block_between(
                    cursor, main_admin_id, target_id
                ):
                    raise HTTPException(status_code=403, detail="This user cannot be invited.")
                cursor.execute(
                    """
                    SELECT 1 FROM group_invitations
                    WHERE group_id = %s AND invited_user_id = %s AND status = 'pending'
                    LIMIT 1
                    """,
                    (group_id, target_id),
                )
                if cursor.fetchone():
                    raise HTTPException(
                        status_code=409,
                        detail="This user already has a pending invitation.",
                    )
            elif action_type == "promote_admin":
                if target_role is None:
                    raise HTTPException(status_code=404, detail="Member not found.")
                if target_role != "member":
                    raise HTTPException(status_code=400, detail="Only regular members can be promoted to admin.")
            elif action_type == "demote_admin":
                if target_role is None:
                    raise HTTPException(status_code=404, detail="Member not found.")
                if target_role == "main_admin":
                    raise HTTPException(status_code=403, detail="The main admin cannot be demoted.")
                if target_role != "admin":
                    raise HTTPException(status_code=400, detail="Only admins can be demoted.")
            elif action_type == "remove_member":
                if target_role is None:
                    raise HTTPException(status_code=404, detail="Member not found.")
                if target_role == "main_admin":
                    raise HTTPException(status_code=403, detail="The main admin cannot be removed.")

            cursor.execute(
                """
                SELECT 1 FROM group_votes
                WHERE group_id = %s AND action_type = %s AND target_user_id = %s AND status = 'pending'
                LIMIT 1
                """,
                (group_id, action_type, target_id),
            )
            if cursor.fetchone():
                raise HTTPException(
                    status_code=409,
                    detail="A pending vote for this action already exists.",
                )

            other_eligible = [
                uid
                for uid, role in sorted(members_map.items())
                if role == "admin" and hub.is_user_online(uid)
            ]
            weights = _compute_normal_weights(action_type, main_admin_id, other_eligible)

            cursor.execute(
                """
                INSERT INTO group_votes (group_id, action_type, target_user_id, proposed_by, status)
                VALUES (%s, %s, %s, %s, 'pending')
                """,
                (group_id, action_type, target_id, user_id),
            )
            vote_id = cursor.lastrowid
            for uid, role_at_start, weight in weights:
                cursor.execute(
                    """
                    INSERT INTO group_vote_eligibility
                        (vote_id, user_id, role_at_start, weight_num, weight_den)
                    VALUES (%s, %s, %s, %s, %s)
                    """,
                    (vote_id, uid, role_at_start, weight.numerator, weight.denominator),
                )

        connection.commit()
        committed = True
    except HTTPException:
        raise
    except (pymysql.MySQLError, OSError, KeyError, ValueError):
        raise HTTPException(status_code=503, detail="Could not start vote.") from None
    finally:
        if connection is not None:
            if not committed:
                connection.rollback()
            connection.close()

    hub.publish(member_ids, {"type": "group_update", "group_id": group_id})
    return {"vote_id": vote_id, "status": "pending"}


@router.post("/{group_id}/votes/{vote_id}/cast")
def cast_group_vote(
    group_id: int,
    vote_id: int,
    request: CastVoteRequest,
    authorization: str | None = Header(default=None),
):
    session = get_session(authorization)
    user_id = session["user_id"]
    if group_id <= 0 or vote_id <= 0:
        raise HTTPException(status_code=400, detail="Invalid vote.")

    connection = None
    committed = False
    notify_members: list[str] = []
    invitee_id: str | None = None
    new_status = "pending"

    try:
        connection = get_connection()
        ensure_tables(connection)
        connection.begin()
        with connection.cursor() as cursor:
            _require_membership(cursor, group_id, user_id, for_update=True)
            cursor.execute(
                """
                SELECT action_type, target_user_id, proposed_by, status
                FROM group_votes
                WHERE vote_id = %s AND group_id = %s
                FOR UPDATE
                """,
                (vote_id, group_id),
            )
            vote = cursor.fetchone()
            if vote is None:
                raise HTTPException(status_code=404, detail="Vote not found.")
            action_type, target_user_id, proposed_by, status = vote
            if status != "pending":
                raise HTTPException(status_code=409, detail="This vote has already resolved.")

            cursor.execute(
                """
                SELECT user_id, weight_num, weight_den
                FROM group_vote_eligibility
                WHERE vote_id = %s
                FOR UPDATE
                """,
                (vote_id,),
            )
            eligibility = {
                row[0]: Fraction(row[1], row[2]) for row in cursor.fetchall()
            }
            if user_id not in eligibility:
                raise HTTPException(
                    status_code=403,
                    detail="You are not an eligible voter for this vote.",
                )

            if action_type == "elect_main_admin":
                candidate_id = (request.candidate_user_id or "").strip().lower()
                if not USER_ID_PATTERN.fullmatch(candidate_id):
                    raise HTTPException(status_code=400, detail="Valid candidate is required.")
                cursor.execute(
                    "SELECT 1 FROM group_members WHERE group_id = %s AND user_id = %s FOR UPDATE",
                    (group_id, candidate_id),
                )
                if cursor.fetchone() is None:
                    raise HTTPException(status_code=404, detail="Candidate is not an active member.")

                cursor.execute(
                    """
                    INSERT INTO group_vote_ballots
                        (vote_id, voter_user_id, decision, share_history, candidate_user_id)
                    VALUES (%s, %s, 'candidate', 0, %s)
                    ON DUPLICATE KEY UPDATE
                        decision = 'candidate',
                        share_history = 0,
                        candidate_user_id = VALUES(candidate_user_id)
                    """,
                    (vote_id, user_id, candidate_id),
                )

                cursor.execute(
                    """
                    SELECT candidate_user_id, COUNT(*)
                    FROM group_vote_ballots
                    WHERE vote_id = %s AND decision = 'candidate'
                    GROUP BY candidate_user_id
                    """,
                    (vote_id,),
                )
                total_eligible = len(eligibility)
                winner = None
                for cand_id, count in cursor.fetchall():
                    if 2 * count > total_eligible:
                        winner = cand_id
                        break

                if winner is not None:
                    cursor.execute(
                        "UPDATE group_members SET role = 'main_admin' WHERE group_id = %s AND user_id = %s",
                        (group_id, winner),
                    )
                    cursor.execute(
                        "UPDATE chat_groups SET membership_paused = 0 WHERE group_id = %s",
                        (group_id,),
                    )
                    cursor.execute(
                        """
                        UPDATE group_votes
                        SET status = 'approved', target_user_id = %s, resolved_at = CURRENT_TIMESTAMP
                        WHERE vote_id = %s
                        """,
                        (winner, vote_id),
                    )
                    new_status = "approved"
            else:
                if request.decision not in ("approve", "reject"):
                    raise HTTPException(status_code=400, detail="Decision must be approve or reject.")
                share_history = 1 if (request.decision == "approve" and request.share_history) else 0

                cursor.execute(
                    """
                    INSERT INTO group_vote_ballots
                        (vote_id, voter_user_id, decision, share_history, candidate_user_id)
                    VALUES (%s, %s, %s, %s, NULL)
                    ON DUPLICATE KEY UPDATE
                        decision = VALUES(decision),
                        share_history = VALUES(share_history),
                        candidate_user_id = NULL
                    """,
                    (vote_id, user_id, request.decision, share_history),
                )

                cursor.execute(
                    """
                    SELECT voter_user_id, decision, share_history
                    FROM group_vote_ballots
                    WHERE vote_id = %s
                    """,
                    (vote_id,),
                )
                ballots = cursor.fetchall()
                approve_w = sum(
                    (eligibility.get(v, Fraction(0)) for v, d, _ in ballots if d == "approve"),
                    Fraction(0),
                )
                reject_w = sum(
                    (eligibility.get(v, Fraction(0)) for v, d, _ in ballots if d == "reject"),
                    Fraction(0),
                )
                history_w = sum(
                    (
                        eligibility.get(v, Fraction(0))
                        for v, d, sh in ballots
                        if d == "approve" and sh
                    ),
                    Fraction(0),
                )

                if approve_w > Fraction(1, 2):
                    cursor.execute(
                        """
                        UPDATE group_votes
                        SET status = 'approved', resolved_at = CURRENT_TIMESTAMP
                        WHERE vote_id = %s
                        """,
                        (vote_id,),
                    )
                    new_status = "approved"

                    if action_type == "add_member":
                        share_flag = 1 if history_w > Fraction(1, 2) else 0
                        cursor.execute("SELECT name FROM chat_groups WHERE group_id = %s", (group_id,))
                        group_name = cursor.fetchone()[0]
                        cursor.execute(
                            """
                            INSERT INTO group_invitations
                                (group_id, invited_user_id, invited_by, vote_id, share_history, status)
                            VALUES (%s, %s, %s, %s, %s, 'pending')
                            """,
                            (group_id, target_user_id, proposed_by, vote_id, share_flag),
                        )
                        cursor.execute(
                            """
                            INSERT INTO notifications (user_id, notification_type, message)
                            VALUES (%s, 'group_invitation', %s)
                            """,
                            (
                                target_user_id,
                                f"You have been invited to join \"{group_name}\".",
                            ),
                        )
                        invitee_id = target_user_id
                    elif action_type == "promote_admin":
                        cursor.execute(
                            "UPDATE group_members SET role = 'admin' WHERE group_id = %s AND user_id = %s",
                            (group_id, target_user_id),
                        )
                        cursor.execute(
                            """
                            INSERT INTO notifications (user_id, notification_type, message)
                            VALUES (%s, 'group_promoted', 'You were promoted to admin.')
                            """,
                            (target_user_id,),
                        )
                        _cancel_pending_normal_votes(cursor, group_id, exclude_vote_id=vote_id)
                    elif action_type == "demote_admin":
                        cursor.execute(
                            "UPDATE group_members SET role = 'member' WHERE group_id = %s AND user_id = %s",
                            (group_id, target_user_id),
                        )
                        cursor.execute(
                            """
                            INSERT INTO notifications (user_id, notification_type, message)
                            VALUES (%s, 'group_demoted', 'You were demoted to member.')
                            """,
                            (target_user_id,),
                        )
                        _cancel_pending_normal_votes(cursor, group_id, exclude_vote_id=vote_id)
                    elif action_type == "remove_member":
                        cursor.execute(
                            "SELECT role FROM group_members WHERE group_id = %s AND user_id = %s FOR UPDATE",
                            (group_id, target_user_id),
                        )
                        rem_row = cursor.fetchone()
                        cursor.execute(
                            "DELETE FROM group_members WHERE group_id = %s AND user_id = %s",
                            (group_id, target_user_id),
                        )
                        notify_members.append(target_user_id)
                        if rem_row and rem_row[0] == "admin":
                            _cancel_pending_normal_votes(cursor, group_id, exclude_vote_id=vote_id)
                        else:
                            cursor.execute(
                                """
                                UPDATE group_votes
                                SET status = 'cancelled', resolved_at = CURRENT_TIMESTAMP
                                WHERE group_id = %s
                                  AND status = 'pending'
                                  AND target_user_id = %s
                                  AND vote_id <> %s
                                """,
                                (group_id, target_user_id, vote_id),
                            )
                elif reject_w >= Fraction(1, 2):
                    cursor.execute(
                        """
                        UPDATE group_votes
                        SET status = 'rejected', resolved_at = CURRENT_TIMESTAMP
                        WHERE vote_id = %s
                        """,
                        (vote_id,),
                    )
                    new_status = "rejected"

            notify_members.extend(_member_ids(cursor, group_id))

        connection.commit()
        committed = True
    except HTTPException:
        raise
    except (pymysql.MySQLError, OSError, KeyError, ValueError):
        raise HTTPException(status_code=503, detail="Could not record vote.") from None
    finally:
        if connection is not None:
            if not committed:
                connection.rollback()
            connection.close()

    hub.publish(set(notify_members), {"type": "group_update", "group_id": group_id})
    if invitee_id:
        hub.publish([invitee_id], {"type": "group_invitation", "group_id": group_id})

    return {"vote_id": vote_id, "status": new_status}


@router.post("/{group_id}/leave")
def leave_group(group_id: int, authorization: str | None = Header(default=None)):
    session = get_session(authorization)
    user_id = session["user_id"]
    if group_id <= 0:
        raise HTTPException(status_code=400, detail="Invalid group.")

    connection = None
    committed = False
    member_ids: list[str] = []
    outcome = "left"
    try:
        connection = get_connection()
        ensure_tables(connection)
        connection.begin()
        with connection.cursor() as cursor:
            membership = _require_membership(cursor, group_id, user_id, for_update=True)
            member_ids = _member_ids(cursor, group_id)

            cursor.execute(
                "DELETE FROM group_members WHERE group_id = %s AND user_id = %s",
                (group_id, user_id),
            )
            cursor.execute(
                "SELECT user_id, role FROM group_members WHERE group_id = %s ORDER BY user_id FOR UPDATE",
                (group_id,),
            )
            remaining = cursor.fetchall()

            if not remaining:
                cursor.execute("DELETE FROM chat_groups WHERE group_id = %s", (group_id,))
                outcome = "closed"
            elif membership["role"] == "main_admin":
                _cancel_pending_normal_votes(cursor, group_id)
                if len(remaining) == 1:
                    sole_uid = remaining[0][0]
                    cursor.execute(
                        "UPDATE group_members SET role = 'main_admin' WHERE group_id = %s AND user_id = %s",
                        (group_id, sole_uid),
                    )
                    cursor.execute(
                        "UPDATE chat_groups SET membership_paused = 0 WHERE group_id = %s",
                        (group_id,),
                    )
                    outcome = "promoted_sole_member"
                else:
                    cursor.execute(
                        "UPDATE chat_groups SET membership_paused = 1 WHERE group_id = %s",
                        (group_id,),
                    )
                    _start_main_admin_election(cursor, group_id, remaining[0][0])
                    outcome = "election_started"
            else:
                if membership["membership_paused"]:
                    if len(remaining) == 1:
                        sole_uid = remaining[0][0]
                        cursor.execute(
                            "UPDATE group_members SET role = 'main_admin' WHERE group_id = %s AND user_id = %s",
                            (group_id, sole_uid),
                        )
                        cursor.execute(
                            "UPDATE chat_groups SET membership_paused = 0 WHERE group_id = %s",
                            (group_id,),
                        )
                        cursor.execute(
                            """
                            UPDATE group_votes
                            SET status = 'cancelled', resolved_at = CURRENT_TIMESTAMP
                            WHERE group_id = %s AND status = 'pending'
                            """,
                            (group_id,),
                        )
                        outcome = "promoted_sole_member"
                    else:
                        cursor.execute(
                            """
                            SELECT vote_id
                            FROM group_votes
                            WHERE group_id = %s AND action_type = 'elect_main_admin' AND status = 'pending'
                            FOR UPDATE
                            """,
                            (group_id,),
                        )
                        pending_election = cursor.fetchone()
                        if pending_election:
                            cursor.execute(
                                "SELECT user_id FROM group_vote_eligibility WHERE vote_id = %s",
                                (pending_election[0],),
                            )
                            old_elig = {r[0] for r in cursor.fetchall()}
                            admins_left = [u for u, r in remaining if r == "admin"]
                            new_elig = set(admins_left if admins_left else [u for u, _ in remaining])
                            if old_elig != new_elig:
                                _start_main_admin_election(cursor, group_id, remaining[0][0])
                            else:
                                cursor.execute(
                                    """
                                    DELETE FROM group_vote_ballots
                                    WHERE vote_id = %s AND candidate_user_id = %s
                                    """,
                                    (pending_election[0], user_id),
                                )
                else:
                    if membership["role"] == "admin":
                        _cancel_pending_normal_votes(cursor, group_id)
                    else:
                        cursor.execute(
                            """
                            UPDATE group_votes
                            SET status = 'cancelled', resolved_at = CURRENT_TIMESTAMP
                            WHERE group_id = %s AND status = 'pending' AND target_user_id = %s
                            """,
                            (group_id, user_id),
                        )

        connection.commit()
        committed = True
    except HTTPException:
        raise
    except (pymysql.MySQLError, OSError, KeyError, ValueError):
        raise HTTPException(status_code=503, detail="Could not leave group.") from None
    finally:
        if connection is not None:
            if not committed:
                connection.rollback()
            connection.close()

    hub.publish(member_ids, {"type": "group_update", "group_id": group_id})
    return {"result": outcome}


@router.get("/{group_id}/messages")
def list_group_messages(group_id: int, authorization: str | None = Header(default=None)):
    session = get_session(authorization)
    user_id = session["user_id"]
    if group_id <= 0:
        raise HTTPException(status_code=400, detail="Invalid group.")
    try:
        connection = get_connection()
        try:
            ensure_tables(connection)
            with connection.cursor() as cursor:
                membership = _require_membership(cursor, group_id, user_id)
                cursor.execute(
                    """
                    SELECT m.message_id, m.sender_user_id, a.display_name, m.body, m.created_at
                    FROM group_messages m
                    JOIN accounts a ON a.user_id = m.sender_user_id
                    WHERE m.group_id = %s AND m.message_id > %s
                    ORDER BY m.message_id DESC
                    LIMIT 100
                    """,
                    (group_id, membership["min_visible_message_id"]),
                )
                rows = cursor.fetchall()
        finally:
            connection.close()
    except HTTPException:
        raise
    except (pymysql.MySQLError, OSError, KeyError, ValueError):
        raise HTTPException(status_code=503, detail="Could not load group messages.") from None

    return {
        "messages": [
            {
                "message_id": row[0],
                "sender_user_id": row[1],
                "sender_display_name": row[2],
                "body": row[3],
                "created_at": row[4].isoformat() if row[4] else None,
            }
            for row in reversed(rows)
        ]
    }


@router.post("/{group_id}/messages")
def send_group_message(
    group_id: int,
    request: SendGroupMessageRequest,
    authorization: str | None = Header(default=None),
):
    session = get_session(authorization)
    user_id = session["user_id"]
    body = request.body.strip()
    if group_id <= 0:
        raise HTTPException(status_code=400, detail="Invalid group.")
    if not body:
        raise HTTPException(status_code=400, detail="Message cannot be empty.")

    connection = None
    committed = False
    try:
        connection = get_connection()
        ensure_tables(connection)
        connection.begin()
        with connection.cursor() as cursor:
            _require_membership(cursor, group_id, user_id, for_update=True)
            cursor.execute(
                """
                INSERT INTO group_messages (group_id, sender_user_id, body)
                VALUES (%s, %s, %s)
                """,
                (group_id, user_id, body),
            )
            message_id = cursor.lastrowid
            member_ids = _member_ids(cursor, group_id)
        connection.commit()
        committed = True
    except HTTPException:
        raise
    except (pymysql.MySQLError, OSError, KeyError, ValueError):
        raise HTTPException(status_code=503, detail="Could not send group message.") from None
    finally:
        if connection is not None:
            if not committed:
                connection.rollback()
            connection.close()

    hub.publish(
        member_ids,
        {
            "type": "group_message",
            "group_id": group_id,
            "message_id": message_id,
        },
    )

    return {"result": "sent"}


@router.get("/{group_id}/encryption-keys")
def get_group_encryption_keys(
    group_id: int,
    authorization: str | None = Header(default=None),
):
    session = get_session(authorization)
    user_id = session["user_id"]

    connection = None
    try:
        connection = get_connection()
        with connection.cursor() as cursor:
            _require_membership(cursor, group_id, user_id)
            cursor.execute(
                """
                SELECT gm.user_id, d.device_id, d.encryption_public_key_spki
                FROM group_members gm
                LEFT JOIN devices d ON d.user_id = gm.user_id AND d.revoked_at IS NULL AND d.encryption_public_key_spki IS NOT NULL
                WHERE gm.group_id = %s
                """,
                (group_id,),
            )
            rows = cursor.fetchall()
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(status_code=503, detail="Database unavailable.")
    finally:
        if connection:
            connection.close()

    # Structure as list of targets for encryption
    targets = []
    for row in rows:
        member_id, device_id, enc_key = row
        if device_id and enc_key:
            targets.append({
                "user_id": member_id,
                "device_id": device_id,
                "encryption_public_key_spki": base64.b64encode(enc_key).decode("ascii") if isinstance(enc_key, bytes) else enc_key
            })
        else:
            # ensure we at least return the member so the frontend knows if keys are missing
            if not any(t["user_id"] == member_id for t in targets):
                targets.append({
                    "user_id": member_id,
                    "device_id": None,
                    "encryption_public_key_spki": None
                })
    return {"targets": targets}
