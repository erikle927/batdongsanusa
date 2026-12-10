#!/usr/bin/env python3
"""Upload changed site data (data/*.json, data/by_county/*.json) to the PRIVATE Supabase Storage bucket `site-data`.

The data files are no longer published on GitHub Pages (data/ is in .gitignore). Signed-in visitors read them with
supabase-js using their own session; a storage RLS policy allows SELECT on bucket `site-data` for the `authenticated`
role only.

Key: the Supabase secret/service-role key is read from ~/.secrets/supabase_service_role (or $SUPABASE_SERVICE_KEY).
It is NEVER committed or printed. Only files whose sha256 changed since the last successful upload are sent (state in
data/.upload_state.json, which is git-ignored together with data/). Use --all to force a full upload.

Exit code: 0 on success, 1 if any upload failed (rebuild_local.py reports it but still finishes the local build).
"""
import hashlib
import json
import os
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
STATE = DATA / ".upload_state.json"
PROJECT_URL = "https://fqquopmqgwndnnfzhiwb.supabase.co"
BUCKET = "site-data"
KEY_FILE = Path.home() / ".secrets" / "supabase_service_role"


def log(*a):
    print("[upload-data]", *a, flush=True)


def key():
    k = os.environ.get("SUPABASE_SERVICE_KEY") or (KEY_FILE.read_text().strip() if KEY_FILE.exists() else "")
    if not k:
        raise SystemExit("[upload-data] no service key: put it in ~/.secrets/supabase_service_role (chmod 600)")
    return k


def headers(k, extra=None):
    h = {"apikey": k}
    if not k.startswith("sb_"):  # legacy JWT service_role key also needs Authorization
        h["Authorization"] = "Bearer " + k
    h.update(extra or {})
    return h


def upload(k, rel, body):
    url = f"{PROJECT_URL}/storage/v1/object/{BUCKET}/{rel}"
    for attempt in range(4):
        req = urllib.request.Request(url, data=body, method="POST", headers=headers(k, {
            "Content-Type": "application/json", "x-upsert": "true", "Cache-Control": "max-age=60"}))
        try:
            with urllib.request.urlopen(req, timeout=120) as r:
                return r.status
        except urllib.error.HTTPError as e:
            msg = e.read().decode("utf-8", "replace")[:200]
            if e.code < 500 and e.code != 429:
                raise RuntimeError(f"HTTP {e.code}: {msg}")
            err = f"HTTP {e.code}: {msg}"
        except Exception as e:  # noqa: BLE001
            err = str(e)
        time.sleep(2 * (attempt + 1))
    raise RuntimeError(err)


def files():
    out = []
    for p in sorted(DATA.rglob("*.json")):
        rel = p.relative_to(DATA).as_posix()
        if rel.startswith(".") or "/." in rel:
            continue
        out.append((rel, p))
    return out


def main():
    force = "--all" in sys.argv
    k = key()
    try:
        state = json.loads(STATE.read_text())
    except Exception:
        state = {}
    sent = skipped = failed = 0
    for rel, p in files():
        body = p.read_bytes()
        h = hashlib.sha256(body).hexdigest()
        if not force and state.get(rel) == h:
            skipped += 1
            continue
        try:
            upload(k, rel, body)
            state[rel] = h
            sent += 1
            log(f"uploaded {rel} ({len(body):,} bytes)")
        except Exception as e:  # noqa: BLE001
            failed += 1
            log(f"FAILED {rel}: {e}")
    STATE.write_text(json.dumps(state, indent=1, sort_keys=True))
    log(f"done: {sent} uploaded, {skipped} unchanged, {failed} failed (bucket {BUCKET})")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
