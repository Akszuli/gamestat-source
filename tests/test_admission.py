import unittest
from src.parser_service.admission import Admission


class AdmissionTests(unittest.TestCase):
    def test_client_limit_and_refill(self):
        gate = Admission(per_minute=2, total_per_minute=10)
        now = gate.global_bucket.updated
        for _ in range(2):
            self.assertTrue(gate.enter("a", now))
            gate.leave()
        self.assertFalse(gate.enter("a", now))
        self.assertTrue(gate.enter("a", now + 30))
        gate.leave()

    def test_global_and_concurrency_limits(self):
        gate = Admission(per_minute=10, total_per_minute=2, max_active=1)
        now = gate.global_bucket.updated
        self.assertTrue(gate.enter("a", now))
        self.assertFalse(gate.enter("b", now))
        gate.leave()
        self.assertTrue(gate.enter("b", now))
        gate.leave()
        self.assertFalse(gate.enter("c", now))

    def test_client_storage_is_bounded(self):
        gate = Admission(max_clients=2)
        for client in ("a", "b", "c"):
            self.assertTrue(gate.enter(client))
            gate.leave()
        self.assertEqual(list(gate.clients), ["b", "c"])


if __name__ == "__main__":
    unittest.main()
