"""Supabase: our database functions and the private files. Never logs a message from it: it can hold customer data."""
from __future__ import annotations

from pathlib import Path
from urllib.parse import quote

import httpx

BUCKET = "files"


class Store:
    def __init__(self, url: str, secret_key: str, transport: httpx.BaseTransport | None = None):
        # The key goes in this header only. Three tries to connect, so a short drop does not lose a reading.
        self.http = httpx.Client(base_url=url, headers={"apikey": secret_key}, timeout=60,
                                 transport=transport or httpx.HTTPTransport(retries=3))

    def run(self, name: str, **args):
        r = self.http.post(f"/rest/v1/rpc/{name}", json=args)
        r.raise_for_status()
        return r.json() if r.content else None

    def download(self, path: str, to: Path) -> None:
        with self.http.stream("GET", f"/storage/v1/object/{BUCKET}/{quote(path)}") as r:
            r.raise_for_status()
            with to.open("wb") as f:
                for part in r.iter_bytes():
                    f.write(part)

    def upload(self, path: str, pdf: Path) -> None:
        r = self.http.post(f"/storage/v1/object/{BUCKET}/{quote(path)}", content=pdf.read_bytes(),
                           headers={"content-type": "application/pdf", "x-upsert": "true"})
        r.raise_for_status()

    def delete(self, paths: list[str]) -> None:
        """Files already gone are no error."""
        r = self.http.request("DELETE", f"/storage/v1/object/{BUCKET}", json={"prefixes": paths})
        r.raise_for_status()
