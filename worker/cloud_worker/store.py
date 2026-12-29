"""Supabase: our database functions and the private files. Never logs a message from it: it can hold customer data."""
from __future__ import annotations

import time
from collections.abc import Callable
from pathlib import Path
from urllib.parse import quote

import httpx

BUCKET = "files"
PATIENCE = 60  # seconds of trying again when the connection drops; the database gives a job away after 5 silent minutes
WAIT = 2
BUSY = (502, 503, 504)


class Store:
    def __init__(self, url: str, secret_key: str, transport: httpx.BaseTransport | None = None):
        # The key goes in this header only
        self.http = httpx.Client(base_url=url, headers={"apikey": secret_key}, timeout=httpx.Timeout(60, connect=10), transport=transport)
        self.unsure = False  # the last call was sent more than once, and an earlier one may have worked

    def patiently(self, call: Callable):
        """A short drop must not lose a reading. Only for calls that may safely arrive twice."""
        self.unsure = False
        started = time.monotonic()
        while True:
            try:
                return call()
            except (httpx.TransportError, httpx.HTTPStatusError) as e:
                if isinstance(e, httpx.HTTPStatusError) and e.response.status_code not in BUSY:
                    raise
                if time.monotonic() - started > PATIENCE:
                    raise
                if not isinstance(e, (httpx.ConnectError, httpx.ConnectTimeout)):
                    self.unsure = True
            time.sleep(WAIT)

    def run(self, name: str, **args):
        def call():
            r = self.http.post(f"/rest/v1/rpc/{name}", json=args)
            r.raise_for_status()
            return r.json() if r.content else None
        # take_job a second time would take a second job: the worker asks again soon anyway
        return call() if name == "take_job" else self.patiently(call)

    def download(self, path: str, to: Path) -> None:
        def call():
            with self.http.stream("GET", f"/storage/v1/object/{BUCKET}/{quote(path)}") as r:
                r.raise_for_status()
                with to.open("wb") as f:
                    for part in r.iter_bytes():
                        f.write(part)
        self.patiently(call)

    def upload(self, path: str, pdf: Path) -> None:
        self.patiently(lambda: self.http.post(f"/storage/v1/object/{BUCKET}/{quote(path)}", content=pdf.read_bytes(),
                                              headers={"content-type": "application/pdf", "x-upsert": "true"}).raise_for_status())

    def delete(self, paths: list[str]) -> None:
        """Files already gone are no error."""
        self.patiently(lambda: self.http.request("DELETE", f"/storage/v1/object/{BUCKET}", json={"prefixes": paths}).raise_for_status())
