#!/usr/bin/env python3
"""Build data/short_sales.json for ban-ngan.html from Lisa's short-sale data.

Source: /workspace/short-sales/short_sales_latest.json
        {"generated_at": ..., "listings": [{id, parcel_id, address, city, zip, county, list_price, beds, baths,
         sqft, lot_size, year_built, dom, price_cuts, just_value, est_discount_usd, est_discount_pct, hoa,
         listing_agent, brokerage, listing_url, lender_notes, photo_urls, source, date_checked, status, lat, lon}]}
If that file is missing, per-county CSVs /workspace/short-sales/<county>/*.csv are used instead.
If nothing is available (or the source is unreadable), an empty listings array is written and the page
shows a friendly "Đang cập nhật / Coming soon" state. The script never fails the rebuild.

COPYRIGHT: listing photo URLs (photo_urls, MLS photos) are NEVER copied, downloaded or written to the site.
The only images a card can show are county public-record images fetched by scripts/short_sale_images.py into
images/short-sales/<id>.jpg (appraiser building photo, else county aerial); otherwise the neutral placeholder.
"""
import csv
import collections
import datetime as dt
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

ROOT = Path(__file__).resolve().parent.parent
SRC_DIR = Path("/workspace/short-sales")
SRC_JSON = SRC_DIR / "short_sales_latest.json"
OUT = ROOT / "data" / "short_sales.json"

COUNTIES = {
    "pinellas": "Pinellas", "hillsborough": "Hillsborough", "pasco": "Pasco",
    "manatee": "Manatee", "sarasota": "Sarasota",
}
SRC_XLSX = SRC_DIR / "florida_short_sales_latest.xlsx"
KEEP = ["id", "parcel_id", "address", "city", "zip", "county", "county_slug", "list_price", "beds", "baths",
        "sqft", "lot_size", "year_built", "dom", "price_cuts", "just_value", "est_discount_usd",
        "est_discount_pct", "hoa", "listing_agent", "brokerage", "listing_url", "source", "date_checked",
        "status", "image", "image_type", "image_source"]
NUMERIC = ["list_price", "beds", "baths", "sqft", "lot_size", "year_built", "dom", "price_cuts", "just_value",
           "est_discount_usd", "est_discount_pct"]
MISSING = {"", "n/a", "na", "none", "null", "not found", "unknown", "-", "—"}


def clean_text(v):
    if v is None:
        return None
    if isinstance(v, (list, dict)):
        return None
    s = re.sub(r"\s+", " ", str(v)).strip()
    return None if s.lower() in MISSING else s


def clean_num(v):
    if v is None or isinstance(v, bool):
        return None
    if isinstance(v, (int, float)):
        return v if v == v and abs(v) != float("inf") else None
    s = str(v).strip().lower()
    if s in MISSING:
        return None
    s = s.replace("$", "").replace(",", "").replace("%", "").strip()
    try:
        f = float(s)
    except ValueError:
        return None
    return int(f) if f.is_integer() else f


# All 67 Florida counties: display names from scripts/fl_county_offices.json (any county a future batch adds works).
def _fl_counties():
    try:
        rows = json.loads((Path(__file__).resolve().parent / "fl_county_offices.json").read_text(encoding="utf-8"))["counties"]
        return {c["slug"]: c["county"] for c in rows}
    except Exception:  # noqa: BLE001
        return dict(COUNTIES)


FL_COUNTIES = _fl_counties()


def county_slug(v):
    s = (clean_text(v) or "").lower().replace("saint ", "st ")
    s = re.sub(r"\bcounty\b", "", s)
    s = re.sub(r"[^a-z0-9]+", "-", s).strip("-")
    if s == "dade":
        s = "miami-dade"
    return s


def safe_listing_url(v):
    s = clean_text(v)
    if s and re.match(r"^https://", s, re.I):
        return s
    return None


def parcel_key(pid):
    return re.sub(r"[^A-Za-z0-9]", "", str(pid or "")).upper()


def load_notes():
    """data_notes per listing id. Lisa's JSON (batch 2) does not carry data_notes, but the matching xlsx
    (florida_short_sales_latest.xlsx, one sheet per county) and the per-county CSVs do. Returns (notes, source) or ({}, None).
    Only used when every current listing id is covered, so stale files are never mixed in."""
    notes = {}
    try:
        import openpyxl  # optional
        if SRC_XLSX.is_file():
            wb = openpyxl.load_workbook(SRC_XLSX, read_only=True)
            for ws in wb.worksheets:
                rows = ws.iter_rows(values_only=True)
                hdr = next(rows, None)
                if not hdr or "id" not in hdr or "data_notes" not in hdr:
                    continue
                ii, ni = list(hdr).index("id"), list(hdr).index("data_notes")
                for r in rows:
                    if r and ii < len(r) and r[ii] is not None:
                        notes[str(r[ii]).strip()] = r[ni] if ni < len(r) else None
            if notes:
                return notes, str(SRC_XLSX)
    except Exception as e:  # noqa: BLE001
        print(f"short sales: could not read data_notes from {SRC_XLSX}: {e}")
    notes = {}
    for p in sorted(SRC_DIR.glob("*/*.csv")):
        try:
            with p.open(encoding="utf-8-sig", newline="") as fh:
                for r in csv.DictReader(fh):
                    if r.get("id") and "data_notes" in r:
                        notes[str(r["id"]).strip()] = r.get("data_notes")
        except Exception:  # noqa: BLE001
            pass
    return (notes, "per-county CSVs") if notes else ({}, None)


def load_source():
    if SRC_JSON.is_file():
        try:
            doc = json.loads(SRC_JSON.read_text(encoding="utf-8"))
        except Exception as e:  # malformed file: keep the site working
            print(f"short sales: could not read {SRC_JSON}: {e}")
            return None, None, "unreadable"
        rows = doc.get("listings", []) if isinstance(doc, dict) else (doc if isinstance(doc, list) else [])
        gen = doc.get("generated_at") if isinstance(doc, dict) else None
        return rows, gen, str(SRC_JSON)
    csvs = sorted(p for p in SRC_DIR.glob("*/*.csv") if p.parent.name.lower() != "work")
    if csvs:
        rows = []
        for p in csvs:
            with p.open(encoding="utf-8-sig", newline="") as fh:
                for r in csv.DictReader(fh):
                    r.setdefault("county", p.parent.name)
                    if not r.get("county"):
                        r["county"] = p.parent.name
                    rows.append(r)
        return rows, None, ", ".join(str(p) for p in csvs)
    return None, None, None


def https_ok(url):
    """True if an https URL responds with a status < 400 (HEAD, then GET). Never raises."""
    import urllib.request
    import ssl
    for method in ("HEAD", "GET"):
        try:
            req = urllib.request.Request(url, method=method, headers={"User-Agent": "Mozilla/5.0"})
            with urllib.request.urlopen(req, timeout=10, context=ssl.create_default_context()) as resp:
                return resp.status < 400
        except Exception as e:
            code = getattr(e, "code", None)
            if code and code < 500 and method == "GET":
                return False
    return False


def main():
    rows, generated_at, src = load_source()
    issues = collections.defaultdict(list)
    jobs = []
    seen_addr = {}
    out, seen = [], set()
    dropped_photos = 0
    notes, notes_src = ({}, None)
    if rows and not any(isinstance(r, dict) and r.get("data_notes") is not None for r in rows):
        notes, notes_src = load_notes()
        ids = {str(r.get("id")).strip() for r in rows if isinstance(r, dict) and r.get("id")}
        if notes and not ids <= set(notes):
            print(f"short sales: data_notes source {notes_src} misses {len(ids - set(notes))} ids; ignored")
            notes, notes_src = {}, None
    for i, r in enumerate(rows or []):
        if not isinstance(r, dict):
            continue
        if r.get("photo_urls"):
            dropped_photos += 1
        item = {}
        for k in KEEP:
            if k in NUMERIC:
                item[k] = clean_num(r.get(k))
            else:
                item[k] = clean_text(r.get(k))
        slug = county_slug(r.get("county"))
        item["county_slug"] = slug or None
        item["county"] = FL_COUNTIES.get(slug) or COUNTIES.get(slug) or clean_text(r.get("county"))
        if slug and slug not in FL_COUNTIES:
            issues["unknown_county"].append(f"{item['id']}: {r.get('county')}")
        item["listing_url"] = safe_listing_url(r.get("listing_url"))
        if not item["id"]:
            item["id"] = f"ss-{slug or 'x'}-{parcel_key(item['parcel_id']) or i}"
        if item["id"] in seen:
            issues["duplicate_id_skipped"].append(item["id"])
            continue
        seen.add(item["id"])
        # status: normalize; unknown/blank -> unverified
        st = (item["status"] or "").strip().lower()
        if st not in ("active", "pending", "unverified"):
            if st:
                issues["unknown_status_set_unverified"].append(f"{item['id']}: {st}")
            st = "unverified"
        item["status"] = st
        # http:// listing link: upgrade to https:// only if the https version answers (< 400); otherwise no link
        raw_url = clean_text(r.get("listing_url"))
        if raw_url and not item["listing_url"]:
            if re.match(r"^http://", raw_url, re.I):
                https = "https://" + raw_url[7:]
                if https_ok(https):
                    item["listing_url"] = https
                    issues["http_url_upgraded_to_https"].append(f"{item['id']}: {https}")
                else:
                    issues["non_https_url_dropped"].append(f"{item['id']}: {raw_url}")
            else:
                issues["invalid_url_dropped"].append(f"{item['id']}: {raw_url}")
        # brokerage split by a stray comma, e.g. agent "SERRALLES GROUP", brokerage "INC"
        br = (item["brokerage"] or "").strip()
        if br.upper().rstrip(".") in ("INC", "LLC", "PA", "PLLC", "CORP") and item["listing_agent"]:
            item["listing_agent"] = f"{item['listing_agent']}, {br}"
            item["brokerage"] = None
            issues["brokerage_suffix_merged_into_agent"].append(item["id"])
        if item["list_price"] is None or item["list_price"] <= 0:
            issues["missing_or_zero_list_price"].append(item["id"])
        if not item["address"]:
            issues["missing_address"].append(item["id"])
        ak = re.sub(r"[^a-z0-9]", "", f"{item['address'] or ''}{item['zip'] or ''}".lower())
        if ak:
            if ak in seen_addr:
                issues["duplicate_address"].append(f"{item['id']} = {seen_addr[ak]}")
            else:
                seen_addr[ak] = item["id"]
        for k in ("beds", "baths", "sqft", "lot_size", "year_built", "just_value"):
            if item[k] is not None and item[k] <= 0:
                item[k] = None
                issues["zero_treated_as_missing"].append(f"{item['id']}: {k}")
        # "Check PA match" in data_notes: the county value may belong to the wrong parcel -> discount is uncertain
        dn = r.get("data_notes") if r.get("data_notes") is not None else notes.get(str(item["id"]).strip())
        item["pa_check"] = bool(dn and "check pa match" in str(dn).lower())
        # public-record image jobs (fetched after the loop; lat/lon are used only to centre the county aerial)
        item["image"] = item["image_type"] = item["image_source"] = None
        jobs.append({"id": item["id"], "county_slug": item["county_slug"], "parcel_id": item["parcel_id"],
                     "lat": clean_num(r.get("lat")), "lon": clean_num(r.get("lon")),
                     "address": item["address"], "city": item["city"], "zip": item["zip"]})
        # never carry photo_urls / photos / image_urls
        out.append(item)
    try:
        import short_sale_images
        got = short_sale_images.run(jobs)
    except Exception as e:  # never break the rebuild because of images
        print(f"short sales: image step skipped: {e}")
        got = {}
    for x in out:
        g = got.get(x["id"])
        if g:
            x["image"], x["image_type"], x["image_source"] = g
        if not x.get("pa_check"):
            x.pop("pa_check", None)
    n_check = sum(1 for x in out if x.get("pa_check"))
    print(f"short sales: data_notes from {'JSON' if not notes_src else notes_src}; 'Check PA match' listings: {n_check}")
    doc = {
        "generated_at": generated_at,
        
        "source_file": src,
        "listing_count": len(out),
        "counties": sorted({x["county_slug"] for x in out if x["county_slug"]}),
        "listings": out,
        "issues": dict(issues),
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(doc, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    with_img = sum(1 for x in out if x["image"])
    print(f"short sales: {len(out)} listings from {src or 'no source (empty)'} -> {OUT.relative_to(ROOT)}; "
          f"public-record images: {with_img}; listing photo_urls dropped: {dropped_photos}")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as e:
        print(f"short sales: unexpected error, writing empty file: {e}")
        OUT.write_text(json.dumps({"generated_at": None, "listing_count": 0, "counties": [], "listings": []}) + "\n")
        sys.exit(0)
