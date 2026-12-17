#!/usr/bin/env python3
"""Sale-day results refresh for batdongsanusa.com.

Refreshes ONLY the results of tax deed sales held on one day (default: today, ET) for the counties that hold a
sale that day: status (sold / redeemed / cancelled) and, for sold items, the winning amount and buyer type.
It never adds or removes listings and never changes any other field.

How it works
  1. Reads the Researcher listings (/workspace/tax-deed-data/master_listings.json, read-only) and picks the
     counties that have listings with sale_date = the day.
  2. For each such county on a RealAuction site (<county>.realtaxdeed.com / <county>.realforeclose.com) it loads
     the public auction preview page for that date and the JSON the page itself loads
     (index.cfm?zaction=AUCTION&Zmethod=UPDATE&FNC=LOAD / FNC=UPDATE), paging through all items. No browser and
     no login are needed.
  3. Matches platform items to our listings by the RealAuction item id stored in notes, then by case number,
     then by parcel id. Only listings dated that day in that county are considered.
  4. Writes results to data-overrides/status_overrides.json (the build applies it; see convert_listings.py).
     An entry is removed again once the Researcher source shows the same result. Existing entries for other
     days are kept while still needed.
  5. Unless --dry-run: runs scripts/rebuild_local.py (builds + uploads members data to Supabase Storage),
     then commits the changed site files and pushes to origin main (GitHub Pages).

Usage
  python3 scripts/sale_day_refresh.py --dry-run            # today, report only, writes nothing
  python3 scripts/sale_day_refresh.py                     # today, apply + rebuild/upload + commit + push
  python3 scripts/sale_day_refresh.py --date 2026-12-17 --dry-run
  options: --no-publish (write overrides and rebuild locally with --no-upload, no commit/push),
           --counties polk,hillsborough (limit), --force (run even if nothing changed)

Publishing: a normal run uploads, commits and pushes. Only schedule it if Erik has approved automatic
sale-day publishing; otherwise run with --dry-run / --no-publish and publish after approval.
"""
from __future__ import annotations

import argparse
import datetime as dt
import html
import http.cookiejar
import json
import re
import subprocess
import sys
import time
import urllib.request
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parent.parent
SOURCE = Path("/workspace/tax-deed-data/master_listings.json")
OVERRIDES = ROOT / "data-overrides" / "status_overrides.json"
ET = ZoneInfo("America/New_York")
UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36"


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
    """Return {aid: {aid, case, cert, parcel, status_text, amount, sold_to, area}} for one auction date."""
    op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
    op.addheaders = [("User-Agent", UA)]
    date_s = day.strftime("%m/%d/%Y")
    prev = f"{base}/index.cfm?zaction=AUCTION&Zmethod=PREVIEW&AUCTIONDATE={date_s}"
    page = op.open(prev, timeout=60).read().decode("utf-8", "replace")
    if "Auct_Area" not in page:
        raise RuntimeError("auction preview page not recognised (layout changed or blocked)")
    m = re.search(r'id="ALB"[^>]*>([^<]*)<', page)
    alb = {x.strip() for x in (m.group(1).split(",") if m else []) if x.strip()}
    items: dict = {}
    stats: dict = {}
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

                items[aid] = {"aid": aid, "area": area, "case": field("Case #:"), "cert": field("Certificate #:"),
                              "parcel": field("Parcel ID:")}
            rlist = d.get("rlist", "") or ""
            pageinfo = None
            if rlist:
                u = (f"{base}/index.cfm?zaction=AUCTION&ZMETHOD=UPDATE&FNC=UPDATE&ref={rlist}"
                     f"&tx={int(time.time() * 1000)}")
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
    return None  # active / waiting / running / unknown -> leave as is


def money(s: str):
    s = re.sub(r"[^\d.]", "", s or "")
    try:
        return f"{float(s):.2f}" if s else None
    except ValueError:
        return None


def fmt_money(amt: str) -> str:
    return "$" + format(float(amt), ",.2f")


def norm(s: str) -> str:
    return re.sub(r"[^a-z0-9]", "", (s or "").lower())


def load_overrides() -> dict:
    if OVERRIDES.exists():
        return json.loads(OVERRIDES.read_text(encoding="utf-8"))
    return {"_comment": "Sale-day status overrides applied by scripts/convert_listings.py.", "overrides": {}}


def source_status(row: dict) -> str:
    return str(row.get("status") or "").strip().lower()


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--date", help="sale day YYYY-MM-DD (default: today ET)")
    ap.add_argument("--dry-run", action="store_true", help="report only; write nothing, no rebuild/upload/commit/push")
    ap.add_argument("--no-publish", action="store_true", help="write overrides and rebuild with --no-upload; no commit/push")
    ap.add_argument("--counties", help="comma-separated county slugs to limit to")
    ap.add_argument("--force", action="store_true", help="rebuild/publish even when no result changed")
    args = ap.parse_args()

    day = dt.date.fromisoformat(args.date) if args.date else dt.datetime.now(ET).date()
    day_s = day.isoformat()
    rows = json.loads(SOURCE.read_text(encoding="utf-8"))
    todays = [r for r in rows if r.get("sale_date") == day_s and r.get("status") != "lands_available"]
    counties = sorted({r["county_slug"] for r in todays})
    if args.counties:
        want = {c.strip().lower() for c in args.counties.split(",") if c.strip()}
        counties = [c for c in counties if c in want]
    print(f"[sale-day] {day_s}: {len(counties)} county(ies) with a sale: {', '.join(counties) or '-'}")

    ov_doc = load_overrides()
    overrides = dict(ov_doc.get("overrides", {}))
    by_id = {r["listing_id"]: r for r in rows}
    changes, problems, pending = [], [], []

    for slug in counties:
        mine = [r for r in todays if r["county_slug"] == slug]
        base = None
        for r in mine:
            m = re.match(r"(https://[^/]*(?:realtaxdeed|realforeclose)\.com)/", r.get("auction_link") or "")
            if m:
                base = m.group(1)
                break
        if not base:
            problems.append(f"{slug}: no RealAuction site for this sale; needs a manual/Researcher check")
            continue
        try:
            items = fetch_sale(base, day)
        except Exception as exc:  # noqa: BLE001
            problems.append(f"{slug}: fetch failed: {exc}")
            continue
        idx_aid, idx_case, idx_parcel = {}, {}, {}
        for it in items.values():
            idx_aid[it["aid"]] = it
            if it["case"]:
                idx_case.setdefault(norm(it["case"]), []).append(it)
            if it["parcel"]:
                idx_parcel.setdefault(norm(it["parcel"]), []).append(it)
        matched = 0
        for r in mine:
            lid = r["listing_id"]
            m = re.search(r"RealAuction item id (\d+)", r.get("notes") or "")
            it = idx_aid.get(m.group(1)) if m else None
            if it is None:
                c = idx_case.get(norm(r.get("case_no") or ""), [])
                it = c[0] if len(c) == 1 else None
            if it is None:
                p = idx_parcel.get(norm(r.get("parcel_id") or ""), [])
                it = p[0] if len(p) == 1 else None
            if it is None:
                if r.get("status") == "active":
                    problems.append(f"{lid}: open listing not found on the platform page")
                continue
            matched += 1
            new = classify(it["status_text"])
            cur_src = source_status(r)
            cur = overrides[lid].get("status", cur_src) if lid in overrides else cur_src
            cur = "active" if cur == "upcoming" else cur
            if new is None:
                if cur == "active":
                    pending.append(lid)
                continue
            if new == cur:
                continue
            if cur != "active":
                problems.append(f"{lid}: site has {cur}, platform shows {new} ({it['status_text']}); not changed")
                continue
            entry = {"expected_source_status": cur_src, "status": new, "site_status": new,
                     "verified": f"{base.split('//')[1]} auction {day.strftime('%m/%d/%Y')}: {it['status_text']}",
                     "sale_date": day_s, "set_by": "scripts/sale_day_refresh.py",
                     "set_at": dt.datetime.now(ET).isoformat(timespec="seconds")}
            amt = money(it["amount"]) if new == "sold" else None
            if new == "sold":
                if not amt:
                    problems.append(f"{lid}: sold but no amount on platform; not changed")
                    continue
                entry["sold_amount"] = amt
                if it["sold_to"]:
                    entry["buyer_type"] = it["sold_to"]
                entry["verified"] += ", Amount " + fmt_money(amt) + (f", {it['sold_to']}" if it["sold_to"] else "")
            overrides[lid] = entry
            changes.append((lid, cur, new, amt, it["sold_to"]))
        print(f"[sale-day] {slug}: {len(items)} platform items, {matched}/{len(mine)} of our listings matched")

    # Drop overrides the Researcher source has caught up with, so the file stays small.
    cleaned = []
    for lid, o in list(overrides.items()):
        src = by_id.get(lid)
        if src is None:
            continue
        st = source_status(src)
        if st == o.get("status") or st != str(o.get("expected_source_status", "active")).lower():
            cleaned.append(lid)
            if not args.dry_run:
                overrides.pop(lid)

    for lid, cur, new, amt, to in changes:
        print(f"  change {lid}: {cur} -> {new}" + (f" {fmt_money(amt)} {to}" if amt else ""))
    if pending:
        print(f"[sale-day] still open / no result yet: {len(pending)} ({', '.join(pending[:8])}{' ...' if len(pending) > 8 else ''})")
    for p in problems:
        print(f"[sale-day] NOTE {p}")
    if cleaned:
        print(f"[sale-day] overrides no longer needed (source updated): {len(cleaned)}")
    print(f"[sale-day] {len(changes)} change(s)")

    if args.dry_run:
        print("[sale-day] dry run: nothing written")
        return 0
    if not changes and not cleaned and not args.force:
        print("[sale-day] nothing to update")
        return 0

    ov_doc["overrides"] = dict(sorted(overrides.items()))
    OVERRIDES.write_text(json.dumps(ov_doc, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    cmd = [sys.executable, str(ROOT / "scripts" / "rebuild_local.py")] + (["--no-upload"] if args.no_publish else [])
    rc = subprocess.call(cmd, cwd=ROOT)
    if rc != 0:
        print(f"[sale-day] rebuild failed (exit {rc}); not committing", file=sys.stderr)
        return rc
    if args.no_publish:
        print("[sale-day] rebuilt locally (--no-publish): no upload, commit or push")
        return 0
    subprocess.check_call(["git", "add", "-A"], cwd=ROOT)
    if subprocess.call(["git", "diff", "--cached", "--quiet"], cwd=ROOT) == 0:
        print("[sale-day] no site file changes to commit")
        return 0
    msg = f"Sale-day results {day_s}: {len(changes)} status change(s)"
    subprocess.check_call(["git", "commit", "-q", "-m", msg], cwd=ROOT)
    subprocess.check_call(["git", "push", "-q", "origin", "main"], cwd=ROOT)
    head = subprocess.check_output(["git", "rev-parse", "--short", "HEAD"], cwd=ROOT, text=True).strip()
    print(f"[sale-day] published {head}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
