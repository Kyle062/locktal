import hashlib
import secrets
from datetime import datetime, timedelta, timezone

import pymysql
from fastapi import APIRouter, Header, HTTPException

from app.db.connection import get_connection

router = APIRouter(prefix="/sessions", tags=["sessions"])

SESSION_LIFETIME_SECONDS = 12 * 60 * 60


def _utc_now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def _purge_expired(cursor) -> None:
    cursor.execute("DELETE FROM sessions WHERE expires_at <= %s", (_utc_now(),))


def create_session(user_id: str, display_name: str, device_id: str) -> str:
    """Create a persistent session linked to a device."""
    token = secrets.token_urlsafe(32)
    token_hash = hashlib.sha256(token.encode("ascii")).digest()
    expires_at = _utc_now() + timedelta(seconds=SESSION_LIFETIME_SECONDS)

    try:
        connection = get_connection()
        try:
            with connection.cursor() as cursor:
                _purge_expired(cursor)
                cursor.execute(
                    """
                    INSERT INTO sessions
                        (token_hash, user_id, display_name, device_id, expires_at)
                    VALUES (%s, %s, %s, %s, %s)
                    """,
                    (token_hash, user_id, display_name, device_id, expires_at),
                )
            connection.commit()
        finally:
            connection.close()
    except (pymysql.MySQLError, OSError, KeyError, ValueError):
        raise HTTPException(
            status_code=503,
            detail="Could not start a session. Please try again.",
        ) from None

    return token


def revoke_device_sessions(user_id: str, device_id: str) -> int:
    """Remove persisted sessions associated with a device."""
    try:
        connection = get_connection()
        try:
            with connection.cursor() as cursor:
                cursor.execute(
                    """
                    DELETE FROM sessions
                    WHERE user_id = %s AND device_id = %s
                    """,
                    (user_id, device_id),
                )
                removed = cursor.rowcount
            connection.commit()
        finally:
            connection.close()
    except (pymysql.MySQLError, OSError, KeyError, ValueError):
        return 0

    return removed


def get_token(authorization: str | None) -> str:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Not logged in.")

    token = authorization[7:]

    if not token or not token.isascii() or len(token) > 128:
        raise HTTPException(status_code=401, detail="Invalid session.")

    return token


def get_session(authorization: str | None) -> dict:
    """Check the session and confirm its device is still active."""
    token = get_token(authorization)
    token_hash = hashlib.sha256(token.encode("ascii")).digest()

    try:
        connection = get_connection()
        try:
            with connection.cursor() as cursor:
                cursor.execute(
                    """
                    SELECT user_id, display_name, device_id, expires_at
                    FROM sessions
                    WHERE token_hash = %s
                    """,
                    (token_hash,),
                )
                row = cursor.fetchone()
        finally:
            connection.close()
    except (pymysql.MySQLError, OSError, KeyError, ValueError):
        raise HTTPException(
            status_code=503,
            detail="Database unavailable. Please try again later.",
        ) from None

    if row is None:
        raise HTTPException(status_code=401, detail="Session expired.")

    session = {
        "user_id": row[0],
        "display_name": row[1],
        "device_id": row[2],
        "expires_at": row[3],
    }

    if session["expires_at"] <= _utc_now():
        _delete_session(token_hash)
        raise HTTPException(status_code=401, detail="Session expired.")

    try:
        connection = get_connection()
        try:
            with connection.cursor() as cursor:
                cursor.execute(
                    """
                    SELECT 1
                    FROM devices
                    WHERE user_id = %s
                      AND device_id = %s
                      AND revoked_at IS NULL
                    """,
                    (session["user_id"], session["device_id"]),
                )
                active_device = cursor.fetchone()
        finally:
            connection.close()
    except (pymysql.MySQLError, OSError, KeyError, ValueError):
        raise HTTPException(
            status_code=503,
            detail="Database unavailable. Please try again later.",
        ) from None

    if active_device is None:
        _delete_session(token_hash)
        raise HTTPException(status_code=401, detail="Device is no longer active.")

    from app.api.realtime import hub
    hub.touch_user(session["user_id"])

    return session


def _delete_session(token_hash: bytes) -> None:
    try:
        connection = get_connection()
        try:
            with connection.cursor() as cursor:
                cursor.execute(
                    "DELETE FROM sessions WHERE token_hash = %s",
                    (token_hash,),
                )
            connection.commit()
        finally:
            connection.close()
    except (pymysql.MySQLError, OSError, KeyError, ValueError):
        pass


@router.get("/current")
def current_session(authorization: str | None = Header(default=None)):
    session = get_session(authorization)

    return {
        "user_id": session["user_id"],
        "display_name": session["display_name"],
        "device_id": session["device_id"],
    }


@router.post("/logout")
def logout(authorization: str | None = Header(default=None)):
    token = get_token(authorization)
    token_hash = hashlib.sha256(token.encode("ascii")).digest()
    _delete_session(token_hash)
    from app.api.realtime import hub
    hub.disconnect_token(token_hash)

    return {"message": "Logged out."}
