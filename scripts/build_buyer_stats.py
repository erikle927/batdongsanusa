#!/usr/bin/env python3
"""Build data/buyer_stats.json for the "Counties where 3rd-party bidders win the most" section on ket-qua.html.

Source: /workspace/tax-deed-data/master_listings.json (statewide tax-deed listings; buyer_type is one of
'3rd Party Bidder', 'Cert Holder' or 'not found'). Only sold listings with a recorded buyer type are counted.

For every county: third_party, cert_holder, known (= third_party + cert_holder) and third_party_pct
(= third_party / known, one decimal).  The dataset window is the min/max sale_date of the counted rows, and
as_of is the newest `last_updated` in the source.  Nothing is hardcoded: everything is derived from the file.

The script never fails the rebuild: if the source is missing or unreadable it leaves the previous
data/buyer_stats.json in place (or writes an empty counties list when there is none). `generated_at` only
changes when the content changes, so rebuilds that find nothing new leave the file byte-identical.

Usage: python3 scripts/build_buyer_stats.py
"""
import collections
import datetime as dt
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = Path("/workspace/tax-deed-data/master_listings.json")
OUT = ROOT / "data" / "buyer_stats.json"

THIRD = "3rd Party Bidder"
CERT = "Cert Holder"
SITE_SLUGS = {"pinellas", "hillsborough", "pasco", "sarasota", "hernando"}


def log(*a):
    print("[buyer-stats]", *a, flush=True)


def iso_date(v):
    if not isinstance(v, str) or len(v) < 10:
        return None
    s = v[:10]
    try:
        dt.date.fromisoformat(s)
    except ValueError:
        return None
    return s


def build():
    raw = json.loads(SRC.read_text(encoding="utf-8"))
    rows = raw if isinstance(raw, list) else (raw.get("listings") or raw.get("data") or [])
    if not rows:
        raise RuntimeError("no listings in source")
    bts = collections.Counter((r.get("buyer_type") or "").strip() for r in rows if isinstance(r, dict) and r.get("status") == "sold")
    unknown_bt = {k: v for k, v in bts.items() if k not in (THIRD, CERT, "not found", "")}
    if unknown_bt:
        log("note: other buyer_type values among sold rows (not counted):", unknown_bt)
    agg = collections.OrderedDict()
    counted_dates, updated, sold_total = [], [], 0
    for r in rows:
        if not isinstance(r, dict):
            continue
        if r.get("status") == "sold":
            sold_total += 1
        bt = (r.get("buyer_type") or "").strip()
        if bt not in (THIRD, CERT) or r.get("status") != "sold":
            continue
        name = (r.get("county") or "").strip() or "Unknown"
        slug = (r.get("county_slug") or "").strip() or name.lower().replace(" ", "-")
        a = agg.setdefault(slug, {"county": name, "county_slug": slug, "third_party": 0, "cert_holder": 0})
        a["third_party" if bt == THIRD else "cert_holder"] += 1
        d = iso_date(r.get("sale_date")) or iso_date(r.get("auction_date"))
        if d:
            counted_dates.append(d)
        u = iso_date(r.get("last_updated"))
        if u:
            updated.append(u)
    counties = []
    for a in agg.values():
        known = a["third_party"] + a["cert_holder"]
        a["known"] = known
        a["third_party_pct"] = round(100.0 * a["third_party"] / known, 1) if known else None
        a["in_site"] = a["county_slug"] in SITE_SLUGS
        counties.append(a)
    counties.sort(key=lambda c: (-c["third_party"], -(c["third_party_pct"] or 0), c["county"]))
    for i, c in enumerate(counties, 1):
        c["rank"] = i
    tot3 = sum(c["third_party"] for c in counties)
    totc = sum(c["cert_holder"] for c in counties)
    doc = {
        "generated_at": None,
        "source": "master_listings.json",
        "as_of": max(updated) if updated else None,
        "sale_date_min": min(counted_dates) if counted_dates else None,
        "sale_date_max": max(counted_dates) if counted_dates else None,
        "totals": {
            "listings": len(rows),
            "sold": sold_total,
            "third_party": tot3,
            "cert_holder": totc,
            "known": tot3 + totc,
            "counties": len(counties),
        },
        "counties": counties,
    }
    prev = {}
    try:
        prev = json.loads(OUT.read_text(encoding="utf-8"))
    except Exception:
        prev = {}
    if isinstance(prev, dict) and {k: v for k, v in prev.items() if k != "generated_at"} == {k: v for k, v in doc.items() if k != "generated_at"}:
        doc["generated_at"] = prev.get("generated_at")
    else:
        doc["generated_at"] = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    OUT.write_text(json.dumps(doc, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    log(f"wrote data/buyer_stats.json: {len(counties)} counties, {tot3} 3rd-party / {totc} cert-holder wins")


if __name__ == "__main__":
    try:
        build()
    except Exception as e:  # noqa: BLE001  never fail the rebuild
        log("error, leaving previous data in place:", e)
        if not OUT.exists():
            OUT.write_text(json.dumps({"generated_at": None, "counties": []}, indent=1) + "\n", encoding="utf-8")
    sys.exit(0)
