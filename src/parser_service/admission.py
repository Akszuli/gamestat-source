"""Bounded, per-process admission control for expensive sync requests."""
from collections import OrderedDict
from dataclasses import dataclass
from time import monotonic


@dataclass
class Bucket:
    tokens: float
    updated: float


class Admission:
    def __init__(self, per_minute: int = 180, total_per_minute: int = 1200,
                 max_clients: int = 4096, max_active: int = 16):
        self.per_minute = max(1, per_minute)
        self.total_per_minute = max(1, total_per_minute)
        self.max_clients = max(1, max_clients)
        self.max_active = max(1, max_active)
        self.clients: OrderedDict[str, Bucket] = OrderedDict()
        self.global_bucket = Bucket(float(self.total_per_minute), monotonic())
        self.active = 0

    @staticmethod
    def _refill(bucket: Bucket, capacity: int, now: float) -> None:
        bucket.tokens = min(float(capacity), bucket.tokens + max(0, now - bucket.updated) * capacity / 60)
        bucket.updated = now

    def enter(self, client: str, now: float | None = None) -> bool:
        # Called on the ASGI event loop without awaiting between checks.
        now = monotonic() if now is None else now
        self._refill(self.global_bucket, self.total_per_minute, now)
        if self.active >= self.max_active or self.global_bucket.tokens < 1:
            return False
        bucket = self.clients.get(client)
        if bucket is None:
            if len(self.clients) >= self.max_clients:
                self.clients.popitem(last=False)
            bucket = self.clients[client] = Bucket(float(self.per_minute), now)
        self.clients.move_to_end(client)
        self._refill(bucket, self.per_minute, now)
        if bucket.tokens < 1:
            return False
        bucket.tokens -= 1
        self.global_bucket.tokens -= 1
        self.active += 1
        return True

    def leave(self) -> None:
        self.active = max(0, self.active - 1)
