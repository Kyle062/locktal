import asyncio
import hashlib
import threading
import time

from fastapi import APIRouter, HTTPException, Query, WebSocket, WebSocketDisconnect

from app.api.sessions import get_session

router = APIRouter(tags=["realtime"])

ONLINE_GRACE_SECONDS = 45.0


class RealtimeHub:
    """Keeps WebSocket connections per user and broadcasts events from sync routes."""

    def __init__(self):
        self._connections: dict[str, dict[WebSocket, tuple[str, bytes]]] = {}
        self._last_seen: dict[str, float] = {}
        self._loop: asyncio.AbstractEventLoop | None = None
        self._lock = threading.Lock()

    def bind_loop(self, loop: asyncio.AbstractEventLoop):
        self._loop = loop

    def touch_user(self, user_id: str) -> None:
        with self._lock:
            self._last_seen[user_id] = time.monotonic()

    def is_user_online(self, user_id: str) -> bool:
        now = time.monotonic()
        with self._lock:
            sockets = self._connections.get(user_id)
            if sockets:
                return True
            last_seen = self._last_seen.get(user_id)
            return last_seen is not None and (now - last_seen) <= ONLINE_GRACE_SECONDS

    def online_users(self) -> set[str]:
        now = time.monotonic()
        with self._lock:
            active = {uid for uid, sockets in self._connections.items() if sockets}
            recent = {
                uid
                for uid, seen_at in self._last_seen.items()
                if (now - seen_at) <= ONLINE_GRACE_SECONDS
            }
            return active | recent

    async def connect(
        self,
        user_id: str,
        websocket: WebSocket,
        device_id: str = "",
        token_hash: bytes = b"",
    ):
        self.bind_loop(asyncio.get_running_loop())
        await websocket.accept()
        with self._lock:
            self._connections.setdefault(user_id, {})[websocket] = (
                device_id,
                token_hash,
            )
            self._last_seen[user_id] = time.monotonic()

    def disconnect(self, user_id: str, websocket: WebSocket):
        with self._lock:
            sockets = self._connections.get(user_id)
            if not sockets:
                return
            sockets.pop(websocket, None)
            if not sockets:
                self._connections.pop(user_id, None)
            self._last_seen[user_id] = time.monotonic()

    def _close_sockets(self, sockets: list[WebSocket], code: int = 4401):
        loop = self._loop
        if loop is None or loop.is_closed():
            return
        for websocket in sockets:
            try:
                asyncio.run_coroutine_threadsafe(
                    websocket.close(code=code),
                    loop,
                )
            except (RuntimeError, ValueError):
                pass

    def disconnect_device(self, user_id: str, device_id: str):
        to_close: list[WebSocket] = []
        with self._lock:
            sockets = self._connections.get(user_id)
            if sockets:
                for ws, (dev_id, _) in list(sockets.items()):
                    if dev_id == device_id:
                        sockets.pop(ws, None)
                        to_close.append(ws)
                if not sockets:
                    self._connections.pop(user_id, None)
            if user_id not in self._connections:
                self._last_seen.pop(user_id, None)
        self._close_sockets(to_close)

    def disconnect_token(self, token_hash: bytes):
        to_close: list[WebSocket] = []
        with self._lock:
            for uid, sockets in list(self._connections.items()):
                for ws, (_, tok_hash) in list(sockets.items()):
                    if tok_hash == token_hash:
                        sockets.pop(ws, None)
                        to_close.append(ws)
                if not sockets:
                    self._connections.pop(uid, None)
        self._close_sockets(to_close)

    def publish(self, user_ids, event: dict):
        loop = self._loop
        if loop is None or loop.is_closed():
            return

        with self._lock:
            targets = [
                websocket
                for user_id in set(user_ids)
                for websocket in self._connections.get(user_id, ())
            ]

        for websocket in targets:
            try:
                asyncio.run_coroutine_threadsafe(
                    websocket.send_json(event),
                    loop,
                )
            except (RuntimeError, ValueError):
                # The socket may be closing; the disconnect handler cleans it up.
                pass


hub = RealtimeHub()


@router.websocket("/ws")
async def realtime_socket(websocket: WebSocket, token: str = Query(default="")):
    if not token:
        await websocket.close(code=1008)
        return

    try:
        session = get_session(f"Bearer {token}")
    except HTTPException:
        await websocket.close(code=1008)
        return

    user_id = session["user_id"]
    token_hash = hashlib.sha256(token.encode("ascii")).digest()
    await hub.connect(user_id, websocket, session["device_id"], token_hash)

    try:
        while True:
            # The client sends a small heartbeat so proxies keep the socket open.
            await websocket.receive_text()
            hub.touch_user(user_id)
    except WebSocketDisconnect:
        pass
    finally:
        hub.disconnect(user_id, websocket)
