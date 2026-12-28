#!/usr/bin/env python3
"""Sale-day results refresh for batdongsanusa.com (safe for unattended runs).

Approved scope (Erik, 2026-12-17 11:12 AM ET): on sale days publish ONLY
  - status changes to sold / redeemed / cancelled,
  - sold amount (winning bid) and buyer type,
  - next-sale dates (recomputed by the build logic),
for listings whose sale date is TODAY or YESTERDAY (ET). Anything else needs Erik's approval.

Base = the LAST PUBLISHED members data: the private Supabase Storage bucket "site-data" (data/ is git-ignored,
so the published copy lives in Storage). The local data/ folder is replaced by that published copy at the start
of every real run, and also in --dry-run unless data/ was built differently (then --dry-run works on data/ as is
only with --base local).

Results source:
  - Diem's sale-day output: /workspace/tax-deed-data/master_listings.json, when her newest
    snapshots/<date>-saleday-HHMM/ for today is complete (sale_day_summary.json written, mirror identical)
    and finished after the latest scheduled run of hers that is at least 2 minutes ago.
  - Otherwise (or with --source realauction) the county RealAuction sites are fetched directly (no browser).
  - --source auto (default) | diem | realauction. For "diem", if her run is not finished the script falls back
    to RealAuction.

Her other differences from the published data (new/removed listings, addresses, opening bids, other fields,
status changes on other dates) are NOT applied. They are written to
/workspace/sale-day-runs/pending_erik_approval_<timestamp>.json (+ .txt) as "pending Erik approval".

Guardrails: no run when no county has a sale today/yesterday; nothing uploaded/committed when there are 0
changes; abort without publishing when more than --max-changes (300) listings change, when the listing count
would change, or when a safety check fails; lock file against overlapping runs; git pull --rebase before push;
after pushing, 0-byte check and live check of the homepage and the affected county pages.

Output: human lines plus one final line starting with "SUMMARY_JSON " (machine readable).

Usage:
  python3 scripts/sale_day_refresh.py --dry-run          # report only, writes only the pending-diff report
  python3 scripts/sale_day_refresh.py                   # unattended run: apply, upload, commit, push, verify
  options: --date YYYY-MM-DD (treat as today), --source auto|diem|realauction, --max-changes N, --base storage|local
"""
from __future__ import annotations

import argparse
import copy
import datetime as dt
import fcntl
import glob
import hashlib
import html
import http.cookiejar
import json
import os
import re
import shutil
import subprocess
import sys
import time
import urllib.request
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
SRC_DIR = Path("/workspace/tax-deed-data")
DIEM_DIR = Path("/workspace/fl-tax-deeds")
RUNS = Path("/workspace/sale-day-runs")
LOCK = Path("/workspace/sale-day-runs/.sale_day_refresh.lock")
BASELINE = Path("/workspace/sale-day-runs/last_published")
PROJECT_URL = "https://fqquopmqgwndnnfzhiwb.supabase.co"
BUCKET = "site-data"
KEY_FILE = Path.home() / ".secrets" / "supabase_service_role"
SITE = "https://batdongsanusa.com"
ET = ZoneInfo("America/New_York")
UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36"
RESULT = {"sold", "redeemed", "cancelled"}
# Diem's scheduled sale-day runs (ET), weekdays
DIEM_TIMES = [(9, 40)] + [(h, m) for h in range(10, 15) for m in (10, 40) if (h, m) <= (14, 40)] + [(14, 55), (17, 55), (19, 55)]


def now_et():
    return dt.datetime.now(ET)


def log(*a):
    print(*a, flush=True)


# ------------------------------------------------------------------ Storage (published data)
def _key():
    k = os.environ.get("SUPABASE_SERVICE_KEY") or (KEY_FILE.read_text().strip() if KEY_FILE.exists() else "")
    if not k:
        raise RuntimeError("no Supabase service key available")
    return k


def _headers(k):
    h = {"apikey": k}
    if not k.startswith("sb_"):
        h["Authorization"] = "Bearer " + k
    return h


def storage_list(k):
    out = []
    for prefix in ("", "by_county"):
        body = json.dumps({"prefix": prefix, "limit": 1000, "offset": 0}).encode()
        req = urllib.request.Request(f"{PROJECT_URL}/storage/v1/object/list/{BUCKET}", data=body, method="POST",
                                     headers={**_headers(k), "Content-Type": "application/json"})
        for o in json.loads(urllib.request.urlopen(req, timeout=60).read()):
            if o.get("id"):
                out.append((prefix + "/" if prefix else "") + o["name"])
    return sorted(out)


def storage_get(k, rel):
    req = urllib.request.Request(f"{PROJECT_URL}/storage/v1/object/{BUCKET}/{rel}", headers=_headers(k))
    return urllib.request.urlopen(req, timeout=120).read()


def download_published(dest: Path):
    k = _key()
    if dest.exists():
        shutil.rmtree(dest)
    for rel in storage_list(k):
        if not rel.endswith(".json"):
            continue
        p = dest / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(storage_get(k, rel))
    return dest


def local_equals_published(pub: Path) -> bool:
    for p in pub.rglob("*.json"):
        rel = p.relative_to(pub)
        q = DATA / rel
        if not q.exists() or q.read_bytes() != p.read_bytes():
            return False
    return True


# ------------------------------------------------------------------ RealAuction fetch (no browser)
def _decode(h: str) -> str:
    for a, b in (("@A", '<div class="'), ("@B", "</div>"), ("@C", 'class="'), ("@D", "<div>"), ("@E", "AUCTION"),
                 ("@F", "</td><td"), ("@G", "</td></tr>"), ("@H", "<tr><td "), ("@I", "table"),
                 ("@J", 'p_back="NextCheck='), ("@K", 'style="Display:none"'),
                 ("@L", "/index.cfm?zaction=auction&zmethod=details&AID=")):
        h = h.replace(a, b)
    return h


def _text(s: str) -> str:
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", "", s))).strip()


def fetch_sale(base: str, day: dt.date) -> dict:
    op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
    op.addheaders = [("User-Agent", UA)]
    prev = f"{base}/index.cfm?zaction=AUCTION&Zmethod=PREVIEW&AUCTIONDATE={day.strftime('%m/%d/%Y')}"
    page = op.open(prev, timeout=60).read().decode("utf-8", "replace")
    if "Auct_Area" not in page:
        raise RuntimeError("auction preview page not recognised (layout changed or blocked)")
    m = re.search(r'id="ALB"[^>]*>([^<]*)<', page)
    alb = {x.strip() for x in (m.group(1).split(",") if m else []) if x.strip()}
    items, stats = {}, {}
    for area in ("R", "W", "C"):
        pagedir = 0
        for _ in range(80):
            url = (f"{base}/index.cfm?zaction=AUCTION&Zmethod=UPDATE&FNC=LOAD&AREA={area}&PageDir={pagedir}"
                   f"&doR=1&tx={int(time.time() * 1000)}&bypassPage=0")
            d = json.loads(op.open(urllib.request.Request(
                url, headers={"X-Requested-With": "XMLHttpRequest", "Referer": prev}), timeout=60).read())
            h = _decode(d.get("retHTML", "") or "")
            n = 0
            for chunk in re.split(r'(?=<div id="AITEM_)', h)[1:]:
                aid = re.search(r'id="AITEM_(\d+)"', chunk).group(1)
                n += 1

                def field(lbl: str) -> str:
                    mm = re.search(r">\s*" + lbl + r"\s*</td>\s*<td[^>]*>(.*?)</td>", chunk, re.S)
                    return _text(mm.group(1)) if mm else ""

                items[aid] = {"aid": aid, "area": area, "case": field("Case #:"), "parcel": field("Parcel ID:")}
            rlist = d.get("rlist", "") or ""
            pageinfo = None
            if rlist:
                u = (f"{base}/index.cfm?zaction=AUCTION&ZMETHOD=UPDATE&FNC=UPDATE&ref={rlist}&tx={int(time.time() * 1000)}")
                ud = json.loads(op.open(urllib.request.Request(
                    u, headers={"X-Requested-With": "XMLHttpRequest", "Referer": prev}), timeout=60).read())
                for a in ud.get("ADATA", {}).get("AITEM", []):
                    stats[str(a["AID"])] = a
                pageinfo = ud.get("PC") if area == "C" else ud.get("PW") if area == "W" else None
            if not n:
                break
            mm = re.search(r"page (\d+) of (\d+)", pageinfo or "")
            if not mm or int(mm.group(1)) >= int(mm.group(2)):
                break
            pagedir = 1
            time.sleep(0.4)
    for aid, it in items.items():
        s = stats.get(aid, {})
        a, b = str(s.get("A", "") or ""), str(s.get("B", "") or "")
        it["status_text"] = b if a == "B" else a
        it["amount"] = str(s.get("D", "") or "") if "sold" in a.lower() else ""
        it["sold_to"] = str(s.get("ST", "") or "")
    missing = alb - set(items)
    if missing:
        raise RuntimeError(f"{len(missing)} auction items listed on the page were not loaded (pagination)")
    return items


def classify(text: str):
    t = (text or "").strip().lower()
    if not t:
        return None
    if t.startswith("auction sold") or t == "sold":
        return "sold"
    if "redeem" in t:
        return "redeemed"
    if t.startswith("cancel") or "reschedul" in t or "walked away" in t or "pulled by county" in t:
        return "cancelled"
    return None


def money(s):
    s = re.sub(r"[^\d.]", "", str(s or ""))
    try:
        return round(float(s), 2) if s else None
    except ValueError:
        return None


def norm(s) -> str:
    return re.sub(r"[^a-z0-9]", "", str(s or "").lower())


# ------------------------------------------------------------------ Diem's run status
def _md5(path: Path) -> str:
    return hashlib.md5(path.read_bytes()).hexdigest()


def diem_lock_held() -> bool:
    lock = DIEM_DIR / ".refresh.lock"
    if not lock.exists():
        return False
    try:
        with open(lock, "r") as fh:
            try:
                fcntl.flock(fh, fcntl.LOCK_EX | fcntl.LOCK_NB)
                fcntl.flock(fh, fcntl.LOCK_UN)
                return False
            except BlockingIOError:
                return True
    except OSError:
        return False


def diem_status(today: dt.date):
    """Return (state, detail, snapshot_dir). state: finished | not_finished | none.

    Diem's sale-day run writes snapshots/<date>-saleday-HHMM/ and then syncs the mirrors. Her runs take under a
    minute and ours start 5 minutes after hers, so "finished" means: her lock is free, the newest snapshot written
    today is complete, the synced mirror /workspace/tax-deed-data is byte-identical to that snapshot, and the
    snapshot is not older than her latest scheduled slot that is at least 2 minutes ago. A newer statewide build
    that she synced after her sale-day run counts too (it contains the sale-day results)."""
    if diem_lock_held():
        return "not_finished", "Diem's refresh lock is held (her run is in progress)", None
    snaps = [Path(p) for p in glob.glob(str(DIEM_DIR / "snapshots" / f"{today.isoformat()}-*")) if Path(p).is_dir()]
    snaps = [p for p in snaps if (p / "master_listings.json").exists()]
    if not snaps:
        return "none", "no snapshot from Diem today", None
    newest = max(snaps, key=lambda p: (p / "master_listings.json").stat().st_mtime)
    master = newest / "master_listings.json"
    if "-saleday-" in newest.name and not (newest / "sale_day_summary.json").exists():
        return "not_finished", f"{newest.name}: sale_day_summary.json not written yet", None
    if not (newest / "counties.json").exists():
        return "not_finished", f"{newest.name}: counties.json not written yet", None
    for f in ("master_listings.json", "counties.json"):
        if _md5(SRC_DIR / f) != _md5(newest / f):
            return "not_finished", f"{newest.name}: /workspace/tax-deed-data/{f} differs from the snapshot (sync running or newer build)", None
    done = dt.datetime.fromtimestamp(max(master.stat().st_mtime, newest.stat().st_mtime), ET)
    now = now_et()
    if args_date_override is None:
        slots = [now.replace(hour=h, minute=m, second=0, microsecond=0) for h, m in DIEM_TIMES]
        due = [s for s in slots if s <= now - dt.timedelta(minutes=2)]
        if due and done < due[-1]:
            return "not_finished", f"latest synced snapshot {newest.name} ({done.strftime('%H:%M:%S')} ET) is older than her {due[-1].strftime('%H:%M')} slot", newest
    return "finished", f"{newest.name} synced, written {done.strftime('%H:%M:%S')} ET", newest


args_date_override = None


# ------------------------------------------------------------------ helpers
def src_status(s):
    s = str(s or "").strip().lower()
    return "upcoming" if s == "active" else s


def git(*args, check=True):
    return subprocess.run(["git", *args], cwd=ROOT, text=True, capture_output=True, check=check)


def load_published_rows(base: Path):
    rows = {}
    for p in sorted((base / "by_county").glob("*.json")):
        if p.name == "index.json":
            continue
        d = json.loads(p.read_text(encoding="utf-8"))
        for r in d.get("listings", []):
            rows[r["listing_id"]] = r
    return rows


SRC_LISTING_FIELDS = ("property_address_or_description", "parcel_id", "case_no", "sale_date", "sale_time",
                     "coverage_note_code", "assessed_value", "property_type", "city", "zip", "lat", "lon")


def baseline_source_dir():
    """Diem source files that correspond to the last data publish approved by Erik."""
    p = BASELINE / "SOURCE.txt"
    if p.exists():
        d = Path(p.read_text(encoding="utf-8").strip())
        if (d / "master_listings.json").exists():
            return d
    return None


def pending_diffs(pub_rows: dict, pub_counties: dict, sale_days: set):
    """Differences between Diem's current source and the published data that are NOT sale-day results."""
    out = {"added_listings": [], "removed_listings": [], "field_changes": [], "county_changes": [],
           "baseline_source": None}
    try:
        src = {r["listing_id"]: r for r in json.loads((SRC_DIR / "master_listings.json").read_text(encoding="utf-8"))}
    except Exception as exc:  # noqa: BLE001
        return {"error": str(exc)}
    for k in src:
        if k not in pub_rows:
            out["added_listings"].append({"listing_id": k, "county": src[k].get("county"), "status": src[k].get("status"),
                                          "sale_date": src[k].get("sale_date")})
    for k in pub_rows:
        if k not in src:
            out["removed_listings"].append({"listing_id": k, "status": pub_rows[k].get("status")})
    for k in src.keys() & pub_rows.keys():
        s_, p = src[k], pub_rows[k]
        sd = p.get("sale_date")
        in_window = sd in sale_days
        ss = src_status(s_.get("status"))
        if ss != p.get("status") and not (in_window and ss in RESULT):
            out["field_changes"].append({"listing_id": k, "field": "status", "published": p.get("status"), "source": ss,
                                         "sale_date": sd})
        sb = money(s_.get("opening_bid"))
        if sb != (round(p["opening_bid"], 2) if p.get("opening_bid") is not None else None):
            out["field_changes"].append({"listing_id": k, "field": "opening_bid", "published": p.get("opening_bid"),
                                         "source": s_.get("opening_bid")})
        sa = money(s_.get("sold_amount"))
        pa = round(p["winning_bid"], 2) if p.get("winning_bid") is not None else None
        if sa != pa and not (in_window and ss in RESULT):
            out["field_changes"].append({"listing_id": k, "field": "sold_amount", "published": pa, "source": s_.get("sold_amount")})
        sbt = None if str(s_.get("buyer_type") or "").strip().lower() in ("", "not found") else str(s_.get("buyer_type")).strip()
        if sbt != p.get("buyer_type") and not (in_window and ss in RESULT):
            out["field_changes"].append({"listing_id": k, "field": "buyer_type", "published": p.get("buyer_type"), "source": sbt})
    # other listing fields and county fields: compare Diem's current source with her source at the last approved publish
    bdir = baseline_source_dir()
    if bdir is None:
        out["note"] = "no baseline copy of Diem's source from the last approved publish; address/other field diffs not compared"
        return out
    out["baseline_source"] = str(bdir)
    try:
        b = {r["listing_id"]: r for r in json.loads((bdir / "master_listings.json").read_text(encoding="utf-8"))}
        for k in src.keys() & b.keys():
            for f in SRC_LISTING_FIELDS:
                if src[k].get(f) != b[k].get(f):
                    out["field_changes"].append({"listing_id": k, "field": f, "published": b[k].get(f), "source": src[k].get(f)})
        bc = json.loads((bdir / "counties.json").read_text(encoding="utf-8"))
        sc = json.loads((SRC_DIR / "counties.json").read_text(encoding="utf-8"))
        bc = bc.get("counties", bc) if isinstance(bc, dict) else bc
        sc = sc.get("counties", sc) if isinstance(sc, dict) else sc
        key = lambda c: c.get("county_slug") or c.get("slug") or c.get("county")
        bcm = {key(c): c for c in bc}
        for c in sc:
            o = bcm.get(key(c))
            if o is None:
                out["county_changes"].append({"county": key(c), "field": "(county added)"})
                continue
            for f in sorted(set(o) | set(c)):
                if f in ("last_updated", "last_checked", "checked_at"):
                    continue
                if o.get(f) != c.get(f):
                    out["county_changes"].append({"county": key(c), "field": f, "published": o.get(f), "source": c.get(f)})
    except Exception as exc:  # noqa: BLE001
        out["note"] = f"baseline comparison failed: {exc}"
    return out


def buyer_stats_from_rows(rows: list, prev: dict) -> dict:
    """Same calculation as scripts/build_buyer_stats.py, but from the published (patched) listings instead of
    Diem's source, so unapproved source changes cannot leak into buyer_stats.json."""
    THIRD, CERT = "3rd Party Bidder", "Cert Holder"
    site_slugs = {"pinellas", "hillsborough", "pasco", "sarasota", "hernando"}

    def iso(v):
        v = str(v or "")[:10]
        try:
            dt.date.fromisoformat(v)
        except ValueError:
            return None
        return v

    agg, dates, updated, sold_total = {}, [], [], 0
    for r in rows:
        if r.get("status") == "sold":
            sold_total += 1
        bt = (r.get("buyer_type") or "").strip()
        if bt not in (THIRD, CERT) or r.get("status") != "sold":
            continue
        name = (r.get("county") or "").strip() or "Unknown"
        slug = (r.get("county_slug") or "").strip() or name.lower().replace(" ", "-")
        a = agg.setdefault(slug, {"county": name, "county_slug": slug, "third_party": 0, "cert_holder": 0})
        a["third_party" if bt == THIRD else "cert_holder"] += 1
        d = iso(r.get("sale_date")) or iso(r.get("auction_date"))
        if d:
            dates.append(d)
        u = iso(r.get("last_updated"))
        if u:
            updated.append(u)
    counties = []
    for a in agg.values():
        known = a["third_party"] + a["cert_holder"]
        a["known"] = known
        a["third_party_pct"] = round(100.0 * a["third_party"] / known, 1) if known else None
        a["in_site"] = a["county_slug"] in site_slugs
        counties.append(a)
    counties.sort(key=lambda a: (-a["third_party"], -(a["third_party_pct"] or 0), a["county"]))
    for i, a in enumerate(counties, 1):
        a["rank"] = i
    doc = {
        "generated_at": None,
        "source": "master_listings.json",
        "as_of": max(updated) if updated else None,
        "sale_date_min": min(dates) if dates else None,
        "sale_date_max": max(dates) if dates else None,
        "totals": {
            "listings": len(rows),
            "sold": sold_total,
            "third_party": sum(a["third_party"] for a in counties),
            "cert_holder": sum(a["cert_holder"] for a in counties),
            "known": sum(a["known"] for a in counties),
            "counties": len(counties),
        },
        "counties": counties,
    }
    if isinstance(prev, dict) and {k: v for k, v in prev.items() if k != "generated_at"} == {k: v for k, v in doc.items() if k != "generated_at"}:
        doc["generated_at"] = prev.get("generated_at")
    else:
        doc["generated_at"] = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    return doc


def tracked_state() -> dict:
    files = [f for f in git("ls-files").stdout.split("\n") if f]
    return {f: hashlib.sha256((ROOT / f).read_bytes()).hexdigest() for f in files if (ROOT / f).exists()}


def check_zero_bytes():
    files = git("ls-files").stdout.split("\n")
    bad = [f for f in files if f and f != ".nojekyll" and (ROOT / f).exists() and (ROOT / f).stat().st_size == 0]
    return bad


def live_check(paths):
    bad = []
    for p in paths:
        local = ROOT / p
        ok = False
        for _ in range(30):
            try:
                req = urllib.request.Request(f"{SITE}/{p}?cb={int(time.time())}", headers={"User-Agent": UA, "Cache-Control": "no-cache"})
                body = urllib.request.urlopen(req, timeout=30).read()
                if body == local.read_bytes():
                    ok = True
                    break
            except Exception:  # noqa: BLE001
                pass
            time.sleep(10)
        if not ok:
            bad.append(p)
    return bad


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--date")
    ap.add_argument("--source", choices=["auto", "diem", "realauction"], default="auto")
    ap.add_argument("--max-changes", type=int, default=300)
    ap.add_argument("--base", choices=["storage", "local"], default="storage",
                    help="dry-run only: 'local' compares against the current local data/ instead of Storage")
    args = ap.parse_args()

    global args_date_override
    args_date_override = args.date
    RUNS.mkdir(parents=True, exist_ok=True)
    summary = {"run_at": now_et().isoformat(timespec="seconds"), "dry_run": args.dry_run, "result": None,
               "counties": [], "changes_per_county": {}, "changes": 0, "commit": "no change", "live_check": "not run",
               "source_used": None, "diem_run": None, "pending_erik_approval": {}}

    def finish(result, code=0):
        summary["result"] = result
        print("SUMMARY_JSON " + json.dumps(summary, ensure_ascii=False))
        return code

    LOCK.parent.mkdir(parents=True, exist_ok=True)
    lockf = open(LOCK, "a")
    try:
        fcntl.flock(lockf, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        return finish("skipped: another sale_day_refresh run holds the lock", 0)

    today = dt.date.fromisoformat(args.date) if args.date else now_et().date()
    yday = today - dt.timedelta(days=1)
    sale_days = {today.isoformat(), yday.isoformat()}

    dirty = git("status", "--porcelain", "--untracked-files=no").stdout.strip()
    if dirty and not args.dry_run:
        log("tracked files have uncommitted changes; refusing to run:\n" + dirty)
        return finish("aborted: uncommitted changes in repo", 1)

    # ---- base = last published data
    try:
        download_published(BASELINE / "storage")
    except Exception as exc:  # noqa: BLE001
        return finish(f"aborted: cannot read published data from Storage: {exc}", 1)
    pub = BASELINE / "storage"
    if args.dry_run and args.base == "local":
        base = DATA
    else:
        base = pub
        if not local_equals_published(pub):
            if args.dry_run:
                log("note: local data/ differs from the published Storage copy; dry run uses the published copy in memory only")
            else:
                for p in pub.rglob("*.json"):
                    q = DATA / p.relative_to(pub)
                    q.parent.mkdir(parents=True, exist_ok=True)
                    shutil.copy2(p, q)
                log("local data/ reset to the last published Storage copy")
    pub_rows = load_published_rows(base)
    counties_doc = json.loads((base / "counties.json").read_text(encoding="utf-8"))
    auctions_doc = json.loads((base / "auctions.json").read_text(encoding="utf-8"))
    n_before = len(pub_rows)

    targets = sorted({(r["county_slug"], r["sale_date"]) for r in pub_rows.values()
                      if r.get("sale_date") in sale_days and r.get("status") != "lands_available"})
    summary["counties"] = sorted({s for s, _ in targets})
    log(f"sale days {sorted(sale_days)}: {len(targets)} county/day pair(s): " + ", ".join(f"{s} {d}" for s, d in targets))

    state, detail, diem_snap = diem_status(today)
    summary["diem_run"] = f"{state}: {detail}"
    log("Diem sale-day run: " + summary["diem_run"])

    pending = pending_diffs(pub_rows, {}, sale_days)
    summary["pending_baseline_source"] = pending.get("baseline_source")
    pend_counts = {k: len(v) for k, v in pending.items() if isinstance(v, list)}
    summary["pending_erik_approval"] = pend_counts
    stamp = now_et().strftime("%Y%m%d-%H%M%S")
    (RUNS / f"pending_erik_approval_{stamp}.json").write_text(json.dumps(pending, indent=1, ensure_ascii=False), encoding="utf-8")
    lines = [f"Pending Erik approval - differences in Diem's source not published ({stamp})"]
    for k, v in pending.items():
        if isinstance(v, list):
            lines.append(f"{k}: {len(v)}")
            for x in v[:200]:
                lines.append("  " + json.dumps(x, ensure_ascii=False))
    (RUNS / f"pending_erik_approval_{stamp}.txt").write_text("\n".join(lines) + "\n", encoding="utf-8")
    summary["pending_report"] = str(RUNS / f"pending_erik_approval_{stamp}.txt")
    log(f"pending (not sale-day) diffs: {pend_counts}")

    if not targets:
        return finish("no change: no county has a sale today or yesterday", 0)

    use = args.source
    if use == "auto":
        use = "diem" if state == "finished" else "realauction"
    elif use == "diem" and state != "finished":
        log("Diem's run not finished; falling back to RealAuction")
        use = "realauction"
    summary["source_used"] = use

    # results[listing_id] = (status, amount, buyer_type)
    results, notes, fetch_failed = {}, [], []
    if use == "diem":
        src_file = (diem_snap / "master_listings.json") if diem_snap else (SRC_DIR / "master_listings.json")
        src = {r["listing_id"]: r for r in json.loads(src_file.read_text(encoding="utf-8"))}
        for lid, p in pub_rows.items():
            if (p["county_slug"], p.get("sale_date")) in targets and lid in src:
                s = src[lid]
                results[lid] = (src_status(s.get("status")), money(s.get("sold_amount")),
                                None if str(s.get("buyer_type") or "").strip().lower() in ("", "not found") else s.get("buyer_type"))
    else:
        for slug, day in targets:
            mine = [r for r in pub_rows.values() if r["county_slug"] == slug and r.get("sale_date") == day]
            host = None
            for r in mine:
                m = re.match(r"(https://[^/]*(?:realtaxdeed|realforeclose)\.com)/", r.get("auction_link") or "")
                if m:
                    host = m.group(1)
                    break
            if not host:
                notes.append(f"{slug} {day}: no RealAuction site; skipped")
                continue
            try:
                items = fetch_sale(host, dt.date.fromisoformat(day))
            except Exception as exc:  # noqa: BLE001
                notes.append(f"{slug} {day}: fetch failed: {exc}")
                fetch_failed.append(f"{slug} {day}")
                continue
            by_case, by_parcel = {}, {}
            for it in items.values():
                if it["case"]:
                    by_case.setdefault(norm(it["case"]), []).append(it)
                if it["parcel"]:
                    by_parcel.setdefault(norm(it["parcel"]), []).append(it)
            matched = 0
            for r in mine:
                m = re.search(r"RealAuction item id (\d+)", r.get("notes") or "")
                it = items.get(m.group(1)) if m else None
                if it is None:
                    c = by_case.get(norm(r.get("case_no")), [])
                    it = c[0] if len(c) == 1 else None
                if it is None:
                    pp = by_parcel.get(norm(r.get("parcel_id")), [])
                    it = pp[0] if len(pp) == 1 else None
                if it is None:
                    continue
                matched += 1
                st = classify(it.get("status_text"))
                if st:
                    results[r["listing_id"]] = (st, money(it.get("amount")), it.get("sold_to") or None)
            log(f"{slug} {day}: {len(items)} platform items, {matched}/{len(mine)} listings matched")
    for n in notes:
        log("NOTE " + n)
    summary["notes"] = notes
    if fetch_failed:
        return finish("aborted: RealAuction results could not be read for " + ", ".join(fetch_failed), 1)

    # ---- compute changes (only allowed fields, only today/yesterday listings)
    changes = []
    for lid, (new, amt, buyer) in results.items():
        p = pub_rows[lid]
        cur = p.get("status")
        if new not in RESULT:
            continue
        upd = {}
        if new != cur:
            allowed = (cur == "upcoming") or (cur == "sold" and new in ("redeemed", "cancelled"))
            if not allowed:
                notes.append(f"{lid}: published {cur}, result {new}; not changed (needs review)")
                continue
            upd["status"] = new
        final = upd.get("status", cur)
        if final == "sold":
            if amt is None:
                if "status" in upd:
                    notes.append(f"{lid}: sold but no amount; not changed")
                    continue
            else:
                if (round(p["winning_bid"], 2) if p.get("winning_bid") is not None else None) != amt:
                    upd["winning_bid"] = amt
                if buyer and p.get("buyer_type") != buyer:
                    upd["buyer_type"] = buyer
        elif "status" in upd and cur == "sold":
            # sold -> redeemed/cancelled (e.g. Redeemed After Sale): clear the sale price
            if p.get("winning_bid") is not None:
                upd["winning_bid"] = None
            if p.get("buyer_type") is not None:
                upd["buyer_type"] = None
        if upd:
            changes.append((lid, p["county_slug"], cur, upd))

    per = {}
    for lid, slug, cur, upd in changes:
        per[slug] = per.get(slug, 0) + 1
        log(f"  change {lid}: {cur} -> " + ", ".join(f"{k}={v}" for k, v in upd.items()))
    summary["changes_per_county"] = per
    summary["changes"] = len(changes)
    log(f"{len(changes)} listing(s) with sale-day changes")

    if len(changes) > args.max_changes:
        return finish(f"aborted: {len(changes)} changes exceeds limit {args.max_changes}", 1)

    # apply to copies
    new_rows = json.loads(json.dumps(pub_rows))
    for lid, slug, cur, upd in changes:
        new_rows[lid].update(upd)

    sys.path.insert(0, str(ROOT / "scripts"))
    import convert_listings  # noqa: E402
    counties = counties_doc["counties"]
    before_next = {c["slug"]: c.get("next_sale_date") for c in counties}
    convert_listings.fix_next_sale_dates(counties, list(new_rows.values()))
    next_changes = {s: (before_next[s], c.get("next_sale_date")) for c in counties for s in [c["slug"]]
                    if before_next[s] != c.get("next_sale_date")}
    # derived open counts shown in the members app: 90-day open = sum of event active_count (refreshed above),
    # next-30-day open = open listings with today <= sale_date <= today + 30
    d30 = (today + dt.timedelta(days=30)).isoformat()
    count_changes = {}
    for c in counties:
        slug = c["slug"]
        ev = c.get("upcoming_sales_90d")
        if isinstance(ev, list) and c.get("upcoming_active_listings_90d") is not None:
            n90 = sum(int(e.get("active_count") or 0) for e in ev if isinstance(e, dict))
            if n90 != c.get("upcoming_active_listings_90d"):
                count_changes.setdefault(slug, {})["upcoming_active_listings_90d"] = [c.get("upcoming_active_listings_90d"), n90]
                c["upcoming_active_listings_90d"] = n90
        if c.get("active_listings_next_30d") is not None:
            n30 = sum(1 for r in new_rows.values() if r.get("county_slug") == slug and r.get("status") == "upcoming"
                      and r.get("sale_date") and today.isoformat() <= r["sale_date"] <= d30)
            if n30 != c.get("active_listings_next_30d"):
                count_changes.setdefault(slug, {})["active_listings_next_30d"] = [c.get("active_listings_next_30d"), n30]
                c["active_listings_next_30d"] = n30
    summary["next_sale_changes"] = {s: list(v) for s, v in next_changes.items()}
    summary["open_count_changes"] = count_changes
    if count_changes:
        log("open-count updates: " + json.dumps(count_changes))

    if not changes and not next_changes and not count_changes:
        return finish("no change", 0)

    # ---- stage the new data files in a scratch folder and verify them before touching data/
    stage = RUNS / ("stage_dry" if args.dry_run else "stage")
    if stage.exists():
        shutil.rmtree(stage)
    shutil.copytree(pub, stage)
    changed_slugs = {slug for _, slug, _, _ in changes} | set(next_changes) | set(count_changes)
    for slug in sorted(changed_slugs):
        f = stage / "by_county" / f"{slug}.json"
        if not f.exists():
            return finish(f"aborted: published by_county/{slug}.json missing", 1)
        d = json.loads(f.read_text(encoding="utf-8"))
        d["listings"] = [new_rows[r["listing_id"]] for r in d["listings"]]
        c = next((c for c in counties if c["slug"] == slug), None)
        if c is not None and "county" in d:
            d["county"] = c
        f.write_text(json.dumps(d, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    a = json.loads((stage / "auctions.json").read_text(encoding="utf-8"))
    by_change = {lid: upd for lid, _, _, upd in changes}
    new_a = []
    for r in a["listings"]:
        upd = by_change.get(r["listing_id"])
        if upd:
            r = dict(r)
            if "status" in upd:
                r["status"] = upd["status"]
            if r.get("status") == "sold":
                for f_ in ("winning_bid", "buyer_type"):
                    if f_ in upd:
                        r[f_] = upd[f_]
            else:
                # auctions.json omits winning_bid / buyer_type on listings that are not sold
                r.pop("winning_bid", None)
                r.pop("buyer_type", None)
        new_a.append(r)
    a["listings"] = new_a
    sc = {}
    for r in a["listings"]:
        sc[r["status"]] = sc.get(r["status"], 0) + 1
    a["status_counts"] = sc
    (stage / "auctions.json").write_text(json.dumps(a, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    (stage / "counties.json").write_text(json.dumps(counties_doc, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    if (stage / "buyer_stats.json").exists():
        prev_bs = json.loads((stage / "buyer_stats.json").read_text(encoding="utf-8"))
        staged_rows = []
        for f in sorted((stage / "by_county").glob("*.json")):
            if f.name != "index.json":
                staged_rows += json.loads(f.read_text(encoding="utf-8")).get("listings", [])
        (stage / "buyer_stats.json").write_text(
            json.dumps(buyer_stats_from_rows(staged_rows, prev_bs), ensure_ascii=False, indent=1) + "\n", encoding="utf-8")

    problem = verify_stage(pub, stage, set(by_change), n_before)
    if problem:
        return finish("aborted: " + problem, 1)
    staged_changed = sorted(str(p.relative_to(stage)) for p in stage.rglob("*.json")
                            if not (pub / p.relative_to(stage)).exists() or (pub / p.relative_to(stage)).read_bytes() != p.read_bytes())
    summary["data_files_changed"] = staged_changed
    log("data files that would change: " + ", ".join(staged_changed))

    if args.dry_run:
        return finish("dry run: changes found, nothing written", 0)

    # ---- apply: reset data/ to published, then copy staged files
    tracked_before = tracked_state()
    for q in DATA.rglob("*.json"):
        if not (pub / q.relative_to(DATA)).exists():
            q.unlink()
    for q in pub.rglob("*.json"):
        t = DATA / q.relative_to(pub)
        t.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(q, t)
    for rel in staged_changed:
        shutil.copy2(stage / rel, DATA / rel)

    def restore_local():
        for q in pub.rglob("*.json"):
            shutil.copy2(q, DATA / q.relative_to(pub))
        for f, h in tracked_before.items():
            if (ROOT / f).exists() and hashlib.sha256((ROOT / f).read_bytes()).hexdigest() != h:
                git("checkout", "--", f, check=False)

    rc = subprocess.call([sys.executable, str(ROOT / "scripts" / "build_public_pages.py")], cwd=ROOT)
    if rc != 0:
        restore_local()
        return finish("aborted: public pages build failed", 1)
    tracked_after = tracked_state()
    changed_tracked = sorted(f for f in set(tracked_before) | set(tracked_after) if tracked_before.get(f) != tracked_after.get(f))
    allowed_pages = {"index.html", "sitemap.xml", "scripts/sitemap_state.json", "khu-vuc/index.html"} | {
        f"khu-vuc/{sl}.html" for sl in changed_slugs}
    date_stamp_only = []
    unexpected = []
    for f in changed_tracked:
        if f in allowed_pages:
            continue
        if is_date_stamp_only_county_diff(f):
            date_stamp_only.append(f)
            continue
        unexpected.append(f)
    summary["public_files_changed"] = changed_tracked
    if date_stamp_only:
        note = "allowed date-stamp-only county pages: " + ", ".join(date_stamp_only)
        summary.setdefault("notes", []).append(note)
        log(note)
    if unexpected:
        restore_local()
        return finish("aborted: public build changed files outside the sale-day scope: " + ", ".join(unexpected), 1)

    up = subprocess.run([sys.executable, str(ROOT / "scripts" / "upload_data.py")], cwd=ROOT, text=True, capture_output=True)
    log(up.stdout.strip().splitlines()[-1] if up.stdout.strip() else up.stderr.strip())
    if up.returncode != 0:
        restore_local()
        return finish("aborted: Storage upload failed (public pages not pushed)", 1)
    summary["upload"] = "ok"

    if changed_tracked:
        git("add", "--", *changed_tracked)
        git("commit", "-q", "-m", f"Sale-day results {today.isoformat()}: {len(changes)} listing change(s)"
            + (", next sale " + ", ".join(sorted(next_changes)) if next_changes else ""))
        pr = git("pull", "--rebase", "-q", "origin", "main", check=False)
        if pr.returncode != 0:
            git("rebase", "--abort", check=False)
            return finish("published to Storage, but git pull --rebase failed; public pages not pushed", 1)
        ps = git("push", "-q", "origin", "main", check=False)
        if ps.returncode != 0:
            return finish("published to Storage, but git push failed; public pages not live", 1)
        summary["commit"] = git("rev-parse", "--short", "HEAD").stdout.strip()
    else:
        summary["commit"] = "no change (members data only)"

    bad = check_zero_bytes()
    pages = ["index.html", "khu-vuc/index.html"] + [f"khu-vuc/{sl}.html" for sl in sorted(changed_slugs)]
    pages = [q for q in pages if (ROOT / q).exists()]
    live_bad = live_check(pages) if changed_tracked else []
    storage_bad = verify_storage(stage)
    summary["storage_check"] = "pass" if not storage_bad else "fail: " + ", ".join(storage_bad[:10])
    summary["live_check"] = "pass" if not bad and not live_bad and not storage_bad else f"fail: 0-byte={bad} live={live_bad} storage={storage_bad[:5]}"
    return finish("published", 0 if summary["live_check"] == "pass" else 1)



def is_date_stamp_only_county_diff(rel_path: str) -> bool:
    """True only when a non-index county page differs solely by the checked-date stamp.

    The known stamp line is the "Kiểm tra lần cuối" note:
      <time datetime="YYYY-MM-DD" data-fmt="short">DD/MM/YYYY</time>
    Both dates must be valid and must name the same day. Any other edit, or an
    unmatched addition/deletion, returns False.
    """
    if not re.fullmatch(r"khu-vuc/(?!index\.html$)[a-z0-9-]+\.html", rel_path):
        return False
    diff = git("diff", "-U0", "--", rel_path, check=False)
    if diff.returncode != 0:
        return False
    removed, added = [], []
    for line in diff.stdout.splitlines():
        if line.startswith("---") or line.startswith("+++"):
            continue
        if line.startswith("-"):
            removed.append(line[1:])
        elif line.startswith("+"):
            added.append(line[1:])
    if not removed or len(removed) != len(added):
        return False
    stamp = re.compile(
        r'^(?P<pre>\s*<p class="muted pc-note"><span data-en="Checked:">Kiểm tra lần cuối:</span> <time datetime=")'
        r'(?P<iso>\d{4}-\d{2}-\d{2})'
        r'(?P<mid>" data-fmt="short">)'
        r'(?P<dmy>\d{2}/\d{2}/\d{4})'
        r'(?P<post></time>\..*)$'
    )

    def normalize(line: str):
        m = stamp.match(line)
        if not m:
            return None
        iso, dmy = m.group("iso"), m.group("dmy")
        try:
            parsed = dt.date.fromisoformat(iso)
        except ValueError:
            return None
        if dmy != parsed.strftime("%d/%m/%Y"):
            return None
        return m.group("pre") + "<ISO>" + m.group("mid") + "<DMY>" + m.group("post")

    for before, after in zip(removed, added):
        nb, na = normalize(before), normalize(after)
        if nb is None or na is None or nb != na:
            return False
    return True


def verify_stage(pub: Path, stage: Path, changed_ids: set, n_before: int):
    pa = {r["listing_id"]: r for r in json.loads((pub / "auctions.json").read_text(encoding="utf-8"))["listings"]}
    sa = {r["listing_id"]: r for r in json.loads((stage / "auctions.json").read_text(encoding="utf-8"))["listings"]}
    if set(pa) != set(sa) or len(sa) != n_before:
        return "listing count/ids changed"
    for k, r in sa.items():
        o = pa[k]
        diff = [f for f in set(o) | set(r) if (f in o) != (f in r) or o.get(f) != r.get(f)]
        if k not in changed_ids and diff:
            return f"unexpected change on unchanged listing {k}: {diff}"
        bad = [f for f in diff if f not in ("status", "winning_bid", "buyer_type")]
        if bad:
            return f"unexpected field change {bad} on {k}"
    pb, sb = load_published_rows(pub), load_published_rows(stage)
    if set(pb) != set(sb):
        return "by_county listing ids changed"
    for k, r in sb.items():
        o = pb[k]
        diff = [f for f in set(o) | set(r) if (f in o) != (f in r) or o.get(f) != r.get(f)]
        if k not in changed_ids and diff:
            return f"unexpected by_county change on unchanged listing {k}: {diff}"
        bad = [f for f in diff if f not in ("status", "winning_bid", "buyer_type")]
        if bad:
            return f"unexpected by_county field change {bad} on {k}"
        if k in sa and (r.get("status") != sa[k].get("status") or r.get("winning_bid") != sa[k].get("winning_bid")
                        or r.get("buyer_type") != sa[k].get("buyer_type")):
            return f"auctions.json and by_county disagree on {k}"
    for name in ("short_sales.json", "tax_certificates.json"):
        if (pub / name).exists() and (pub / name).read_bytes() != (stage / name).read_bytes():
            return f"{name} changed"
    return None


def verify_storage(stage: Path):
    bad = []
    try:
        k = _key()
        for q in sorted(stage.rglob("*.json")):
            rel = str(q.relative_to(stage))
            if storage_get(k, rel) != q.read_bytes():
                bad.append(rel)
    except Exception as exc:  # noqa: BLE001
        bad.append(f"storage read failed: {exc}")
    return bad


if __name__ == "__main__":
    sys.exit(main())
