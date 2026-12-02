import base64
import re

import pymysql
from fastapi import APIRouter, Header, HTTPException
from pydantic import BaseModel, ConfigDict, Field

from app.api.chat_keys import (
    PUBLIC_KEY_PATTERN,
    USER_ID_PATTERN,
    find_account_by_key,
    get_public_key,
)
from app.api.sessions import get_session
from app.db.connection import get_connection

router = APIRouter(prefix="/users", tags=["users"])


class FindUserRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    key: str = Field(min_length=64, max_length=64)


def _format_fingerprint(public_key: str) -> str:
    short = public_key[:16].upper()
    return " ".join(short[i : i + 4] for i in range(0, len(short), 4))


def _relationship_status(cursor, user_id: str, target_user_id: str) -> str:
    cursor.execute(
        """
        SELECT 1 FROM user_blocks
        WHERE (blocker_user_id = %s AND blocked_user_id = %s)
           OR (blocker_user_id = %s AND blocked_user_id = %s)
        LIMIT 1
        """,
        (user_id, target_user_id, target_user_id, user_id),
    )
    if cursor.fetchone():
        return "blocked"

    low, high = sorted((user_id, target_user_id))
    cursor.execute(
        """
        SELECT sender_user_id, status
        FROM message_requests
        WHERE pair_low_id = %s AND pair_high_id = %s
        """,
        (low, high),
    )
    row = cursor.fetchone()
    if row is None:
        return "none"
    if row[1] == "accepted":
        return "accepted"
    if row[1] == "pending":
        return "pending_outgoing" if row[0] == user_id else "pending_incoming"
    return "none"


@router.post("/find")
def find_user(
    request: FindUserRequest,
    authorization: str | None = Header(default=None),
):
    session = get_session(authorization)
    viewer_id = session["user_id"]
    key = request.key.strip().lower()

    if not PUBLIC_KEY_PATTERN.fullmatch(key):
        raise HTTPException(status_code=400, detail="Invalid public key format.")

    try:
        connection = get_connection()
        try:
            with connection.cursor() as cursor:
                match = find_account_by_key(
                    cursor,
                    key,
                    exclude_user_id=viewer_id,
                )
                if match is not None:
                    target_id, display_name, key_type = match
                    public_key = get_public_key(cursor, target_id)
                    status = _relationship_status(cursor, viewer_id, target_id)
                else:
                    target_id = display_name = key_type = public_key = status = None
        finally:
            connection.close()
    except HTTPException:
        raise
    except (pymysql.MySQLError, OSError, KeyError, ValueError):
        raise HTTPException(
            status_code=503,
            detail="Could not search users.",
        ) from None

    if match is None:
        return {"users": []}

    return {
        "users": [
            {
                "user_id": target_id,
                "display_name": display_name,
                "key_type": key_type,
                "public_key": public_key,
                "fingerprint": _format_fingerprint(public_key),
                "relationship_status": status,
            },
        ]
    }


@router.get("/{target_user_id}/public-key")
def read_user_public_key(
    target_user_id: str,
    authorization: str | None = Header(default=None),
):
    session = get_session(authorization)
    target_user_id = (target_user_id or "").strip().lower()

    if not USER_ID_PATTERN.fullmatch(target_user_id):
        raise HTTPException(status_code=400, detail="Invalid user ID.")

    try:
        connection = get_connection()
        try:
            with connection.cursor() as cursor:
                cursor.execute(
                    "SELECT display_name FROM accounts WHERE user_id = %s",
                    (target_user_id,),
                )
                row = cursor.fetchone()
                if row is None:
                    raise HTTPException(status_code=404, detail="User not found.")

                public_key = get_public_key(cursor, target_user_id)
                status = (
                    "self"
                    if target_user_id == session["user_id"]
                    else _relationship_status(cursor, session["user_id"], target_user_id)
                )
        finally:
            connection.close()
    except HTTPException:
        raise
    except (pymysql.MySQLError, OSError, KeyError, ValueError):
        raise HTTPException(
            status_code=503,
            detail="Could not load user profile.",
        ) from None

    return {
        "user_id": target_user_id,
        "display_name": row[0],
        "public_key": public_key,
        "fingerprint": _format_fingerprint(public_key),
        "relationship_status": status,
    }


@router.get("/{user_id}/encryption-keys")
def get_user_encryption_keys(
    user_id: str,
    authorization: str | None = Header(default=None),
):
    get_session(authorization)

    if not USER_ID_PATTERN.fullmatch(user_id):
        raise HTTPException(status_code=400, detail="Invalid user ID.")

    try:
        connection = get_connection()
        try:
            with connection.cursor() as cursor:
                cursor.execute(
                    """
                    SELECT device_id, encryption_public_key_spki
                    FROM devices
                    WHERE user_id = %s AND revoked_at IS NULL AND encryption_public_key_spki IS NOT NULL
                    """,
                    (user_id,),
                )
                rows = cursor.fetchall()
        finally:
            connection.close()
    except (pymysql.MySQLError, OSError):
        raise HTTPException(status_code=503, detail="Database unavailable.")

    return {
        "devices": [
            {"device_id": row[0], "encryption_public_key_spki": base64.b64encode(row[1]).decode("ascii")}
            for row in rows
        ]
    }
