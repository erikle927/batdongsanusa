#!/usr/bin/env python3
"""Convert Researcher tax-deed CSV/XLSX/JSON into site data files.

Prefers the statewide website fields (listing_id, auction_date, site_status,
sold_amount, buyer_type, city, zip, lat/lon, data_quality_tier, coverage_tier)
over note-parsing. Treats the string "not found" as missing.

Default sources (first existing path wins):
  listings: /workspace/tax-deed-data/master_listings.json
  counties: /workspace/tax-deed-data/counties.json

Usage:
  python3 scripts/convert_listings.py
  python3 scripts/convert_listings.py --listings PATH --counties PATH --outdir data
"""

from __future__ import annotations

import argparse
import csv
import io
import json
import re
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

ET = ZoneInfo("America/New_York")
UNKNOWN = "not found"

LISTING_CANDIDATES = [
    Path("/workspace/tax-deed-data/master_listings.json"),
    Path("/home/box/agent-data/tax-deeds/master_listings.json"),
    Path("/workspace/fl-tax-deeds/master_listings.json"),
]
COUNTY_CANDIDATES = [
    Path("/workspace/tax-deed-data/counties.json"),
    Path("/workspace/tax-deed-data/counties.csv"),
    Path("/home/box/agent-data/tax-deeds/counties.csv"),
]
DELIVERABLE_CSVS = [
    Path("/workspace/deliverables/county-lists/hillsborough-tax-deeds.csv"),
    Path("/workspace/deliverables/county-lists/pinellas-tax-deeds.csv"),
]

# Official 67 Florida counties. Slugs follow the Researcher schema
# (miami-dade, st-lucie, palm-beach, santa-rosa, desoto).
FL_COUNTIES = [
    ("Alachua", "alachua", "12001"),
    ("Baker", "baker", "12003"),
    ("Bay", "bay", "12005"),
    ("Bradford", "bradford", "12007"),
    ("Brevard", "brevard", "12009"),
    ("Broward", "broward", "12011"),
    ("Calhoun", "calhoun", "12013"),
    ("Charlotte", "charlotte", "12015"),
    ("Citrus", "citrus", "12017"),
    ("Clay", "clay", "12019"),
    ("Collier", "collier", "12021"),
    ("Columbia", "columbia", "12023"),
    ("DeSoto", "desoto", "12027"),
    ("Dixie", "dixie", "12029"),
    ("Duval", "duval", "12031"),
    ("Escambia", "escambia", "12033"),
    ("Flagler", "flagler", "12035"),
    ("Franklin", "franklin", "12037"),
    ("Gadsden", "gadsden", "12039"),
    ("Gilchrist", "gilchrist", "12041"),
    ("Glades", "glades", "12043"),
    ("Gulf", "gulf", "12045"),
    ("Hamilton", "hamilton", "12047"),
    ("Hardee", "hardee", "12049"),
    ("Hendry", "hendry", "12051"),
    ("Hernando", "hernando", "12053"),
    ("Highlands", "highlands", "12055"),
    ("Hillsborough", "hillsborough", "12057"),
    ("Holmes", "holmes", "12059"),
    ("Indian River", "indian-river", "12061"),
    ("Jackson", "jackson", "12063"),
    ("Jefferson", "jefferson", "12065"),
    ("Lafayette", "lafayette", "12067"),
    ("Lake", "lake", "12069"),
    ("Lee", "lee", "12071"),
    ("Leon", "leon", "12073"),
    ("Levy", "levy", "12075"),
    ("Liberty", "liberty", "12077"),
    ("Madison", "madison", "12079"),
    ("Manatee", "manatee", "12081"),
    ("Marion", "marion", "12083"),
    ("Martin", "martin", "12085"),
    ("Miami-Dade", "miami-dade", "12086"),
    ("Monroe", "monroe", "12087"),
    ("Nassau", "nassau", "12089"),
    ("Okaloosa", "okaloosa", "12091"),
    ("Okeechobee", "okeechobee", "12093"),
    ("Orange", "orange", "12095"),
    ("Osceola", "osceola", "12097"),
    ("Palm Beach", "palm-beach", "12099"),
    ("Pasco", "pasco", "12101"),
    ("Pinellas", "pinellas", "12103"),
    ("Polk", "polk", "12105"),
    ("Putnam", "putnam", "12107"),
    ("St. Johns", "st-johns", "12109"),
    ("St. Lucie", "st-lucie", "12111"),
    ("Santa Rosa", "santa-rosa", "12113"),
    ("Sarasota", "sarasota", "12115"),
    ("Seminole", "seminole", "12117"),
    ("Sumter", "sumter", "12119"),
    ("Suwannee", "suwannee", "12121"),
    ("Taylor", "taylor", "12123"),
    ("Union", "union", "12125"),
    ("Volusia", "volusia", "12127"),
    ("Wakulla", "wakulla", "12129"),
    ("Walton", "walton", "12131"),
    ("Washington", "washington", "12133"),
]

SLUG_BY_COMPACT = {}
FIPS_BY_SLUG = {}
NAME_BY_SLUG = {}
for _n, _s, _f in FL_COUNTIES:
    SLUG_BY_COMPACT[re.sub(r"[^a-z0-9]+", "", _n.lower().replace("saint", "st"))] = _s
    SLUG_BY_COMPACT[_s.replace("-", "")] = _s
    FIPS_BY_SLUG[_s] = _f
    NAME_BY_SLUG[_s] = _n

CITY_ALIASES = {
    "St Petersburg": "St. Petersburg",
    "Saint Petersburg": "St. Petersburg",
    "St Pete Beach": "St. Pete Beach",
    "Saint Pete Beach": "St. Pete Beach",
    "Ft Myers": "Fort Myers",
    "Ft. Myers": "Fort Myers",
    "Ft Lauderdale": "Fort Lauderdale",
    "Ft. Lauderdale": "Fort Lauderdale",
}

# Slim fields shipped in auctions.json (list/calendar/home). Full rows go in by_county/.
SLIM_KEYS = [
    "listing_id", "county", "county_slug", "county_fips", "parcel_id", "address",
    "city", "zip", "auction_type", "sale_date", "sale_time", "auction_date",
    "opening_bid", "winning_bid", "buyer_type", "assessed_value", "just_value",
    "status", "property_type", "land_use", "dor_code", "acres", "beds", "baths",
    "sqft", "homestead", "case_no", "certificate_no", "case_or_certificate_no",
    "auction_platform", "auction_link", "appraiser_url", "last_checked", "last_updated",
    "lat", "lon", "data_quality_tier", "image", "image_wide", "image_type", "image_source", "google_maps_url", "is_sample",
    "city_is_unincorporated", "time_is_assumed", "coverage_note_code", "coverage_codes",
    "land_use_warning_en", "land_use_warning_vi",
]



def scrub_unknown(s):
    """Remove sentinel 'not found' from compound strings; keep other text."""
    if s is None:
        return None
    text = str(s)
    # "Case 2024-12790; Cert not found" -> "Case 2024-12790"
    text = re.sub(r"(?i)(?:[;,]\s*)?(?:cert(?:ificate)?\s+)?not found\b", "", text)
    text = re.sub(r"(?i)\bnot found\b", "—", text)
    text = re.sub(r"[;,]\s*$", "", text).strip(" ;,")
    return text or None

def is_missing(v) -> bool:
    if v is None:
        return True
    s = str(v).strip()
    return s == "" or s.lower() == UNKNOWN


def clean(v):
    return None if is_missing(v) else v


def yes_no_or_none(v):
    """Return 'yes', 'no', or None. 'not found' is None (unknown), not 'no'."""
    if is_missing(v):
        return None
    s = str(v).strip().lower()
    if s in {"yes", "y", "true", "1"}:
        return "yes"
    if s in {"no", "n", "false", "0"}:
        return "no"
    return None


def parse_coverage_codes(raw):
    """Split ';' codes; accept NAME or NAME:count (county rollups)."""
    if is_missing(raw):
        return []
    if isinstance(raw, list):
        out = []
        for item in raw:
            if isinstance(item, dict) and item.get("code"):
                out.append({"code": str(item["code"]).strip(), "count": item.get("count")})
            elif isinstance(item, str) and item.strip():
                out.extend(parse_coverage_codes(item))
        return out
    items = []
    for part in re.split(r"\s*;\s*", str(raw).strip()):
        part = part.strip()
        if not part or part.lower() == UNKNOWN:
            continue
        m = re.match(r"^([A-Za-z][A-Za-z0-9_]+)(?::(\d+))?$", part)
        if m:
            items.append({"code": m.group(1), "count": int(m.group(2)) if m.group(2) else None})
        else:
            # keep unknown tokens as a code so the UI can still label them
            items.append({"code": re.sub(r"[^A-Za-z0-9_]", "", part) or "UNKNOWN", "count": None})
    return items


def coverage_code_string(items):
    if not items:
        return None
    parts = []
    for it in items:
        parts.append(f"{it['code']}:{it['count']}" if it.get("count") else it["code"])
    return ";".join(parts)



def first_existing(paths):
    for p in paths:
        if p and Path(p).exists():
            return Path(p)
    return None


def to_float(v):
    if is_missing(v):
        return None
    s = str(v).strip().replace(",", "").replace("$", "").replace("USD", "").strip()
    try:
        return float(s)
    except ValueError:
        return None


def to_iso_date(v):
    if is_missing(v):
        return None
    s = str(v).strip()
    m = re.match(r"^(\d{4}-\d{2}-\d{2})", s)
    if m:
        return m.group(1)
    for fmt in ("%m/%d/%Y", "%m/%d/%y", "%Y/%m/%d"):
        try:
            return datetime.strptime(s, fmt).date().isoformat()
        except ValueError:
            continue
    return None


def slugify_county(name: str) -> str:
    if not name:
        return ""
    key = re.sub(r"[^a-z0-9]+", "", name.lower().replace("saint", "st"))
    if key in SLUG_BY_COMPACT:
        return SLUG_BY_COMPACT[key]
    return re.sub(r"[^a-z0-9]+", "-", name.strip().lower()).strip("-")


def title_city(name: str | None) -> str | None:
    if is_missing(name):
        return None
    raw = str(name).strip()
    # If the source already has mixed case, keep it; still normalize aliases.
    if not raw.isupper() and not raw.islower():
        return CITY_ALIASES.get(raw, raw)
    small = {"of", "the", "and", "de", "la"}
    parts = re.split(r"(\s+|-)", raw.lower())
    out = []
    first_word = True
    for p in parts:
        if p.isspace() or p == "-":
            out.append(p)
            continue
        if p in small and not first_word:
            out.append(p)
        else:
            out.append(p[:1].upper() + p[1:] if p else p)
        if p.strip():
            first_word = False
    titled = "".join(out)
    titled = re.sub(r"\bSt\b", "St.", titled)
    titled = re.sub(r"\bFt\b", "Fort", titled)
    titled = re.sub(r"\bMc([a-z])", lambda m: "Mc" + m.group(1).upper(), titled)
    return CITY_ALIASES.get(titled, titled)


def load_json_or_csv(path: Path):
    path = Path(path)
    suffix = path.suffix.lower()
    if suffix == ".json":
        data = json.loads(path.read_text(encoding="utf-8"))
        if isinstance(data, list):
            return data
        for k in ("listings", "counties", "data", "items", "rows"):
            if isinstance(data.get(k), list):
                return data[k]
        return data
    if suffix in {".csv", ".txt"}:
        with path.open(newline="", encoding="utf-8-sig") as f:
            return list(csv.DictReader(f))
    if suffix in {".xlsx", ".xls"}:
        try:
            import openpyxl
        except ImportError:
            raise SystemExit("openpyxl is required to read XLSX. pip install openpyxl")
        wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
        preferred = "listings" if "listings" in wb.sheetnames else (
            "counties" if "counties" in wb.sheetnames else wb.sheetnames[0]
        )
        sheet = wb[preferred]
        rows = list(sheet.iter_rows(values_only=True))
        if not rows:
            return []
        headers = [str(h or "").strip() for h in rows[0]]
        return [
            {headers[i]: (row[i] if i < len(row) else None) for i in range(len(headers))}
            for row in rows[1:]
        ]
    raise SystemExit(f"Unsupported file type: {path}")


def load_enrichment():
    """Optional beds/baths/sqft/homestead from earlier county-list CSVs."""
    out = {}
    for path in DELIVERABLE_CSVS:
        if not path.exists():
            continue
        with path.open(newline="", encoding="utf-8-sig") as f:
            for r in csv.DictReader(f):
                pid = (r.get("Parcel ID") or "").strip()
                if not pid:
                    continue
                rec = {}
                if r.get("City") and not is_missing(r["City"]):
                    rec["city"] = r["City"].strip()
                if r.get("ZIP") and not is_missing(r["ZIP"]):
                    rec["zip"] = str(r["ZIP"]).strip()
                if r.get("Beds") and not is_missing(r["Beds"]):
                    rec["beds"] = to_float(r["Beds"])
                if r.get("Baths") and not is_missing(r["Baths"]):
                    rec["baths"] = to_float(r["Baths"])
                if r.get("Sq Ft") and not is_missing(r["Sq Ft"]):
                    rec["sqft"] = to_float(r["Sq Ft"])
                hs = (r.get("Homestead") or "").strip()
                if hs and not is_missing(hs):
                    rec["homestead"] = hs
                if rec:
                    out[pid] = rec
                    out[pid.replace("-", "")] = rec
    return out


_IMG_OV_CACHE = {}


def load_image_overrides(site_dir: Path) -> dict:
    """data-overrides/images.json -> {key: (image, image_wide)}. Never raises: a bad file is ignored."""
    key = str(site_dir)
    if key in _IMG_OV_CACHE:
        return _IMG_OV_CACHE[key]
    out = {}
    f = Path(site_dir) / "data-overrides" / "images.json"
    try:
        raw = json.loads(f.read_text(encoding="utf-8")) if f.exists() else {}
    except Exception as exc:  # noqa: BLE001
        print(f"warning: ignoring {f}: {exc}", file=sys.stderr)
        raw = {}
    for k, v in (raw.items() if isinstance(raw, dict) else []):
        if k.startswith("_"):
            continue
        if v in (None, "", "none", False):
            out[k] = (None, None)  # explicitly hide a wrong photo
            continue
        if isinstance(v, dict):
            img = v.get("image") or v.get("url")
            wide = v.get("image_wide") or img
        else:
            img = wide = v
        if isinstance(img, str) and (img.startswith("images/") or re.match(r"(?i)^https?://", img)):
            out[k] = (img, wide if isinstance(wide, str) else img)
        else:
            print(f"warning: image override {k!r} ignored (not an http(s) URL or images/ path)", file=sys.stderr)
    _IMG_OV_CACHE[key] = out
    return out



# ---- Property image cache (repo-local JPEGs under images/parcels/) ----
# Street-view URLs from the Researcher embed a third-party Google API key and
# return 403 when the page referrer is batdongsanusa.com, so they are never
# written into site JSON or fetched. Official county / Esri https aerials are
# downloaded once (and Pinellas/Hillsborough thumbs are copied) so the live
# site does not depend on those servers.
IMAGE_MAX_PX = 800
IMAGE_JPEG_QUALITY = 82
IMAGE_MIN_EXISTING = 1000  # bytes; smaller files are treated as broken and replaced
IMAGE_RECOMPRESS_OVER = 220_000  # recompress existing cache if larger than this
UNSAFE_IMAGE_HOSTS = (
    "maps.googleapis.com",
    "maps.google.com",
    "googleapis.com",
    "streetviewpixels-pa.googleapis.com",
)
_IMG_CACHE_STATS = {
    "reused": 0,
    "recompressed": 0,
    "copied": 0,
    "downloaded": 0,
    "failed": 0,
    "skipped": 0,
}


def _parcel_filename(parcel_id: str) -> str | None:
    if is_missing(parcel_id):
        return None
    pid = re.sub(r"[^A-Za-z0-9._-]+", "-", str(parcel_id).strip()).strip("-.")
    return pid or None


def _is_no_image(v) -> bool:
    if is_missing(v):
        return True
    return str(v).strip().lower() in {"no image found", "none", "n/a", "null"}


def _redact_url(url: str) -> str:
    return re.sub(r"(?i)(key|signature|token)=[^&]+", r"\1=REDACTED", url or "")


def _is_safe_https_image_url(url: str) -> bool:
    if not url or not re.match(r"(?i)^https://", url):
        return False
    from urllib.parse import urlparse
    host = (urlparse(url).hostname or "").lower()
    if not host or host in UNSAFE_IMAGE_HOSTS or host.endswith(".googleapis.com"):
        return False
    return True


def _looks_like_image(data: bytes) -> str | None:
    if data[:3] == b"\xff\xd8\xff":
        return "jpeg"
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return "png"
    if data[:6] in (b"GIF87a", b"GIF89a"):
        return "gif"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "webp"
    return None


def _save_jpeg(src, dest: Path) -> bool:
    """Resize so the long edge is at most IMAGE_MAX_PX and write a reasonably sized JPEG."""
    from PIL import Image

    if isinstance(src, Path):
        im = Image.open(src)
    else:
        im = Image.open(io.BytesIO(src))
    im = im.convert("RGB")
    w, h = im.size
    if max(w, h) > IMAGE_MAX_PX:
        im.thumbnail((IMAGE_MAX_PX, IMAGE_MAX_PX), Image.Resampling.LANCZOS)
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_name(dest.name + ".tmp")
    try:
        im.save(tmp, "JPEG", quality=IMAGE_JPEG_QUALITY, optimize=True, progressive=True)
        if tmp.stat().st_size < 100:
            tmp.unlink(missing_ok=True)
            return False
        tmp.replace(dest)
        return True
    except Exception:
        tmp.unlink(missing_ok=True)
        raise


def _existing_cache_ok(dest: Path) -> bool:
    if not dest.is_file() or dest.stat().st_size < IMAGE_MIN_EXISTING:
        return False
    try:
        from PIL import Image
        with Image.open(dest) as im:
            w, h = im.size
            fmt = (im.format or "").upper()
        if fmt not in {"JPEG", "JPG"} or max(w, h) > IMAGE_MAX_PX or dest.stat().st_size > IMAGE_RECOMPRESS_OVER:
            if _save_jpeg(dest, dest):
                _IMG_CACHE_STATS["recompressed"] += 1
                return True
            return False
        _IMG_CACHE_STATS["reused"] += 1
        return True
    except Exception:
        return False


def _download_image(url: str, timeout: int = 25) -> bytes | None:
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": "batdongsanusa-rebuild/1.0 (static site image cache; https://batdongsanusa.com)",
            "Accept": "image/jpeg,image/png,image/*;q=0.8",
        },
        method="GET",
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            data = resp.read(2_000_000)
            extra = resp.read(1)
            if extra:
                print(f"warning: image too large, skipped {_redact_url(url)}", file=sys.stderr)
                return None
            ctype = (resp.headers.get("Content-Type") or "").lower()
    except (urllib.error.URLError, TimeoutError, ValueError) as exc:
        print(f"warning: image download failed {_redact_url(url)}: {exc}", file=sys.stderr)
        return None
    if _looks_like_image(data) is None:
        print(f"warning: not an image ({ctype or 'no type'}) {_redact_url(url)}", file=sys.stderr)
        return None
    return data


def cache_listing_image(row: dict, site_dir: Path) -> str | None:
    """Copy or download a parcel photo into images/parcels/<id>.jpg. Never raises."""
    pid = _parcel_filename(row.get("parcel_id"))
    if not pid:
        _IMG_CACHE_STATS["skipped"] += 1
        return None
    dest = Path(site_dir) / "images" / "parcels" / f"{pid}.jpg"
    rel = f"images/parcels/{pid}.jpg"
    try:
        if _existing_cache_ok(dest):
            return rel
        src_path = row.get("image_path")
        if not _is_no_image(src_path):
            p = Path(str(src_path).strip())
            if p.is_file():
                if _save_jpeg(p, dest):
                    _IMG_CACHE_STATS["copied"] += 1
                    return rel
        url = None if _is_no_image(row.get("image_url")) else str(row.get("image_url") or "").strip()
        if url and _is_safe_https_image_url(url):
            data = _download_image(url)
            if data and _save_jpeg(data, dest):
                _IMG_CACHE_STATS["downloaded"] += 1
                time.sleep(0.1)
                return rel
            # one retry after a short pause
            if data is None and _is_safe_https_image_url(url):
                time.sleep(0.6)
                data = _download_image(url)
                if data and _save_jpeg(data, dest):
                    _IMG_CACHE_STATS["downloaded"] += 1
                    return rel
        if dest.is_file() and dest.stat().st_size >= IMAGE_MIN_EXISTING:
            return rel
        _IMG_CACHE_STATS["failed" if (url or src_path) and not _is_no_image(row.get("image_url") or src_path) else "skipped"] += 1
        return None
    except Exception as exc:  # noqa: BLE001
        print(f"warning: could not cache image for {pid}: {exc}", file=sys.stderr)
        _IMG_CACHE_STATS["failed"] += 1
        return None


def clean_maps_url(v) -> str | None:
    if is_missing(v) or _is_no_image(v):
        return None
    s = str(v).strip()
    if re.match(r"(?i)^https://(www\.)?google\.com/maps(\?|/)", s) or re.match(r"(?i)^https://maps\.google\.com/\?", s):
        return s
    return None


def clean_image_type(v) -> str | None:
    if _is_no_image(v):
        return None
    s = str(v).strip().lower().replace(" ", "_")
    if s in {"street_view", "streetview", "building_photo", "building", "aerial", "map"}:
        return "street_view" if s in {"streetview"} else ("building_photo" if s == "building" else s)
    return None


def clean_image_source(v) -> str | None:
    if _is_no_image(v):
        return None
    return str(v).strip() or None


def find_image(parcel_id: str, site_dir: Path):
    pid = _parcel_filename(parcel_id)
    if not pid:
        return None, None
    card = Path(site_dir) / "images" / "parcels" / f"{pid}.jpg"
    if card.is_file() and card.stat().st_size >= IMAGE_MIN_EXISTING:
        rel = f"images/parcels/{pid}.jpg"
        return rel, rel
    return None, None


def auction_type_of(row: dict) -> str:
    raw = (row.get("auction_type") or row.get("type") or "").strip().lower()
    if raw in {"foreclosure", "fc", "foreclose"}:
        return "foreclosure"
    if raw in {"tax_deed", "taxdeed", "tax-deed", "td", "tax deed"}:
        return "tax_deed"
    platform = str(row.get("auction_platform") or "").lower()
    if "foreclos" in platform and "tax deed" not in platform and "taxdeed" not in platform.replace(" ", ""):
        return "foreclosure"
    return "tax_deed"


def site_status_of(row: dict) -> str:
    raw = (row.get("site_status") or row.get("status") or "").strip().lower()
    if raw in {"active"}:
        return "upcoming"
    if raw in {"bidder walked away", "rescheduled", "pulled by county"}:
        return "cancelled"
    if raw in {"upcoming", "sold", "cancelled", "redeemed", "lands_available"}:
        return raw
    return raw or "unknown"


STATUS_OVERRIDE_FIELDS = {"status", "site_status", "sold_amount", "buyer_type"}


def apply_status_overrides(raw_listings: list, site_dir: Path) -> list:
    """Sale-day result overrides: data-overrides/status_overrides.json (keyed by listing_id).

    Only status / site_status / sold_amount / buyer_type of EXISTING listings can change; listings are never
    added or removed. An override applies only while the source row still has its "expected_source_status"
    (normally "active"); once the Researcher source carries the result (or any other status) the override is
    skipped, so a later Researcher refresh is never reverted by a stale override. Never raises.
    """
    f = Path(site_dir) / "data-overrides" / "status_overrides.json"
    if not f.exists():
        return raw_listings
    try:
        ov = json.loads(f.read_text(encoding="utf-8")).get("overrides", {})
    except Exception as exc:  # noqa: BLE001
        print(f"warning: ignoring {f}: {exc}", file=sys.stderr)
        return raw_listings
    applied, skipped, missing = [], [], []
    by_id = {str(r.get("listing_id") or "").strip(): r for r in raw_listings if isinstance(r, dict)}
    for lid, o in ov.items():
        row = by_id.get(lid)
        if row is None:
            missing.append(lid)
            continue
        cur = str(row.get("status") or "").strip().lower()
        exp = str(o.get("expected_source_status") or "active").strip().lower()
        if cur != exp:
            skipped.append(f"{lid} (source status {cur})")
            continue
        for k, v in o.items():
            if k in STATUS_OVERRIDE_FIELDS:
                row[k] = v
        applied.append(lid)
    print(f"status overrides: {len(applied)} applied, {len(skipped)} skipped (source already updated)"
          + (f", {len(missing)} listing_id not found" if missing else ""))
    for x in skipped:
        print(f"  override skipped: {x}")
    for x in missing:
        print(f"  override listing not found: {x}")
    return raw_listings


def fix_next_sale_dates(counties: list, listings: list) -> None:
    """Next-sale fix (2026-12-17): a sale date whose listings are all redeemed / cancelled / sold (none open)
    is not a 'next sale'. Move next_sale_date (and next_sale_time) to the first later scheduled date that
    still has open listings or has no list yet. Also refresh each upcoming sale event's active_count and the
    county open count from the listings, so sale-day status overrides show up in the county counts.
    Dates with no listings at all (list not posted yet) are kept."""
    today = datetime.now(ET).date().isoformat()
    by = {}
    for l in listings:
        if l.get("county_slug") and l.get("sale_date"):
            by.setdefault((l["county_slug"], l["sale_date"]), []).append(l)
    for c in counties:
        slug = c.get("slug")
        events = c.get("upcoming_sales_90d") or []
        ev_by_date = {}
        for ev in events:
            d = str(ev.get("date") or "")[:10]
            rows = by.get((slug, d))
            if rows is not None and ev.get("active_count") is not None:
                ev["active_count"] = sum(1 for r in rows if r.get("status") == "upcoming")
            ev_by_date[d] = ev
        rows_all = [l for l in listings if l.get("county_slug") == slug]
        if rows_all and c.get("upcoming_active_listings") is not None:
            n_open = sum(1 for r in rows_all if r.get("status") == "upcoming")
            if n_open != c.get("upcoming_active_listings"):
                c["upcoming_active_listings"] = n_open
                if c.get("upcoming_active_parcels") is not None:
                    c["upcoming_active_parcels"] = n_open
        dates = set()
        for raw in [c.get("next_sale_date")] + list(c.get("upcoming_sale_date_list") or []):
            d = str(raw or "")[:10]
            if re.match(r"^\d{4}-\d{2}-\d{2}$", d) and d >= today:
                dates.add(d)
        for d in ev_by_date:
            if re.match(r"^\d{4}-\d{2}-\d{2}$", d) and d >= today:
                dates.add(d)
        if not dates:
            continue

        def exhausted(d):
            rows = by.get((slug, d))
            return bool(rows) and not any(r.get("status") == "upcoming" for r in rows)

        ordered = sorted(dates)
        chosen = next((d for d in ordered if not exhausted(d)), None)
        old = c.get("next_sale_date")
        if chosen == (str(old)[:10] if old else None):
            continue
        c["next_sale_date"] = chosen
        if chosen is None:
            c["next_sale_time"] = None
        else:
            ev = ev_by_date.get(chosen)
            if ev and ev.get("time"):
                c["next_sale_time"] = ev.get("time")
            else:
                t = next((r.get("sale_time") for r in by.get((slug, chosen), []) if r.get("sale_time")), None)
                c["next_sale_time"] = t
        print(f"next sale adjusted: {slug} {old} -> {chosen}")


def property_type_of(row: dict) -> str | None:
    raw = row.get("property_type")
    if not is_missing(raw):
        key = str(raw).strip().lower().replace(" ", "_")
        aliases = {
            "vacant_residential": "vacant_land",
            "vacant_commercial": "vacant_land",
            "multifamily": "multi_family",
        }
        return aliases.get(key, key)
    return None


def parse_sold_fallback(notes: str):
    if is_missing(notes):
        return None, None
    amount = None
    sold_to = None
    m = re.search(r"amount\s+\$([0-9,]+\.\d{2})", notes, re.I)
    if m:
        amount = to_float(m.group(1))
    m = re.search(r"sold to\s+([^;]+)", notes, re.I)
    if m:
        sold_to = m.group(1).strip()
    return amount, sold_to


# Counties whose aerials are cached as repo JPEGs (images/parcels/). Statewide (67 counties, ~4,400 Esri aerials) caching
# would add ~450 MB to the GitHub Pages repo, so other counties hotlink the public https aerial instead (Esri World Imagery
# export at a smaller size for cards). Never Google/Street View/MLS URLs.
CACHE_IMAGE_SLUGS = {"pinellas", "hillsborough", "pasco", "sarasota", "hernando"}
HOTLINK_IMAGE_HOSTS = ("server.arcgisonline.com", "services.arcgisonline.com", "egis.pinellas.gov", "gis.hcpafl.org")


def hotlink_image(row: dict):
    url = None if _is_no_image(row.get("image_url")) else str(row.get("image_url") or "").strip()
    if not url or not _is_safe_https_image_url(url):
        return None, None
    from urllib.parse import urlparse
    host = (urlparse(url).hostname or "").lower()
    if host not in HOTLINK_IMAGE_HOSTS:
        return None, None
    wide = url
    card = re.sub(r"([?&]size=)\d+,\d+", r"\g<1>480,360", url) if "arcgisonline.com" in host else url
    return card, wide


def clean_land_use_warning(v) -> str | None:
    if is_missing(v):
        return None
    text = str(v).strip()
    return None if text.lower() == "none" else text


def normalize_listing(row: dict, enrich: dict, site_dir: Path) -> dict:
    county = None if is_missing(row.get("county")) else str(row.get("county")).strip()
    county_slug = None if is_missing(row.get("county_slug")) else str(row.get("county_slug")).strip()
    if not county_slug and county:
        county_slug = slugify_county(county)
    fips = None if is_missing(row.get("county_fips")) else str(row.get("county_fips")).strip()
    if not fips and county_slug:
        fips = FIPS_BY_SLUG.get(county_slug)

    address = row.get("property_address_or_description") or row.get("address") or row.get("property_address")
    if is_missing(address) or str(address).strip().lower() in {"unknown", "confidential"}:
        address = None

    enrich_rec = enrich.get(str(row.get("parcel_id") or "").strip()) or enrich.get(
        str(row.get("parcel_id") or "").replace("-", "")
    ) or {}

    city = title_city(row.get("city")) or title_city(enrich_rec.get("city"))
    zip_code = None if is_missing(row.get("zip")) else str(row.get("zip")).strip()[:5]
    if not zip_code:
        zip_code = enrich_rec.get("zip")

    sale_date = to_iso_date(row.get("sale_date"))
    auction_date = None if is_missing(row.get("auction_date")) else str(row.get("auction_date")).strip()
    if not sale_date and auction_date:
        sale_date = to_iso_date(auction_date)

    opening_bid = to_float(row.get("opening_bid"))
    winning_bid = to_float(row.get("sold_amount"))
    buyer_type = None if is_missing(row.get("buyer_type")) else str(row.get("buyer_type")).strip()
    if winning_bid is None or buyer_type is None:
        fb_amt, fb_to = parse_sold_fallback(row.get("notes") or "")
        if winning_bid is None:
            winning_bid = fb_amt
        if buyer_type is None:
            buyer_type = fb_to

    status = site_status_of(row)
    image, image_wide = find_image(row.get("parcel_id"), site_dir)
    _slug_for_img = (str(row.get("county_slug") or "").strip().lower() or slugify_county(str(row.get("county") or "")))
    if _slug_for_img in CACHE_IMAGE_SLUGS:
        cached = cache_listing_image(row, site_dir)
        if cached:
            image = image_wide = cached
    elif not image:
        image, image_wide = hotlink_image(row)
    # Never copy Researcher image_url into the site JSON: some entries are
    # referrer-locked Google Street View URLs that contain an API key, and
    # the rest are cached locally so the live site stays self-contained.
    image_type = clean_image_type(row.get("image_type"))
    image_source = clean_image_source(row.get("image_source"))
    google_maps_url = clean_maps_url(row.get("google_maps_url"))

    # Manual corrections: data-overrides/images.json (keyed by listing_id or parcel_id).
    ov = load_image_overrides(site_dir).get(str(row.get("listing_id") or "").strip()) \
        or load_image_overrides(site_dir).get(str(row.get("parcel_id") or "").strip())
    if ov is not None:
        image, image_wide = ov
        if image is None:
            image_type = image_source = None

    listing_id = None if is_missing(row.get("listing_id")) else str(row.get("listing_id")).strip()
    if not listing_id:
        parcel = re.sub(r"[^A-Za-z0-9]+", "-", str(row.get("parcel_id") or "unknown")).strip("-")
        date = (sale_date or "unscheduled").replace("-", "")
        listing_id = f"{county_slug or 'unknown'}-{parcel}-{date}"
        if status == "lands_available" and not listing_id.endswith("-lands"):
            listing_id = f"{county_slug or 'unknown'}-{parcel}-lands"

    out = {
        "listing_id": listing_id,
        "county": county,
        "county_slug": county_slug,
        "county_fips": fips,
        "parcel_id": None if is_missing(row.get("parcel_id")) else str(row.get("parcel_id")).strip(),
        "address": address,
        "city": city,
        "zip": zip_code,
        "auction_type": auction_type_of(row),
        "sale_date": sale_date,
        "sale_time": None if is_missing(row.get("sale_time")) else str(row.get("sale_time")).strip(),
        "auction_date": auction_date,
        "opening_bid": opening_bid,
        "winning_bid": winning_bid,
        "buyer_type": buyer_type,
        "assessed_value": to_float(row.get("assessed_value")),
        "just_value": to_float(row.get("just_value")),
        "status": status,
        "property_type": property_type_of(row),
        "land_use": None if is_missing(row.get("land_use")) else str(row.get("land_use")).strip(),
        "land_use_warning_en": clean_land_use_warning(row.get("land_use_warning_en")),
        "land_use_warning_vi": clean_land_use_warning(row.get("land_use_warning_vi")),
        "dor_code": None if is_missing(row.get("dor_code")) else str(row.get("dor_code")).strip().zfill(2)[:2],
        "acres": to_float(row.get("acres")),
        "beds": to_float(row.get("beds")) if not is_missing(row.get("beds")) else enrich_rec.get("beds"),
        "baths": to_float(row.get("baths")) if not is_missing(row.get("baths")) else enrich_rec.get("baths"),
        "sqft": to_float(row.get("sqft")) if not is_missing(row.get("sqft")) else enrich_rec.get("sqft"),
        "homestead": None if is_missing(row.get("homestead")) else row.get("homestead"),
        "case_no": None if is_missing(row.get("case_no")) else str(row.get("case_no")).strip(),
        "certificate_no": None if is_missing(row.get("certificate_no")) else str(row.get("certificate_no")).strip(),
        "case_or_certificate_no": None,  # filled below from split fields
        "auction_platform": None if is_missing(row.get("auction_platform")) else str(row.get("auction_platform")).strip(),
        "auction_link": None if is_missing(row.get("auction_link")) else str(row.get("auction_link")).strip(),
        "auction_url": None if is_missing(row.get("auction_url")) else str(row.get("auction_url")).strip(),
        "appraiser_url": None if is_missing(row.get("appraiser_url")) else str(row.get("appraiser_url")).strip(),
        "source_url": None if is_missing(row.get("source_url")) else str(row.get("source_url")).strip(),
        "notes": scrub_unknown(None if is_missing(row.get("notes")) else str(row.get("notes")).strip()),
        "last_checked": None if is_missing(row.get("last_checked")) else str(row.get("last_checked")).strip(),
        "last_updated": None if is_missing(row.get("last_updated")) else str(row.get("last_updated")).strip(),
        "is_agricultural_or_acreage": None if is_missing(row.get("is_agricultural_or_acreage")) else str(row.get("is_agricultural_or_acreage")).strip().lower(),
        "ag_acreage_reason": scrub_unknown(None if is_missing(row.get("ag_acreage_reason")) else str(row.get("ag_acreage_reason")).strip()),
        "lat": to_float(row.get("lat") if not is_missing(row.get("lat")) else row.get("latitude")),
        "lon": to_float(
            row.get("lon") if not is_missing(row.get("lon"))
            else (row.get("lng") if not is_missing(row.get("lng")) else row.get("longitude"))
        ),
        "data_quality_tier": None if is_missing(row.get("data_quality_tier")) else str(row.get("data_quality_tier")).strip(),
        "city_is_unincorporated": yes_no_or_none(row.get("city_is_unincorporated")),
        "time_is_assumed": yes_no_or_none(row.get("time_is_assumed")) or "no",
        "coverage_codes": parse_coverage_codes(row.get("coverage_note_code")),
        "coverage_note_code": None,
        "image": image,
        "image_wide": image_wide,
        "image_type": image_type,
        "image_source": image_source,
        "google_maps_url": google_maps_url,
        "is_sample": False,
    }
    # Prefer split case / certificate fields; compose a display string without sentinels.
    case_no = out["case_no"]
    cert_no = out["certificate_no"]
    if not case_no and not cert_no:
        combined = scrub_unknown(None if is_missing(row.get("case_or_certificate_no")) else str(row.get("case_or_certificate_no")).strip())
        out["case_or_certificate_no"] = combined
    else:
        parts = []
        if case_no:
            parts.append("Case " + case_no if not re.match(r"(?i)^case\b", case_no) else case_no)
        if cert_no:
            parts.append("Cert " + cert_no if not re.match(r"(?i)^cert", cert_no) else cert_no)
        out["case_or_certificate_no"] = "; ".join(parts) if parts else None
    out["coverage_note_code"] = coverage_code_string(out["coverage_codes"])
    if is_missing(out["homestead"]) and enrich_rec.get("homestead"):
        out["homestead"] = enrich_rec["homestead"]
    return out



def slim_listing(row: dict) -> dict:
    """Index row for data/auctions.json (all counties). Null/empty fields are dropped and the large aerial
    (image_wide) is left to the per-county file, so the statewide index stays small enough for phones."""
    out = {}
    for k in SLIM_KEYS:
        v = row.get(k)
        if v is None or v == "" or v == []:
            continue
        out[k] = v
    # detail-only fields: chi-tiet.html loads the full row from data/by_county/<slug>.json
    for k in ("appraiser_url", "google_maps_url", "auction_link", "last_checked", "last_updated", "coverage_codes",
              "land_use", "auction_platform"):
        out.pop(k, None)
    if out.get("sale_date"):
        out.pop("auction_date", None)
    if out.get("image_wide") and (out["image_wide"] == out.get("image") or str(out["image_wide"]).startswith("http")):
        out.pop("image_wide", None)
    return out


def index_teammate_counties(raw) -> dict:
    rows = raw
    if isinstance(raw, dict):
        rows = raw.get("counties") or raw.get("data") or list(raw.values())
    out = {}
    for r in rows or []:
        if not isinstance(r, dict):
            continue
        name = (r.get("county") or r.get("name") or "").strip()
        slug = None if is_missing(r.get("county_slug")) else str(r.get("county_slug")).strip()
        if not slug and name:
            slug = slugify_county(name)
        if slug:
            out[slug] = r
        if name:
            out[name.lower()] = r
    return out


def split_dates(s):
    if is_missing(s):
        return []
    found = re.findall(r"\d{4}-\d{2}-\d{2}|\d{1,2}/\d{1,2}/\d{4}", str(s))
    iso = []
    for d in found:
        iso_d = to_iso_date(d)
        if iso_d and iso_d not in iso:
            iso.append(iso_d)
    return iso


def to_int(v):
    if is_missing(v):
        return None
    try:
        return int(float(str(v).replace(",", "")))
    except ValueError:
        return None



def parse_upcoming_sales(raw):
    """Parse upcoming_sales_90d from a JSON array, JSON string, or CSV flatten."""
    if is_missing(raw):
        return []
    items = raw
    if isinstance(raw, str):
        s = raw.strip()
        if s.startswith("["):
            try:
                items = json.loads(s)
            except json.JSONDecodeError:
                return []
        else:
            items = []
            for part in re.split(r"\s*;\s*", s):
                part = part.strip()
                if not part or is_missing(part):
                    continue
                bits = [b.strip() for b in part.split("|")]
                rec = {"date": bits[0] if bits else None}
                if len(bits) > 1:
                    rec["time"] = bits[1]
                if len(bits) > 2:
                    rec["active_count"] = bits[2]
                if len(bits) > 3:
                    rec["listed_count"] = bits[3]
                items.append(rec)
    if not isinstance(items, list):
        return []
    out, seen = [], set()
    for ev in items:
        if not isinstance(ev, dict):
            continue
        date = to_iso_date(ev.get("date"))
        if not date or date in seen:
            continue
        seen.add(date)
        out.append({
            "date": date,
            "time": None if is_missing(ev.get("time")) else str(ev.get("time")).strip(),
            "time_is_assumed": yes_no_or_none(ev.get("time_is_assumed")) or "no",
            "active_count": to_int(ev.get("active_count")),
            "listed_count": to_int(ev.get("listed_count")),
            "source": None if is_missing(ev.get("source")) else str(ev.get("source")).strip(),
        })
    out.sort(key=lambda ev: ev["date"])
    return out


def parse_recent_past_sales(raw):
    """Parse recent_past_sales from a JSON array, JSON string, CSV flatten, or date list."""
    if is_missing(raw):
        return []
    items = raw
    if isinstance(raw, str):
        s = raw.strip()
        if s.startswith("["):
            try:
                items = json.loads(s)
            except json.JSONDecodeError:
                return []
        elif "|" in s:
            items = []
            for part in re.split(r"\s*;\s*", s):
                part = part.strip()
                if not part or is_missing(part):
                    continue
                bits = [b.strip() for b in part.split("|")]
                rec = {"date": bits[0] if bits else None}
                if len(bits) > 1:
                    rec["time"] = bits[1]
                if len(bits) > 2:
                    rec["listed_count"] = bits[2]
                if len(bits) > 3:
                    rec["sold_count"] = bits[3]
                if len(bits) > 4:
                    rec["redeemed_count"] = bits[4]
                if len(bits) > 5:
                    rec["cancelled_count"] = bits[5]
                if len(bits) > 6:
                    rec["list_loaded"] = bits[6]
                items.append(rec)
        else:
            out = []
            for m in re.finditer(
                r"(\d{4}-\d{2}-\d{2}|\d{1,2}/\d{1,2}/\d{4})(?:\s*\((\d+)\s*listed\))?",
                s,
                flags=re.I,
            ):
                date = to_iso_date(m.group(1))
                if date:
                    out.append({"date": date, "listed_count": int(m.group(2)) if m.group(2) else None})
            return out
    if not isinstance(items, list):
        return []
    out, seen = [], set()
    for ev in items:
        if not isinstance(ev, dict):
            continue
        date = to_iso_date(ev.get("date"))
        if not date or date in seen:
            continue
        seen.add(date)
        out.append({
            "date": date,
            "time": None if is_missing(ev.get("time")) else str(ev.get("time")).strip(),
            "list_loaded": yes_no_or_none(ev.get("list_loaded")),
            "listed_count": to_int(ev.get("listed_count")),
            "sold_count": to_int(ev.get("sold_count")),
            "redeemed_count": to_int(ev.get("redeemed_count")),
            "cancelled_count": to_int(ev.get("cancelled_count")),
            "still_active_count": to_int(ev.get("still_active_count")),
            "source": None if is_missing(ev.get("source")) else str(ev.get("source")).strip(),
        })
    out.sort(key=lambda ev: ev["date"])
    return out


def clean_rule_text(v):
    if is_missing(v):
        return None
    s = str(v).strip()
    return s or None


RULE_FIELDS = [
    "deposit_pct",
    "deposit_min_usd",
    "deposit_flat_usd",
    "deposit_timing",
    "deposit_refundable",
    "payment_deadline_hours",
    "payment_deadline_time",
    "payment_deadline_day",
    "payment_excludes_weekends_holidays",
    "payment_methods",
    "doc_stamps_per_100_usd",
    "rules_structured_note",
]


def county_rule_fields(src):
    return {key: clean_rule_text(src.get(key)) for key in RULE_FIELDS}


def build_counties(teammate: dict, listings: list, slugs=None) -> list:
    counts = {}
    upcoming = {}
    last_u = {}
    for lst in listings:
        slug = lst.get("county_slug")
        if not slug:
            continue
        counts[slug] = counts.get(slug, 0) + 1
        if lst.get("status") == "upcoming":
            upcoming[slug] = upcoming.get(slug, 0) + 1
        if lst.get("last_updated"):
            last_u[slug] = max(last_u.get(slug) or "", lst["last_updated"])

    # Property Appraiser / Tax Collector home pages for all 67 counties (Florida DOR Local Officials,
    # URLs checked 2026-12-10): scripts/fl_county_offices.json.
    try:
        _off = json.loads((Path(__file__).resolve().parent / "fl_county_offices.json").read_text(encoding="utf-8"))
        offices = {c["slug"]: c for c in _off.get("counties", [])}
    except Exception:  # noqa: BLE001
        offices = {}
    counties = []
    for name, slug, fips in FL_COUNTIES:
        if slugs and slug not in slugs:
            continue
        office = offices.get(slug) or {}
        src = teammate.get(slug) or teammate.get(name.lower()) or {}
        # Researcher counties.json is the URL source of truth. Do not invent or probe-fill.
        auction_url = None if is_missing(src.get("auction_url")) else str(src.get("auction_url")).strip()
        clerk = None if is_missing(src.get("clerk_tax_deed_page")) else str(src.get("clerk_tax_deed_page")).strip()
        if clerk and clerk.lower().startswith("http://") and office.get("clerk_https"):
            # http Clerk home page from the RealAuction site -> verified https URL (keeps any trailing note)
            clerk = re.sub(r"^http://\S+", office["clerk_https"], clerk, count=1)
        platform = None if is_missing(src.get("auction_platform")) else str(src.get("auction_platform")).strip()
        coverage = None if is_missing(src.get("coverage_tier")) else str(src.get("coverage_tier")).strip()
        if not coverage:
            coverage = "full" if counts.get(slug) else "calendar_only"
        n = counts.get(slug, 0)
        sales = parse_upcoming_sales(src.get("upcoming_sales_90d"))
        date_list = [ev["date"] for ev in sales] or split_dates(
            src.get("upcoming_sale_dates_90d") or src.get("upcoming_sale_dates") or ""
        )
        date_str = None if is_missing(src.get("upcoming_sale_dates_90d") or src.get("upcoming_sale_dates")) else str(
            src.get("upcoming_sale_dates_90d") or src.get("upcoming_sale_dates")
        ).strip()
        if not date_str and date_list:
            date_str = "; ".join(date_list)
        recent_raw = None if is_missing(src.get("recent_past_sale_dates")) else str(src.get("recent_past_sale_dates")).strip()
        recent_sales = parse_recent_past_sales(src.get("recent_past_sales")) or parse_recent_past_sales(recent_raw)
        rule_fields = county_rule_fields(src)
        days90 = to_int(src.get("upcoming_sale_days_90d"))
        if days90 is None:
            days90 = len(sales) if sales else None
        active90 = to_int(src.get("upcoming_active_listings_90d"))
        if active90 is None and sales:
            active90 = sum((ev["active_count"] or 0) for ev in sales)
        listed90 = to_int(src.get("upcoming_listed_90d"))
        if listed90 is None and sales:
            listed90 = sum((ev["listed_count"] or 0) for ev in sales)
        counties.append({
            "name": name,
            "slug": slug,
            "county_fips": None if is_missing(src.get("county_fips")) else str(src.get("county_fips")).strip() or fips,
            "dor_co_no": src.get("dor_co_no") if not is_missing(src.get("dor_co_no")) else None,
            "auction_platform": platform,
            "auction_method": None if is_missing(src.get("auction_method")) else str(src.get("auction_method")).strip(),
            "auction_url": auction_url,
            "clerk_tax_deed_page": clerk,
            "appraiser_url": None if is_missing(src.get("appraiser") or src.get("appraiser_url")) else str(src.get("appraiser") or src.get("appraiser_url")).strip(),
            "appraiser_site": office.get("appraiser_site"),
            "tax_collector_site": office.get("tax_collector_site"),
            "next_sale_date": to_iso_date(src.get("next_sale_date")),
            "next_sale_time": None if is_missing(src.get("next_sale_time")) else str(src.get("next_sale_time")).strip(),
            "upcoming_sale_dates": date_str,
            "upcoming_sale_date_list": date_list,
            "upcoming_sales_90d": sales,
            "upcoming_sale_days_90d": days90,
            "upcoming_active_listings_90d": active90,
            "upcoming_listed_90d": listed90,
            "sale_days_next_30d": to_int(src.get("sale_days_next_30d")),
            "active_listings_next_30d": to_int(src.get("active_listings_next_30d")),
            "upcoming_active_listings": to_int(src.get("upcoming_active_listings")) if not is_missing(src.get("upcoming_active_listings")) else upcoming.get(slug),
            "upcoming_active_parcels": to_int(src.get("upcoming_active_listings") or src.get("upcoming_active_parcels")),
            "upcoming_total_listed": to_int(src.get("listing_rows") or src.get("upcoming_total_listed")),
            "listing_rows": to_int(src.get("listing_rows")) if not is_missing(src.get("listing_rows")) else n,
            "lands_available_rows": to_int(src.get("lands_available_rows")),
            "flagged_acreage_or_ag_rows": to_int(src.get("flagged_acreage_or_ag_rows")),
            "rows_with_lat_lon": to_int(src.get("rows_with_lat_lon")),
            "recent_past_sale_dates": recent_raw,
            "recent_past_sales": recent_sales,
            "deposit_rules": None if is_missing(src.get("deposit_rules")) else str(src.get("deposit_rules")).strip(),
            "payment_deadline": None if is_missing(src.get("payment_deadline")) else str(src.get("payment_deadline")).strip(),
            "rules_source": None if is_missing(src.get("rules_source")) else str(src.get("rules_source")).strip(),
            **rule_fields,
            "access_notes": scrub_unknown(None if is_missing(src.get("access_notes")) else str(src.get("access_notes")).strip()),
            "enrichment_source": None if is_missing(src.get("enrichment_source")) else str(src.get("enrichment_source")).strip(),
            "calendar_months_checked": None if is_missing(src.get("calendar_months_checked")) else str(src.get("calendar_months_checked")).strip(),
            "last_checked": None if is_missing(src.get("last_checked")) else str(src.get("last_checked")).strip(),
            "coverage_tier": coverage,
            "coverage_codes": parse_coverage_codes(src.get("coverage_note_code")),
            "coverage_note_code": coverage_code_string(parse_coverage_codes(src.get("coverage_note_code"))),
            "data_quality_tier": None if is_missing(src.get("data_quality_tier")) else str(src.get("data_quality_tier")).strip(),
            "url_verified": bool(auction_url),
            "url_source": "researcher_counties" if auction_url else None,
            "url_status": "verified" if auction_url else "dang_cap_nhat",
            "has_listing_data": n > 0,
            "listing_count": n,
        })
    return counties


def dump_json(path: Path, obj, pretty=False):
    if pretty:
        path.write_text(json.dumps(obj, ensure_ascii=False, indent=2), encoding="utf-8")
    else:
        path.write_text(json.dumps(obj, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--listings")
    ap.add_argument("--counties")
    ap.add_argument("--outdir", default=str(Path(__file__).resolve().parent.parent / "data"))
    ap.add_argument("--site-dir", default=str(Path(__file__).resolve().parent.parent))
    ap.add_argument(
        "--slugs",
        help="Comma-separated county slugs to include (default: all). "
             "Example: pinellas,hillsborough,pasco,sarasota,hernando",
    )
    args = ap.parse_args()
    slugs = [s.strip().lower() for s in (args.slugs or "").split(",") if s.strip()] or None

    listings_path = Path(args.listings) if args.listings else first_existing(LISTING_CANDIDATES)
    counties_path = Path(args.counties) if args.counties else first_existing(COUNTY_CANDIDATES)
    if listings_path and not counties_path:
        for name in ("counties.json", "counties.csv"):
            sibling = listings_path.parent / name
            if sibling.exists():
                counties_path = sibling
                break
    if not listings_path or not listings_path.exists():
        raise SystemExit("No listings file found. Pass --listings PATH")

    site_dir = Path(args.site_dir)
    outdir = Path(args.outdir)
    by_dir = outdir / "by_county"
    # replace previous by_county output so old slugs (miamidade, palmbeach) do not linger
    if by_dir.exists():
        for p in by_dir.glob("*"):
            if p.is_file():
                p.unlink()
    outdir.mkdir(parents=True, exist_ok=True)
    by_dir.mkdir(parents=True, exist_ok=True)

    raw_listings = load_json_or_csv(listings_path)
    if not isinstance(raw_listings, list):
        raise SystemExit(f"Could not find a list of listings in {listings_path}")

    enrich = load_enrichment()
    teammate = index_teammate_counties(load_json_or_csv(counties_path) if counties_path else [])
    # Filter by county before normalize_listing so image caching only runs for
    # this site's listings (otherwise a 5-county rebuild would download every
    # statewide aerial).
    if slugs:
        raw_listings = [
            r for r in raw_listings
            if str(r.get("county_slug") or r.get("county") or "").strip().lower() in slugs
        ]
        if not raw_listings:
            raise SystemExit(f"No listings matched --slugs {','.join(slugs)}")
    raw_listings = apply_status_overrides(raw_listings, site_dir)
    listings = [normalize_listing(r, enrich, site_dir) for r in raw_listings]
    if slugs:
        listings = [l for l in listings if (l.get("county_slug") or "").lower() in slugs]
        if not listings:
            raise SystemExit(f"No listings matched --slugs {','.join(slugs)}")

    # Property Appraiser link fixes before any output is built: Hillsborough HCPA folio -> PIN (cached in
    # scripts/hcpa_folio_pin_cache.json), Lee STRAP -> FolioID (scripts/lee_folio_cache.json),
    # http -> https and other per-county fixes (see appraiser_links.py). Never fails the build.
    try:
        sys.path.insert(0, str(Path(__file__).resolve().parent))
        import appraiser_links
        _hcpa_cache = appraiser_links._load_cache()
        _st = {"hillsborough_seen": 0, "lookups": 0, "hillsborough_pin": 0,
               "hillsborough_search_fallback": 0, "hillsborough_already_pin": 0}
        _lee_cache = appraiser_links._load_cache(appraiser_links.LEE_CACHE)
        appraiser_links.fix_listings(listings, _hcpa_cache, _st, _lee_cache)
        appraiser_links._save_cache(_hcpa_cache)
        appraiser_links._save_cache(_lee_cache, appraiser_links.LEE_CACHE)
        print("appraiser links: " + ", ".join(f"{k} {v}" for k, v in _st.items() if v))
    except Exception as exc:  # noqa: BLE001
        print(f"warning: appraiser link fix skipped: {exc}", file=sys.stderr)
    counties = build_counties(teammate, listings, slugs=slugs)
    fix_next_sale_dates(counties, listings)

    now = datetime.now(ET)
    last_updated = None
    for lst in listings:
        if lst.get("last_updated"):
            last_updated = max(last_updated or "", lst["last_updated"])
    for c in counties:
        if c.get("last_checked"):
            last_updated = max(last_updated or "", c["last_checked"])
    as_of = to_iso_date(last_updated) or now.date().isoformat()

    with_data = sorted({c["slug"] for c in counties if c["has_listing_data"]})
    calendar_only = sorted({c["slug"] for c in counties if c.get("coverage_tier") == "calendar_only"})
    status_counts = {}
    for lst in listings:
        status_counts[lst["status"]] = status_counts.get(lst["status"], 0) + 1

    auctions_doc = {
        "generated_at": now.isoformat(timespec="seconds"),
        "as_of": as_of,
        "as_of_timezone": "America/New_York",
        "last_updated": last_updated,
        "source_file": str(listings_path),
        "source_label": "Florida Tax Deeds Researcher",
        "is_sample": False,
        "scope": "local" if slugs else "statewide",
        "slugs": slugs,
        "coverage_note": (
            f"Local tax deed listings for {', '.join(slugs)}."
            if slugs else
            f"Statewide tax deed listings for {len(with_data)} of 67 counties; "
            f"{len(calendar_only)} counties are calendar_only (platform and dates only)."
        ),
        "listing_count": len(listings),
        "status_counts": status_counts,
        "counties_with_listings": len(with_data),
        "calendar_only_counties": len(calendar_only),
        "listings": [slim_listing(l) for l in listings],
    }
    counties_doc = {
        "generated_at": now.isoformat(timespec="seconds"),
        "as_of": as_of,
        "as_of_timezone": "America/New_York",
        "last_updated": last_updated,
        "source_file": str(counties_path) if counties_path else None,
        "count": len(counties),
        "counties": counties,
    }

    dump_json(outdir / "auctions.json", auctions_doc, pretty=False)
    dump_json(outdir / "counties.json", counties_doc, pretty=False)

    index = []
    by_county = {}
    for lst in listings:
        by_county.setdefault(lst["county_slug"], []).append(lst)
    county_by_slug = {c["slug"]: c for c in counties}
    # Write a file for every county (including calendar_only) so drop-in is uniform.
    for c in counties:
        slug = c["slug"]
        rows = by_county.get(slug, [])
        doc = {"county_slug": slug, "county": c, "count": len(rows), "listings": rows}
        dump_json(by_dir / f"{slug}.json", doc, pretty=False)
        index.append({
            "slug": slug,
            "file": f"by_county/{slug}.json",
            "count": len(rows),
            "coverage_tier": c.get("coverage_tier"),
        })
    dump_json(by_dir / "index.json", {
        "generated_at": now.isoformat(timespec="seconds"),
        "last_updated": last_updated,
        "counties": index,
    }, pretty=True)

    nf_left = 0
    blob = json.dumps(auctions_doc, ensure_ascii=False) + json.dumps(counties_doc, ensure_ascii=False)
    # Do not count the coverage_note / docs; scan listing + county values
    def walk(o):
        nonlocal nf_left
        if isinstance(o, dict):
            for v in o.values():
                walk(v)
        elif isinstance(o, list):
            for v in o:
                walk(v)
        elif isinstance(o, str) and o.strip().lower() == UNKNOWN:
            nf_left += 1
    walk(auctions_doc["listings"])
    walk(counties_doc["counties"])

    print(f"Wrote {len(listings)} listings -> {outdir / 'auctions.json'} ({(outdir / 'auctions.json').stat().st_size} bytes)")
    print(f"Wrote {len(counties)} counties -> {outdir / 'counties.json'}")
    print(f"Counties with listing data ({len(with_data)}): {', '.join(with_data)}")
    print(f"calendar_only ({len(calendar_only)}): {', '.join(calendar_only)}")
    print(f"Status counts: {status_counts}")
    print(f"Cities present: {sum(1 for l in listings if l.get('city'))}; missing city: {sum(1 for l in listings if not l.get('city'))}")
    print(f"With images: {sum(1 for l in listings if l.get('image'))}")
    print(f"With winning_bid: {sum(1 for l in listings if l.get('winning_bid') is not None)}")
    print(f"With lat/lon: {sum(1 for l in listings if l.get('lat') is not None)}")
    n_sales = sum(len(c.get("upcoming_sales_90d") or []) for c in counties)
    print(f"upcoming_sales_90d events: {n_sales}; counties with a 90d sale day: {sum(1 for c in counties if c.get('upcoming_sales_90d'))}")
    n_past = sum(len(c.get("recent_past_sales") or []) for c in counties)
    n_unloaded = sum(1 for c in counties for ev in (c.get("recent_past_sales") or []) if ev.get("list_loaded") == "no")
    n_rules = sum(1 for c in counties if c.get("deposit_pct") or c.get("deposit_flat_usd") or c.get("deposit_min_usd") or c.get("payment_deadline_time") or c.get("payment_deadline_hours"))
    print(f"recent_past_sales events: {n_past}; list_loaded=no: {n_unloaded}")
    print(f"counties with structured deposit/payment rules: {n_rules}")
    print(f"time_is_assumed=yes listings: {sum(1 for l in listings if l.get('time_is_assumed') == 'yes')}")
    print(f"unincorporated: {sum(1 for l in listings if l.get('city_is_unincorporated') == 'yes')}")
    print(f"Remaining 'not found' values in output (should be 0): {nf_left}")
    print(f"Source listings: {listings_path}")
    print(f"Source counties: {counties_path}")
    print(f"last_updated: {last_updated}")
    st = _IMG_CACHE_STATS
    dest = Path(args.site_dir) / "images" / "parcels"
    jpgs = list(dest.glob("*.jpg")) if dest.is_dir() else []
    mb = sum(f.stat().st_size for f in jpgs) / 1_000_000
    print(
        "images: reused {reused}, recompressed {recompressed}, copied {copied}, "
        "downloaded {downloaded}, failed {failed}, skipped {skipped}".format(**st)
    )
    print(f"images/parcels: {len(jpgs)} files, {mb:.1f} MB")


if __name__ == "__main__":
    main()
