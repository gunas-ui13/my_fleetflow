import asyncio
import threading
from typing import Dict, Optional, Set

from fastapi import WebSocket
from sqlalchemy import event
from sqlalchemy.orm import Session


class AlertSocketManager:
    def __init__(self) -> None:
        self._connections: Dict[int, Set[WebSocket]] = {}
        self._loop: Optional[asyncio.AbstractEventLoop] = None
        self._lock = threading.Lock()

    async def connect(self, user_id: int, websocket: WebSocket) -> None:
        loop = asyncio.get_running_loop()
        with self._lock:
            self._loop = loop
            self._connections.setdefault(user_id, set()).add(websocket)

    def disconnect(self, user_id: int, websocket: WebSocket) -> None:
        with self._lock:
            sockets = self._connections.get(user_id)
            if not sockets:
                return
            sockets.discard(websocket)
            if not sockets:
                self._connections.pop(user_id, None)

    async def _send_to_sockets(
        self,
        user_ids: Optional[Set[int]],
        payload: dict,
    ) -> None:
        with self._lock:
            if user_ids is None:
                targets = [
                    (uid, ws)
                    for uid, sockets in self._connections.items()
                    for ws in list(sockets)
                ]
            else:
                targets = [
                    (uid, ws)
                    for uid in user_ids
                    for ws in list(self._connections.get(uid, ()))
                ]

        for uid, ws in targets:
            try:
                await ws.send_json(payload)
            except Exception:
                self.disconnect(uid, ws)

    def _schedule(
        self,
        user_ids: Optional[Set[int]],
        event_name: str = "alerts_changed",
    ) -> None:
        with self._lock:
            loop = self._loop
            if loop is None or loop.is_closed() or not self._connections:
                return

        payload = {"event": event_name}
        try:
            running_loop = asyncio.get_running_loop()
        except RuntimeError:
            running_loop = None

        if running_loop is loop:
            loop.create_task(self._send_to_sockets(user_ids, payload))
        else:
            asyncio.run_coroutine_threadsafe(
                self._send_to_sockets(user_ids, payload),
                loop,
            )

    def broadcast_sync(self) -> None:
        self._schedule(user_ids=None)

    def notify_users_sync(self, user_ids: Set[int]) -> None:
        if user_ids:
            self._schedule(user_ids=set(user_ids))


alert_ws_manager = AlertSocketManager()
_hooks_registered = False


def _before_flush(session: Session, flush_context, instances) -> None:
    for obj in (*session.new, *session.deleted):
        table_name = getattr(obj, "__tablename__", None)
        if table_name == "alerts":
            session.info["alert_ws_broadcast_all"] = True
        elif table_name == "alert_reads":
            uid = getattr(obj, "user_id", None)
            if uid is not None:
                session.info.setdefault("alert_ws_user_ids", set()).add(uid)

    for obj in session.dirty:
        table_name = getattr(obj, "__tablename__", None)
        if table_name == "alerts" and session.is_modified(
            obj, include_collections=False
        ):
            session.info["alert_ws_broadcast_all"] = True


def _after_commit(session: Session) -> None:
    broadcast_all = session.info.pop("alert_ws_broadcast_all", False)
    user_ids = session.info.pop("alert_ws_user_ids", None)

    if broadcast_all:
        alert_ws_manager.broadcast_sync()
    elif user_ids:
        alert_ws_manager.notify_users_sync(user_ids)


def _after_rollback(session: Session) -> None:
    session.info.pop("alert_ws_broadcast_all", None)
    session.info.pop("alert_ws_user_ids", None)


def register_alert_ws_hooks() -> None:
    global _hooks_registered
    if _hooks_registered:
        return
    event.listen(Session, "before_flush", _before_flush)
    event.listen(Session, "after_commit", _after_commit)
    event.listen(Session, "after_rollback", _after_rollback)
    _hooks_registered = True