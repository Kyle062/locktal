"""Account key pairs.

Each account gets two derived keys that never expose the login secret:

* the private key is shared only with people you trust. It finds your account
  and opens a direct chat.
* the public key can be shown or posted anywhere. It lets people look up your
  profile and send a message request.

Both keys are derived from the stored account key hash, so they stay stable
across restarts without extra columns.
"""

import hashlib
import re
import secrets

from fastapi import HTTPException

from app.security.account_key_crypto import (
    AccountKeyCryptoError,
    decrypt_account_key_hash,
)

PRIVATE_KEY_PATTERN = re.compile(r"^[0-9a-f]{64}$")
PUBLIC_KEY_PATTERN = re.compile(r"^[0-9a-f]{64}$")
USER_ID_PATTERN = re.compile(r"^[0-9a-f]{32}$")

_PRIVATE_KEY_PREFIX = b"locktalk-chat-key-v1:"
_PUBLIC_KEY_PREFIX = b"locktalk-public-key-v1:"


def _require_hash(key_hash: bytes) -> None:
    if len(key_hash) != 32:
        raise AccountKeyCryptoError("Account key hash must be 32 bytes.")


def derive_private_key(key_hash: bytes) -> str:
    _require_hash(key_hash)
    return hashlib.sha256(_PRIVATE_KEY_PREFIX + key_hash).hexdigest()


def derive_public_key(key_hash: bytes) -> str:
    _require_hash(key_hash)
    return hashlib.sha256(_PUBLIC_KEY_PREFIX + key_hash).hexdigest()


def _hash_column(cursor) -> tuple[str, bool]:
    cursor.execute("SHOW COLUMNS FROM accounts")
    columns = {row[0] for row in cursor.fetchall()}

    if "encrypted_account_key_hash" in columns:
        return "encrypted_account_key_hash", True
    if "account_key_hash" in columns:
        return "account_key_hash", False

    raise HTTPException(
        status_code=503,
        detail="Database schema is not compatible. Please update the accounts table.",
    )


def _read_key_hash(stored, encrypted: bool) -> bytes:
    if encrypted:
        return decrypt_account_key_hash(stored)

    key_hash = bytes(stored)
    return key_hash[:32] if len(key_hash) == 64 else key_hash


def _resolve_raw_hash(cursor, user_id: str) -> bytes:
    column, encrypted = _hash_column(cursor)
    cursor.execute(
        f"SELECT {column} FROM accounts WHERE user_id = %s",
        (user_id,),
    )
    row = cursor.fetchone()

    if row is None:
        raise HTTPException(status_code=404, detail="Account not found.")

    try:
        return _read_key_hash(row[0], encrypted)
    except AccountKeyCryptoError:
        raise HTTPException(
            status_code=503,
            detail="Account key storage is not configured.",
        ) from None


def get_public_key(cursor, user_id: str) -> str:
    return derive_public_key(_resolve_raw_hash(cursor, user_id))


def get_private_key(cursor, user_id: str) -> str:
    return derive_private_key(_resolve_raw_hash(cursor, user_id))


def get_account_keys(cursor, user_id: str) -> dict:
    key_hash = _resolve_raw_hash(cursor, user_id)
    return {
        "public_key": derive_public_key(key_hash),
        "private_key": derive_private_key(key_hash),
    }


def find_account_by_key(
    cursor,
    key: str,
    exclude_user_id: str | None = None,
):
    """Return (user_id, display_name, key_type) for a key, or None."""
    if not PRIVATE_KEY_PATTERN.fullmatch(key):
        return None

    column, encrypted = _hash_column(cursor)
    query = f"SELECT user_id, display_name, {column} FROM accounts"
    params: tuple = ()

    if exclude_user_id:
        query += " WHERE user_id <> %s"
        params = (exclude_user_id,)

    cursor.execute(query, params)
    rows = cursor.fetchall()

    for user_id, display_name, stored in rows:
        try:
            stored_hash = _read_key_hash(stored, encrypted)
        except AccountKeyCryptoError:
            raise HTTPException(
                status_code=503,
                detail="Account key storage is not configured.",
            ) from None

        if len(stored_hash) != 32:
            continue

        key_type = None

        if secrets.compare_digest(derive_private_key(stored_hash), key):
            key_type = "private"
        elif secrets.compare_digest(derive_public_key(stored_hash), key):
            key_type = "public"

        if key_type:
            return user_id, display_name, key_type

    return None


def resolve_contact_identifier(cursor, identifier: str, exclude_user_id: str):
    """Resolve a public user ID or private key to a user ID.

    Public keys are intentionally not accepted here: group membership and
    direct chats need the private key that the owner shared with you.
    """
    value = (identifier or "").strip().lower()

    if USER_ID_PATTERN.fullmatch(value):
        cursor.execute("SELECT user_id FROM accounts WHERE user_id = %s", (value,))
        row = cursor.fetchone()
        return row[0] if row else None

    if PRIVATE_KEY_PATTERN.fullmatch(value):
        match = find_account_by_key(cursor, value, exclude_user_id)
        if match and match[2] == "private":
            return match[0]

    return None


__all__ = [
    "PRIVATE_KEY_PATTERN",
    "PUBLIC_KEY_PATTERN",
    "USER_ID_PATTERN",
    "derive_private_key",
    "derive_public_key",
    "find_account_by_key",
    "get_account_keys",
    "get_private_key",
    "get_public_key",
    "resolve_contact_identifier",
]
