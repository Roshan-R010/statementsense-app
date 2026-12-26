"""Runs the real worker until nothing is waiting. For full.test.mjs."""
import os
import sys
from pathlib import Path

sys.path[:0] = [os.environ["ANALYSER_DIR"], str(Path(__file__).resolve().parents[2] / "worker")]
from cryptography.hazmat.primitives import serialization  # noqa: E402

from cloud_worker.__main__ import Worker  # noqa: E402
from cloud_worker.store import Store  # noqa: E402

key = serialization.load_pem_private_key(os.environ["WORKER_TEST_KEY"].encode(), None)
worker = Worker(Store(os.environ["SUPABASE_URL"], os.environ["SUPABASE_SECRET_KEY"]), key, Path(os.environ["ANALYSER_DIR"]))
while worker.one():
    pass
worker.clean()
