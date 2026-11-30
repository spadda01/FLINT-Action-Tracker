from datetime import datetime, timezone
from threading import RLock


class MockAdminAuditRepository:
    def __init__(self):
        self._entries = []
        self._lock = RLock()

    def record_access(self, board_id, actor_id, action):
        entry = {
            "boardId": board_id,
            "actorId": actor_id,
            "action": action,
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }

        with self._lock:
            self._entries.append(entry)

    def list_entries(self):
        with self._lock:
            return [
                entry.copy()
                for entry in reversed(self._entries)
            ]


mock_admin_audit = MockAdminAuditRepository()