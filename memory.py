"""Private workspace documents with optimistic concurrency and capability access."""
import asyncio
import hashlib
import json
import os
from pathlib import Path
import re
import secrets

import google.auth
from google.auth.transport.requests import AuthorizedSession

BUCKET = os.getenv("WORKSPACE_BUCKET", "")
LOCAL = Path(os.getenv("WORKSPACE_DIRECTORY", "data/workspaces"))
KEY = re.compile(r"[a-f0-9]{64}")
CONNECTION_LOCK = asyncio.Lock()


class Conflict(Exception):
    pass


def new_key():
    return secrets.token_hex(32)


def upgrade_workspace(saved):
    """Expose old single-prototype workspaces with the same shape as new ones."""
    approvals = saved.setdefault("approvals", {})
    prototypes = saved.setdefault("prototypes", {})
    if approval := saved.get("approval"):
        approvals.setdefault(str(approval["proposal_id"]), approval)
    if prototype := saved.get("prototype"):
        entry = prototypes.setdefault(str(prototype["proposal_id"]), prototype.copy())
        if "rating" in saved:
            entry.setdefault("rating", saved["rating"])
    return saved


def object_name(key):
    if not KEY.fullmatch(key):
        raise FileNotFoundError
    return "workspaces/" + hashlib.sha256(key.encode()).hexdigest() + ".json"


def gcs():
    credentials, _ = google.auth.default(scopes=["https://www.googleapis.com/auth/devstorage.read_write"])
    return AuthorizedSession(credentials)


def _read(name):
    if not BUCKET:
        payload = (LOCAL / Path(name).name).read_bytes()
        return json.loads(payload), hashlib.sha256(payload).hexdigest()
    with gcs() as client:
        response = client.get(
            f"https://storage.googleapis.com/storage/v1/b/{BUCKET}/o/{name.replace('/', '%2F')}",
            params={"alt": "media"}, timeout=10,
        )
        if response.status_code == 404:
            raise FileNotFoundError
        response.raise_for_status()
        return response.json(), response.headers["x-goog-generation"]


def _write(name, data, generation):
    payload = json.dumps(data, ensure_ascii=False).encode()
    if not BUCKET:
        LOCAL.mkdir(mode=0o700, parents=True, exist_ok=True)
        path = LOCAL / Path(name).name
        old = hashlib.sha256(path.read_bytes()).hexdigest() if path.exists() else "0"
        if old != generation:
            raise Conflict
        temp = path.with_suffix(".tmp")
        temp.write_bytes(payload)
        temp.replace(path)
        return hashlib.sha256(payload).hexdigest()
    with gcs() as client:
        response = client.post(
            f"https://storage.googleapis.com/upload/storage/v1/b/{BUCKET}/o",
            params={"uploadType": "media", "name": name, "ifGenerationMatch": generation},
            headers={"Content-Type": "application/json"}, data=payload, timeout=10,
        )
        if response.status_code == 412:
            raise Conflict
        response.raise_for_status()
        return response.json()["generation"]


async def read(key):
    return await asyncio.to_thread(_read, object_name(key))


async def write(key, data, generation="0"):
    # Serialize local-file compare-and-swap; Cloud Storage also checks generations across instances.
    if not BUCKET:
        async with CONNECTION_LOCK:
            return await asyncio.to_thread(_write, object_name(key), data, generation)
    return await asyncio.to_thread(_write, object_name(key), data, generation)
