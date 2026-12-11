"""Tiny helper for owner-only scripts: run read-only SQL through the Supabase Management API.
Token: ~/.secrets/supabase_token (never printed). Project: fqquopmqgwndnnfzhiwb."""
import json
import urllib.error
import urllib.request
from pathlib import Path

PROJECT = "fqquopmqgwndnnfzhiwb"


def sql(query):
    token = (Path.home() / ".secrets" / "supabase_token").read_text().strip()
    req = urllib.request.Request(
        f"https://api.supabase.com/v1/projects/{PROJECT}/database/query",
        data=json.dumps({"query": query}).encode(),
        headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json",
                 "User-Agent": "batdongsanusa-admin/1.0"},
        method="POST")
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        raise SystemExit(f"Supabase SQL error {e.code}: {e.read().decode(errors='replace')[:500]}")
