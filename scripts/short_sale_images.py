#!/usr/bin/env python3
"""Public-record photos for the Short Sales cards (images/short-sales/<listing id>.jpg).

COPYRIGHT: only county public-record sources are used. The MLS listing photos (photo_urls) are never fetched.

Per listing, in order of preference:
  1. A real building photo published by the County Property Appraiser (Manatee PAO photo server; the only one of
     our five counties that publishes real photos. Hillsborough's "street level" link is a Google Street View
     image, so it is deliberately NOT used; Pinellas, Pasco and Sarasota publish no building photos).
  2. A county aerial, centred on the parcel's lat/lon:
       Hillsborough: HCPA (Property Appraiser) 2025 aerial   Pinellas: Pinellas County GIS 2026 aerial
       Pasco: Pasco County GIS 2026 aerial                    Sarasota: Sarasota County GIS 2026 aerial
       Manatee: Manatee County GIS 2025 aerial
  3. Esri World Imagery only if the county service fails for that spot.
Nothing is shown (the card keeps the neutral placeholder) when none of these work.

Statewide (batch 1, 2026-12-10): counties other than the five cached Tampa Bay counties do NOT get a file in
the repo. Their card shows the public Esri World Imagery aerial as a hotlinked https URL (same policy as the
tax-deed listings outside the 5 cached counties), so future batches never add image files to git.
Listings without lat/lon get coordinates from (a) the Florida DOR statewide cadastral parcel layer by parcel id
(centroid) or (b) the US Census geocoder by street address; results are cached in
scripts/short_sale_geo_cache.json (commit it), misses are retried after RETRY_NONE_DAYS.

Incremental: images/short-sales/manifest.json remembers every id. Existing images are never fetched again;
listings that had no image are retried after RETRY_NONE_DAYS. Requests are throttled and retried. Every
function swallows errors, so a rebuild never fails because a county server is down.
"""
import datetime as dt
import io
import json
import math
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
IMG_DIR = ROOT / "images" / "short-sales"
MANIFEST = IMG_DIR / "manifest.json"

UA = "batdongsanusa-rebuild/1.0 (static site image cache; https://batdongsanusa.com)"
THROTTLE_S = 0.45
RETRIES = 3
TIMEOUT = 40
RETRY_NONE_DAYS = 7
TIME_BUDGET_S = 1500
IMAGE_MAX_PX = 800
IMAGE_JPEG_QUALITY = 82
AERIAL_HALF_M = 55  # half-width of the aerial window in metres (the HCPA service returns blanks below ~50 m)
AERIAL_PX = 720
MIN_BYTES = 6000

AERIALS = {  # county_slug -> (url, kind, image_source label)
    "hillsborough": ("https://gis.hcpafl.org/arcgis/rest/services/Aerials/HillsboroughFL_Aerials2025_epsg3857_scale564/MapServer/export", "export", "HCPA Aerials 2025"),
    "pinellas": ("https://egis.pinellas.gov/gis/rest/services/Aerials2026/ImageServer/exportImage", "image", "Pinellas County Aerials 2026"),
    "pasco": ("https://pascogis.pascocountyfl.net/giswebi/rest/services/Aerials/Pasco_Vexcel_2026_1ft/ImageServer/exportImage", "image", "Pasco County Aerials 2026"),
    "sarasota": ("https://ags3.scgov.net/agsimg/rest/services/Imagery2020s/SC2026WM/ImageServer/exportImage", "image", "Sarasota County Aerials 2026"),
    "manatee": ("https://www.mymanatee.org/gisimg/rest/services/2025/AERIAL_2025_RGB/ImageServer/exportImage", "image", "Manatee County Aerials 2025"),
}
CACHED_SLUGS = {"hillsborough", "pinellas", "pasco", "sarasota", "manatee"}
GEO_CACHE = Path(__file__).resolve().parent / "short_sale_geo_cache.json"
FDOR_PARCELS = "https://services9.arcgis.com/Gh9awoU677aKree0/arcgis/rest/services/Florida_Statewide_Cadastral/FeatureServer/0/query"
CENSUS = "https://geocoding.geo.census.gov/geocoder/locations/onelineaddress"
ESRI_HOTLINK = ESRI_URL = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/export"
ESRI = ("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/export", "export", "Esri World Imagery")
MANATEE_PARCELS = "https://gis.manateepao.gov/arcgis/rest/services/Website/WebLayers/MapServer/0/query"
MANATEE_PHOTO = "https://www.manateepao.gov/photo.server/"
PINELLAS_PARCELS = "https://egis.pinellas.gov/gis/rest/services/PublicWebGIS/Parcels/MapServer/1/query"

_last = [0.0]
_net_fail = [0]  # counts requests that failed for network/server reasons (not a clean 'no image' answer)


def _get(url, params=None, retries=RETRIES):
    """GET with throttle + retries. Returns bytes or None. Never raises."""
    if params:
        url = url + ("&" if "?" in url else "?") + urllib.parse.urlencode(params)
    for attempt in range(retries):
        wait = THROTTLE_S - (time.time() - _last[0])
        if wait > 0:
            time.sleep(wait)
        _last[0] = time.time()
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "image/jpeg,image/*;q=0.8,application/json"})
            with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
                data = r.read(6_000_000)
                return data
        except urllib.error.HTTPError as e:
            if e.code in (400, 401, 403, 404):  # permanent: do not hammer the server
                return None
        except Exception:
            pass
        time.sleep(2 * (attempt + 1))
    _net_fail[0] += 1
    return None


def _json(url, params):
    d = _get(url, params)
    if not d:
        return None
    try:
        return json.loads(d.decode("utf-8", "replace"))
    except Exception:
        return None


def _save_jpeg(data, dest, min_std=None):
    """Validate + compress like images/parcels (max 800px, JPEG q82). Returns True on success."""
    try:
        from PIL import Image, ImageStat
        im = Image.open(io.BytesIO(data))
        im.load()
        if im.width < 200 or im.height < 150:
            return False
        im = im.convert("RGB")
        if min_std is not None:  # reject blank/uniform tiles (e.g. "no data" white squares)
            if max(ImageStat.Stat(im.convert("L")).stddev) < min_std:
                return False
        if max(im.size) > IMAGE_MAX_PX:
            im.thumbnail((IMAGE_MAX_PX, IMAGE_MAX_PX), Image.LANCZOS)
        dest.parent.mkdir(parents=True, exist_ok=True)
        tmp = dest.with_suffix(".tmp")
        im.save(tmp, "JPEG", quality=IMAGE_JPEG_QUALITY, optimize=True, progressive=True)
        tmp.replace(dest)
        return True
    except Exception:
        return False


def _bbox(lat, lon, half=AERIAL_HALF_M):
    dlat = half / 111320.0
    dlon = half / (111320.0 * max(0.2, math.cos(math.radians(lat))))
    return f"{lon - dlon:.7f},{lat - dlat:.7f},{lon + dlon:.7f},{lat + dlat:.7f}"


def _aerial(svc, lat, lon, dest):
    url, kind, label = svc
    p = {"bbox": _bbox(lat, lon), "bboxSR": 4326, "imageSR": 3857, "size": f"{AERIAL_PX},{AERIAL_PX}", "format": "jpg", "f": "image"}
    if kind == "export":
        p["transparent"] = "false"
    data = _get(url, p)
    if data and data[:2] == b"\xff\xd8" and len(data) >= MIN_BYTES and _save_jpeg(data, dest, min_std=14):
        return label
    return None


def manatee_photo(parcel_id, dest):
    """Appraiser building photo for a Manatee parcel (MCPAO WebLayers PARID -> photo.server file)."""
    pid = re.sub(r"[^0-9A-Za-z]", "", str(parcel_id or ""))
    if not pid:
        return False
    for cand in dict.fromkeys([pid, pid.lstrip("0"), pid.zfill(10)]):
        d = _json(MANATEE_PARCELS, {"where": f"PARID='{cand}'", "outFields": "BLDG_R1_PHOTOFLAG,BLDG_R1_PHOTOPATH,BLDG_C1_PHOTOFLAG,BLDG_C1_PHOTOPATH", "returnGeometry": "false", "f": "json"})
        feats = (d or {}).get("features") or []
        if not feats:
            continue
        a = feats[0].get("attributes") or {}
        for flag, path in (("BLDG_R1_PHOTOFLAG", "BLDG_R1_PHOTOPATH"), ("BLDG_C1_PHOTOFLAG", "BLDG_C1_PHOTOPATH")):
            pth = a.get(path) or ""
            m = re.search(r"Photos[\\/]+([0-9A-Za-z]{2})[\\/]+([0-9A-Za-z-]+\.jpe?g)$", pth, re.I)
            if (a.get(flag) or "").upper().startswith("Y") and m:
                data = _get(MANATEE_PHOTO + urllib.parse.quote(f"{m.group(1)}/{m.group(2)}"))
                if data and data[:2] == b"\xff\xd8" and _save_jpeg(data, dest):
                    return True
        return False
    return False


def pinellas_centroid(parcel_id):
    """lat/lon of a Pinellas parcel from the county parcel layer (for condo units that have a parcel id but no coordinates)."""
    p = re.sub(r"[^0-9]", "", str(parcel_id or ""))
    parts = str(parcel_id or "").split("-")
    if len(parts) == 6:  # SS-TT-RR-SUBDIV-BLOCK-LOT -> STRAP RR TT SS SUBDIV BLOCK LOT
        strap = parts[2] + parts[1] + parts[0] + parts[3] + parts[4] + parts[5]
    elif len(p) == 18:
        strap = p
    else:
        return None
    d = _json(PINELLAS_PARCELS, {"where": f"STRAP='{strap}'", "outFields": "STRAP", "returnGeometry": "true", "outSR": 4326, "f": "json"})
    feats = (d or {}).get("features") or []
    try:
        pts = [pt for ring in feats[0]["geometry"]["rings"] for pt in ring]
        xs, ys = [q[0] for q in pts], [q[1] for q in pts]
        return (min(ys) + max(ys)) / 2, (min(xs) + max(xs)) / 2
    except Exception:
        return None


def _load_geo():
    try:
        return json.loads(GEO_CACHE.read_text(encoding="utf-8"))
    except Exception:
        return {}


def _centroid(geom):
    try:
        pts = [pt for ring in geom["rings"] for pt in ring]
        xs, ys = [q[0] for q in pts], [q[1] for q in pts]
        return (min(ys) + max(ys)) / 2, (min(xs) + max(xs)) / 2
    except Exception:
        return None


def fdor_centroid(parcel_id):
    """Parcel centroid from the Florida DOR statewide cadastral layer (exact PARCEL_ID match, a few formats)."""
    raw = str(parcel_id or "").strip()
    if not raw:
        return None
    cands = [raw, re.sub(r"\s+", "", raw), re.sub(r"[^0-9A-Za-z]", "", raw)]
    for c in dict.fromkeys(cands):
        d = _json(FDOR_PARCELS, {"where": "PARCEL_ID='%s'" % c.replace("'", ""), "outFields": "PARCEL_ID", "returnGeometry": "true",
                                 "outSR": 4326, "f": "json"})
        feats = (d or {}).get("features") or []
        if len(feats) == 1:
            g = _centroid(feats[0].get("geometry") or {})
            if g and 24 < g[0] < 31.5 and -88 < g[1] < -79.5:
                return g, "FL DOR statewide parcels"
    return None


def census_geocode(address, city, zipc):
    if not address:
        return None
    a = ", ".join(str(x) for x in (address, city, "FL " + str(zipc or "")) if x)
    d = _json(CENSUS, {"address": a, "benchmark": "Public_AR_Current", "format": "json"})
    try:
        m = d["result"]["addressMatches"]
        if m:
            lat, lon = float(m[0]["coordinates"]["y"]), float(m[0]["coordinates"]["x"])
            if 24 < lat < 31.5 and -88 < lon < -79.5:
                return (lat, lon), "US Census geocoder"
    except Exception:
        pass
    return None


def locate(j, geo, today):
    """lat/lon for a listing without coordinates (cached). Returns (lat, lon) or None."""
    lid = j["id"]
    ent = geo.get(lid)
    if ent and ent.get("lat") is not None:
        return ent["lat"], ent["lon"]
    if ent and ent.get("lat") is None:
        try:
            if (today - dt.date.fromisoformat(ent.get("checked", "1970-01-01"))).days < RETRY_NONE_DAYS:
                return None
        except Exception:
            pass
    r = fdor_centroid(j.get("parcel_id")) or census_geocode(j.get("address"), j.get("city"), j.get("zip"))
    if r:
        (lat, lon), src = r
        geo[lid] = {"lat": round(lat, 7), "lon": round(lon, 7), "source": src, "checked": today.isoformat()}
        return lat, lon
    geo[lid] = {"lat": None, "lon": None, "checked": today.isoformat()}
    return None


def esri_hotlink(lat, lon):
    return ESRI_URL + "?" + urllib.parse.urlencode({
        "bbox": _bbox(float(lat), float(lon)), "bboxSR": 4326, "imageSR": 3857, "size": "480,360",
        "format": "jpg", "f": "image", "transparent": "false"})


def _load_manifest():
    try:
        return json.loads(MANIFEST.read_text(encoding="utf-8"))
    except Exception:
        return {}


def _safe_name(i):
    return re.sub(r"[^A-Za-z0-9._-]", "_", str(i))


def run(jobs, log=print):
    """jobs: [{id, county_slug, parcel_id, lat, lon}]. Returns {id: (rel_path, image_type, image_source)} for ids with an image.
    Never raises."""
    result = {}
    try:
        IMG_DIR.mkdir(parents=True, exist_ok=True)
        man = _load_manifest()
        geo = _load_geo()
        today = dt.date.today()
        t0 = time.time()
        stats = {"reused": 0, "building_photo": 0, "aerial": 0, "none": 0, "skipped_recent_none": 0, "deferred": 0}
        for j in jobs:
            try:
                lid = j["id"]
                name = _safe_name(lid)
                rel = f"images/short-sales/{name}.jpg"
                dest = ROOT / rel
                ent = man.get(lid)
                if ent and ent.get("type") in ("building_photo", "aerial") and dest.is_file() and dest.stat().st_size >= 1000:
                    result[lid] = (rel, ent["type"], ent["source"])
                    stats["reused"] += 1
                    continue
                if ent and ent.get("type") == "none" and ent.get("note") == "no coordinates" and not ent.get("geo_tried"):
                    ent = None  # retry once with the geocoding fallback (parcel centroid / Census address)
                    geo_retry = True
                else:
                    geo_retry = False
                if ent and ent.get("type") == "none":
                    try:
                        age = (today - dt.date.fromisoformat(ent.get("checked", "1970-01-01"))).days
                    except Exception:
                        age = 999
                    if age < RETRY_NONE_DAYS:
                        stats["skipped_recent_none"] += 1
                        continue
                if time.time() - t0 > TIME_BUDGET_S:
                    stats["deferred"] += 1
                    continue
                fails0 = _net_fail[0]
                slug = j.get("county_slug")
                lat, lon = j.get("lat"), j.get("lon")
                typ = src = None
                if slug not in CACHED_SLUGS:
                    # statewide: hotlinked Esri aerial, nothing stored in the repo
                    if lat is None or lon is None:
                        c = locate(j, geo, today)
                        if c:
                            lat, lon = c
                    if lat is not None and lon is not None:
                        result[lid] = (esri_hotlink(lat, lon), "aerial", "Esri World Imagery")
                        stats["hotlinked"] = stats.get("hotlinked", 0) + 1
                    else:
                        stats["none"] += 1
                    continue
                if slug == "manatee" and j.get("parcel_id") and manatee_photo(j["parcel_id"], dest):
                    typ, src = "building_photo", "Manatee County Property Appraiser"
                if not typ:
                    if (lat is None or lon is None) and slug == "pinellas" and j.get("parcel_id"):
                        c = pinellas_centroid(j["parcel_id"])
                        if c:
                            lat, lon = c
                    if lat is None or lon is None:
                        c = locate(j, geo, today)
                        if c:
                            lat, lon = c
                    if lat is not None and lon is not None:
                        label = None
                        if slug in AERIALS:
                            label = _aerial(AERIALS[slug], float(lat), float(lon), dest)
                        if not label:
                            label = _aerial(ESRI, float(lat), float(lon), dest)
                        if label:
                            typ, src = "aerial", label
                if typ:
                    man[lid] = {"type": typ, "source": src, "parcel_id": j.get("parcel_id"), "county": slug, "checked": today.isoformat()}
                    result[lid] = (rel, typ, src)
                    stats[typ] += 1
                elif _net_fail[0] > fails0:
                    stats["deferred"] += 1  # a county server was unreachable: do not record 'none', try again next run
                else:
                    man[lid] = {"type": "none", "parcel_id": j.get("parcel_id"), "county": slug, "checked": today.isoformat(),
                                "note": "no coordinates" if lat is None or lon is None else "no usable image", "geo_tried": True}
                    stats["none"] += 1
            except Exception as e:  # one bad listing never stops the rest
                log(f"short sale images: {j.get('id')}: {e}")
        # listings removed from the source (closed / off-market) leave no trace: drop their cached image,
        # manifest row and geocode entry.
        try:
            live_ids = {str(j["id"]) for j in jobs}
            removed = 0
            if live_ids:
                for lid in [k for k in man if str(k) not in live_ids]:
                    f = IMG_DIR / f"{_safe_name(lid)}.jpg"
                    if f.is_file():
                        f.unlink()
                    del man[lid]
                    removed += 1
                for f in IMG_DIR.glob("*.jpg"):
                    if f.stem not in {_safe_name(i) for i in live_ids}:
                        f.unlink()
                        removed += 1
                for lid in [k for k in geo if str(k) not in live_ids]:
                    del geo[lid]
                    removed += 1
            if removed:
                stats["removed_stale"] = removed
        except Exception as e:  # noqa: BLE001
            log(f"short sale images: cleanup skipped ({e})")
        try:
            MANIFEST.write_text(json.dumps(man, indent=1, sort_keys=True) + "\n", encoding="utf-8")
        except Exception:
            pass
        try:
            GEO_CACHE.write_text(json.dumps(geo, indent=1, sort_keys=True) + "\n", encoding="utf-8")
        except Exception:
            pass
        log("short sale images: " + ", ".join(f"{k} {v}" for k, v in stats.items()))
    except Exception as e:
        log(f"short sale images: skipped ({e})")
    return result
