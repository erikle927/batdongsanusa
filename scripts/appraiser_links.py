#!/usr/bin/env python3
"""Fix broken Property Appraiser links in the built site data (auctions.json and by_county/*.json).

1. Hillsborough: the source data builds https://gis.hcpafl.org/propertysearch/#/parcel/basic/<10-digit FOLIO>,
   but HCPA's #/parcel/basic/<id> route takes the PIN (strap), so the folio form shows "Cannot read property".
   Fix: folio -> PIN through https://gis.hcpafl.org/CommonServices/property/search/BasicSearch?folio=<folio>
   (the PIN is kept only when the result's folio matches exactly). The folio -> PIN map is cached in
   scripts/hcpa_folio_pin_cache.json, so later rebuilds only look up new folios. Lookups are sequential with a
   small delay. If a folio cannot be mapped, the link becomes the HCPA search results page for that folio
   (https://gis.hcpafl.org/propertysearch/#/search/basic/folio=<folio>), which lists the parcel, instead of
   the broken deep link. A link that already uses a PIN (letters in it) is left alone.
2. Pasco (search.pascopa.com) and Sarasota (sc-pa.com): the source data uses http://, and both hosts answer
   http with HTTP 500; https works and opens the right parcel. http -> https for those two hosts.

Never raises: a failure leaves the links as they were and prints a warning.
"""
import json
import re
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

SCRIPTS = Path(__file__).resolve().parent
CACHE = SCRIPTS / "hcpa_folio_pin_cache.json"
BASIC = "https://gis.hcpafl.org/CommonServices/property/search/BasicSearch"
HCPA_PIN_URL = "https://gis.hcpafl.org/propertysearch/?usefullsite=true#/parcel/basic/{pin}"
HCPA_SEARCH_URL = "https://gis.hcpafl.org/propertysearch/?usefullsite=true#/search/basic/folio={folio}"
HCPA_RE = re.compile(r"^https?://gis\.hcpafl\.org/propertysearch/(?:\?[^#]*)?#/parcel/basic/([^/?#&]+)$", re.I)
HCPA_SEARCH_RE = re.compile(r"^https?://gis\.hcpafl\.org/propertysearch/(?:\?[^#]*)?#/search/basic/folio=([^&#]+)$", re.I)
UPGRADE_HOSTS = ("search.pascopa.com", "www.sc-pa.com", "sc-pa.com")
DELAY_S = 0.6
UA = "batdongsanusa-rebuild/1.0 (https://batdongsanusa.com)"


def _load_cache():
    try:
        d = json.loads(CACHE.read_text(encoding="utf-8"))
        return d if isinstance(d, dict) else {}
    except Exception:
        return {}


def _save_cache(cache):
    try:
        CACHE.write_text(json.dumps(cache, indent=1, sort_keys=True) + "\n", encoding="utf-8")
    except Exception as e:
        print(f"appraiser links: could not write cache: {e}", file=sys.stderr)


def lookup_pin(folio):
    """Return the HCPA PIN for a 10-digit folio, '' if HCPA has no matching record, None on a network error."""
    url = BASIC + "?" + urllib.parse.urlencode({"folio": folio})
    for attempt in range(3):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/json"})
            with urllib.request.urlopen(req, timeout=30) as r:
                data = json.loads(r.read().decode("utf-8", "replace"))
            if not isinstance(data, list):
                return ""
            for row in data:
                if str(row.get("folio") or "").strip() == folio and row.get("pin"):
                    return str(row["pin"]).strip()
            return ""
        except Exception:
            time.sleep(2 * (attempt + 1))
    return None


def fix_listings(listings, cache, stats):
    for l in listings:
        u = l.get("appraiser_url")
        if not isinstance(u, str) or not u:
            continue
        m = HCPA_RE.match(u.strip())
        if m:
            ident = m.group(1).strip()
            if re.fullmatch(r"\d{10}", ident):
                stats["hillsborough_seen"] += 1
                pin = cache.get(ident, {}).get("pin")
                if not pin:  # new folio, or an earlier miss (retried each rebuild, in case HCPA adds it)
                    pin = lookup_pin(ident)
                    time.sleep(DELAY_S)
                    if pin is not None:  # cache successes and confirmed misses, not network errors
                        cache[ident] = {"pin": pin, "checked": time.strftime("%Y-%m-%d")}
                    stats["lookups"] += 1
                if pin:
                    l["appraiser_url"] = HCPA_PIN_URL.format(pin=pin)
                    stats["hillsborough_pin"] += 1
                else:
                    l["appraiser_url"] = HCPA_SEARCH_URL.format(folio=ident)
                    stats["hillsborough_search_fallback"] += 1
            else:
                # already a PIN: make sure the mobile redirect is turned off
                new_u = HCPA_PIN_URL.format(pin=ident)
                if new_u != u:
                    l["appraiser_url"] = new_u
                    stats["hillsborough_usefullsite_added"] = stats.get("hillsborough_usefullsite_added", 0) + 1
                stats["hillsborough_already_pin"] += 1
            continue
        ms = HCPA_SEARCH_RE.match(u.strip())
        if ms:
            new_u = HCPA_SEARCH_URL.format(folio=ms.group(1))
            if new_u != u:
                l["appraiser_url"] = new_u
                stats["hillsborough_search_usefullsite_added"] = stats.get("hillsborough_search_usefullsite_added", 0) + 1
            continue
        if u.lower().startswith("http://"):
            host = urllib.parse.urlparse(u).netloc.lower()
            if host in UPGRADE_HOSTS:
                l["appraiser_url"] = "https://" + u[7:]
                stats[f"https_{host}"] = stats.get(f"https_{host}", 0) + 1


def run(outdir):
    outdir = Path(outdir)
    stats = {"hillsborough_seen": 0, "lookups": 0, "hillsborough_pin": 0, "hillsborough_search_fallback": 0,
             "hillsborough_already_pin": 0}
    try:
        cache = _load_cache()
        files = [outdir / "auctions.json"] + sorted((outdir / "by_county").glob("*.json"))
        for f in files:
            if not f.is_file() or f.name == "index.json":
                continue
            doc = json.loads(f.read_text(encoding="utf-8"))
            rows = doc.get("listings") if isinstance(doc, dict) else doc
            if not isinstance(rows, list):
                continue
            before = json.dumps(rows, sort_keys=True)
            fix_listings(rows, cache, stats)
            if json.dumps(rows, sort_keys=True) != before:
                # keep the file's formatting style (compact vs pretty)
                txt = f.read_text(encoding="utf-8")
                pretty = "\n  " in txt[:200]
                f.write_text(json.dumps(doc, ensure_ascii=False, indent=2 if pretty else None,
                                        separators=None if pretty else (",", ":")) + ("\n" if txt.endswith("\n") else ""),
                             encoding="utf-8")
        _save_cache(cache)
    except Exception as e:
        print(f"appraiser links: skipped ({e})", file=sys.stderr)
    print("appraiser links: " + ", ".join(f"{k} {v}" for k, v in stats.items() if v))
    return stats


if __name__ == "__main__":
    run(sys.argv[1] if len(sys.argv) > 1 else SCRIPTS.parent / "data")
