#!/usr/bin/env python3
"""Build data/tax_certificates.json for chung-chi-thue.html (Property Tax Certificates / real estate liens).

What is ingested (PUBLIC, UNAUTHENTICATED, OFFICIAL data only):
  * Sarasota County Tax Collector publishes its county-held certificates as a PDF:
        https://www.sarasotataxcollector.gov/files/docs/CountyHeldCertificates.pdf
    It is downloaded, converted with `pdftotext -layout` and parsed. Each row: account (parcel), certificate
    year + number, assessed value, face amount, interest rate, tax year, accrued interest, $6.25 fee and the
    purchase price as of the list date. Situs address / property use are then read (throttled, cached in
    scripts/sarasota_parcel_cache.json) from the Sarasota County Property Appraiser's public parcel page
    (https://www.sc-pa.com/propertysearch/parcel/<id>; robots.txt allows it, Crawl-delay 1s is honoured).

What is NOT ingested, on purpose:
  * Pinellas, Hillsborough, Pasco, Hernando: their county-held certificates live on LienHub / RealAuction /
    county-taxes.com, which sit behind a Cloudflare browser check and/or require a registered bidder login.
    We do not bypass bot protection and we never invent data, so those counties get `list_status:"links_only"`
    with official links and a note.

Hillsborough appraiser links reuse scripts/appraiser_links.py (usefullsite=true + PIN form) via appraiser_url();
there are no Hillsborough certificate rows today, so it is only exercised if a Hillsborough list ever appears.

The script never fails the rebuild: on any error the previous data/tax_certificates.json rows for a county are
kept (marked stale) and the exit code is 0. `generated_at` only changes when the content changes, so a rebuild
that finds nothing new leaves the file byte-identical (nothing to revert before committing).

Usage:  python3 scripts/build_tax_certificates.py [--no-fetch-parcels] [--check-links]
"""
import datetime as dt
import html
import json
import re
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
ROOT = HERE.parent
OUT = ROOT / "data" / "tax_certificates.json"
PARCEL_CACHE = HERE / "sarasota_parcel_cache.json"

UA = "batdongsanusa-rebuild/1.0 (https://batdongsanusa.com)"
BROWSER_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36"
SARASOTA_PDF = "https://www.sarasotataxcollector.gov/files/docs/CountyHeldCertificates.pdf"
SARASOTA_PAGE = "https://www.sarasotataxcollector.gov/services/tax-services/property-tax/tax-cert-sale"
SARASOTA_PA = "https://www.sc-pa.com/propertysearch/parcel/{id}"
PARCEL_DELAY_S = 1.1
MAX_NEW_PARCELS_PER_RUN = 400

# ---------------------------------------------------------------------------------------------------------
# County facts. Every fact below was read from the county's own pages (or LienHub's own county pages) on
# 2026-12-10; see DEPLOY.md for how to re-verify. Dates are only filled when the county publishes one.
# ---------------------------------------------------------------------------------------------------------
LIENHUB_SCHEDULE = "https://lienhub.com/doc/certsales/schedule"
COUNTIES = [
    {
        "slug": "pinellas", "name": "Pinellas",
        "platform": "RealAuction",
        "platform_vi": "RealTaxLien / RealAuction theo trang Tax Collector (Pinellas không có trong danh sách quận và lịch bán 2026 của LienHub)",
        "platform_en": "RealTaxLien / RealAuction per the Tax Collector's page (Pinellas is not on LienHub's county list or 2026 sale schedule)",
        "sale_2027": {"date": "2027-05-28", "vi": "Thứ Sáu 28/05/2027 (ngày do Tax Collector công bố)", "en": "Friday, May 28, 2027 (date published by the Tax Collector)",
                      "source": "https://pinellastaxcollector.gov/property-tax/property-taxes-in-pinellas-county/"},
        "county_held_vi": "Chứng chỉ không bán được sẽ chuyển cho quận (struck to county) và chỉ mở bán từ ngày làm việc đầu tiên của tháng 9 hằng năm. Đăng ký trên nền tảng bán của quận.",
        "county_held_en": "Unsold certificates are struck to the county and only open for purchase from the first business day of September. Register on the county's sale platform.",
        "list_note_vi": "Danh sách chứng chỉ do quận giữ nằm trong tài khoản nhà đầu tư trên nền tảng bán (cần đăng ký), nên chúng tôi không có danh sách công khai để hiển thị.",
        "list_note_en": "The county-held list sits inside the sale platform's investor account (registration required), so there is no public list to show.",
        "links": [
            {"vi": "Trang Tax Collector: chứng chỉ thuế & tax deed", "en": "Tax Collector: tax certificates & tax deeds", "url": "https://pinellastaxcollector.gov/property-tax/tax-certificate-and-tax-deed/", "primary": True},
            {"vi": "Ngày bán 2027 & thời hạn", "en": "2027 sale date & deadlines", "url": "https://pinellastaxcollector.gov/property-tax/property-taxes-in-pinellas-county/"},
            {"vi": "FAQ chứng chỉ thuế", "en": "Tax certificate FAQ", "url": "https://pinellastaxcollector.gov/property-tax/faq/#jump_tax_certificate_sale"},
        ],
    },
    {
        "slug": "hillsborough", "name": "Hillsborough",
        "platform": "LienHub",
        "platform_vi": "LienHub", "platform_en": "LienHub",
        "sale_2027": {"date": None, "vi": "Tháng 5/2027 (LienHub); luật yêu cầu bán trước hoặc đến ngày 1/6. Chưa công bố ngày cụ thể.", "en": "May 2027 (LienHub); state law requires the sale on or before June 1. Exact day not yet published.",
                      "source": "https://lienhub.com/county/hillsborough/certsale/main"},
        "county_held_vi": "Chứng chỉ không bán được chuyển cho quận; mua sau đợt bán, trên LienHub (đăng ký người mua). Phí xử lý $6,25.",
        "county_held_en": "Certificates not sold become county-held; buy them after the sale on LienHub (buyer registration). $6.25 processing fee.",
        "list_note_vi": "Danh sách chứng chỉ do quận giữ chỉ xem được trong LienHub / county-taxes.com (có kiểm tra trình duyệt hoặc yêu cầu đăng ký), nên chưa có danh sách công khai để hiển thị.",
        "list_note_en": "The county-held list is only viewable inside LienHub / county-taxes.com (browser check or registration), so there is no public list to show.",
        "links": [
            {"vi": "Tax Collector: Nhà đầu tư chứng chỉ thuế", "en": "Tax Collector: tax certificate investors", "url": "https://www.hillstaxfl.gov/taxes/tax-certificate/", "primary": True},
            {"vi": "Chứng chỉ do quận giữ (mua tại LienHub)", "en": "County-held certificates (buy on LienHub)", "url": "https://www.hillstaxfl.gov/taxes/tax-certificate/county-held-tax-certificates/"},
            {"vi": "Quy trình chứng chỉ thuế", "en": "Tax certificate process", "url": "https://www.hillstaxfl.gov/tax-certificate-process/"},
            {"vi": "Tóm tắt đợt bán gần nhất", "en": "Latest sale summary", "url": "https://www.hillstaxfl.gov/taxes/tax-certificate/sale-summary/"},
            {"vi": "LienHub – Hillsborough", "en": "LienHub – Hillsborough", "url": "https://lienhub.com/county/hillsborough"},
            {"vi": "Tra cứu chứng chỉ thuế (county-taxes.com)", "en": "Tax certificate search (county-taxes.com)", "url": "https://hillsborough.county-taxes.com/public"},
        ],
    },
    {
        "slug": "pasco", "name": "Pasco",
        "platform": "LienHub",
        "platform_vi": "LienHub", "platform_en": "LienHub",
        "sale_2027": {"date": None, "vi": "Tháng 5/2027 (LienHub); luật yêu cầu bán trước hoặc đến ngày 1/6. Chưa công bố ngày cụ thể.", "en": "May 2027 (LienHub); state law requires the sale on or before June 1. Exact day not yet published.",
                      "source": "https://lienhub.com/county/pasco/certsale/main"},
        "county_held_vi": "Chứng chỉ do quận giữ bán quanh năm theo thứ tự đến trước được trước, trên LienHub (mục County Owned Certificates).",
        "county_held_en": "County-held certificates are sold year-round, first come first served, on LienHub (County Owned Certificates).",
        "list_note_vi": "Danh sách chứng chỉ do quận giữ nằm trong LienHub (có kiểm tra trình duyệt), nên chưa có danh sách công khai để hiển thị.",
        "list_note_en": "The county-held list sits inside LienHub (browser check), so there is no public list to show.",
        "links": [
            {"vi": "Tax Collector: thông tin bán chứng chỉ thuế", "en": "Tax Collector: tax sale information", "url": "https://www.pascotaxes.com/taxes/tax-information/delinquent-real-estate-taxes/tax-sale-information/", "primary": True},
            {"vi": "Thuế bất động sản quá hạn", "en": "Delinquent real estate taxes", "url": "https://www.pascotaxes.com/taxes/tax-information/delinquent-real-estate-taxes/"},
            {"vi": "LienHub – Pasco (chứng chỉ do quận giữ)", "en": "LienHub – Pasco (county-owned certificates)", "url": "https://lienhub.com/county/pasco"},
        ],
    },
    {
        "slug": "sarasota", "name": "Sarasota",
        "platform": "LienHub",
        "platform_vi": "LienHub (đăng ký người mua từ đầu tháng 5; không yêu cầu đặt cọc)", "platform_en": "LienHub (bidder registration opens early May; no deposit required)",
        "sale_2027": {"date": None, "vi": "Tháng 5/2027 (LienHub); đăng ký người mua mở đầu tháng 5. Chưa công bố ngày cụ thể.", "en": "May 2027 (LienHub); bidder registration opens in early May. Exact day not yet published.",
                      "source": "https://lienhub.com/county/sarasota/certsale/main"},
        "county_held_vi": "Chứng chỉ không có người trả giá được chuyển cho quận ở mức 18%/năm và bán theo thứ tự đến trước được trước. Đọc Buyer Agreement của Tax Collector rồi gửi yêu cầu mua (biểu mẫu online hiện báo tạm đóng; hãy liên hệ văn phòng).",
        "county_held_en": "Certificates with no bid are struck to the county at 18%/yr and sold first come, first served. Read the Tax Collector's Buyer Agreement, then submit a purchase request (the online form currently says it is unavailable; contact the office).",
        "list_note_vi": "", "list_note_en": "",
        "list_source": {"vi": "Tax Collector Sarasota – danh sách chứng chỉ do quận giữ (PDF)", "en": "Sarasota Tax Collector – county-held certificate list (PDF)", "url": SARASOTA_PDF},
        "links": [
            {"vi": "Tax Collector: bán chứng chỉ thuế", "en": "Tax Collector: tax certificate sale", "url": SARASOTA_PAGE, "primary": True},
            {"vi": "Danh sách chứng chỉ do quận giữ (PDF)", "en": "County-held certificate list (PDF)", "url": SARASOTA_PDF},
            {"vi": "Yêu cầu mua chứng chỉ do quận giữ", "en": "County-held purchase request form", "url": "https://www.sarasotataxcollector.gov/prebuilt/onlineforms/CountyHeldCertificate.php"},
            {"vi": "LienHub – Sarasota", "en": "LienHub – Sarasota", "url": "https://lienhub.com/county/sarasota"},
        ],
    },
    {
        "slug": "hernando", "name": "Hernando (Spring Hill)",
        "platform": "LienHub",
        "platform_vi": "LienHub", "platform_en": "LienHub",
        "sale_2027": {"date": None, "vi": "Cuối tháng 5/2027 (Tax Collector: \"cuối tháng 5 hằng năm\"; LienHub: tháng 5/2027). Chưa công bố ngày cụ thể.", "en": "Late May 2027 (Tax Collector: \"the end of May every year\"; LienHub: May 2027). Exact day not yet published.",
                      "source": "https://www.hernandotax.us/property-taxes/delinquent-taxes/"},
        "county_held_vi": "Trang Tax Collector không có mục riêng cho chứng chỉ do quận giữ; hãy gọi văn phòng (352) 754-4180 để hỏi chứng chỉ chưa bán.",
        "county_held_en": "The Tax Collector's site has no dedicated county-held page; call the office at (352) 754-4180 to ask about unsold certificates.",
        "list_note_vi": "Không có danh sách chứng chỉ công khai trên trang của quận; mọi giao dịch qua LienHub (có kiểm tra trình duyệt / đăng ký).",
        "list_note_en": "There is no public certificate list on the county's site; everything runs through LienHub (browser check / registration).",
        "links": [
            {"vi": "Tax Collector: thuế quá hạn & bán chứng chỉ", "en": "Tax Collector: delinquent taxes & certificate sale", "url": "https://www.hernandotax.us/property-taxes/delinquent-taxes/", "primary": True},
            {"vi": "LienHub – Hernando", "en": "LienHub – Hernando", "url": "https://lienhub.com/county/hernando"},
            {"vi": "Hướng dẫn LienHub (Grant Street)", "en": "LienHub user guide (Grant Street)", "url": "https://support.grantstreet.com/wiki/spaces/LHD/overview"},
        ],
    },
]
FEATURED = {c["slug"] for c in COUNTIES}
SCRIPTS_DIR = Path(__file__).resolve().parent
LIENHUB_SLUG = {"indian-river": "indianriver", "miami-dade": "miamidade", "santa-rosa": "santarosa", "st-lucie": "stlucie"}
STATUTE_432 = "https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0100-0199/0197/Sections/0197.432.html"


def _md(d):
    """'5/27/26 8:30 AM' -> ('2026-05-27', '27/05/2026', 'May 27, 2026')."""
    m = re.match(r"(\d+)/(\d+)/(\d+)", d or "")
    if not m:
        return None
    mo, da, yy = int(m.group(1)), int(m.group(2)), 2000 + int(m.group(3))
    months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
    return f"{yy:04d}-{mo:02d}-{da:02d}", f"{da:02d}/{mo:02d}/{yy}", f"{months[mo - 1]} {da}, {yy}"


def statewide_counties():
    """All 67 counties: the 5 hand-researched entries above plus a generated entry for every other county.

    Sources: LienHub's county list (31 Florida counties) and 2026 Certificate Sale Schedule
    (scripts/lienhub_2026_schedule.json, from https://lienhub.com/doc/certsales/schedule, read 2026-12-10), and the
    Tax Collector home pages from Florida DOR's Local Officials directory (scripts/fl_county_offices.json).
    Counties not on LienHub are marked "platform not verified" (we could not confirm RealTaxLien/other from here).
    """
    try:
        offices = json.loads((SCRIPTS_DIR / "fl_county_offices.json").read_text(encoding="utf-8"))["counties"]
    except Exception:  # noqa: BLE001
        return [dict(c, featured=True) for c in COUNTIES]
    try:
        sched = json.loads((SCRIPTS_DIR / "lienhub_2026_schedule.json").read_text(encoding="utf-8"))
    except Exception:  # noqa: BLE001
        sched = {}
    by_slug = {c["slug"]: c for c in COUNTIES}
    out = []
    for o in offices:
        slug, name = o["slug"], o["county"]
        sc = sched.get(name)
        s26 = None
        if sc:
            f = _md(sc.get("first"))
            if f:
                s26 = {"date": f[0], "format": sc.get("format"), "min_deposit": sc.get("min_deposit"), "batches": sc.get("batches"),
                       "vi": f"{f[1]} (đợt đầu, {sc.get('format')}, đặt cọc tối thiểu {sc.get('min_deposit')})",
                       "en": f"{f[2]} (first batch, {sc.get('format')} bidding, min deposit {sc.get('min_deposit')})",
                       "source": LIENHUB_SCHEDULE}
        if slug in by_slug:
            row = json.loads(json.dumps(by_slug[slug]))
            row["featured"] = True
        elif sc:
            hub = "https://lienhub.com/county/" + LIENHUB_SLUG.get(slug, slug)
            row = {
                "slug": slug, "name": name, "platform": "LienHub", "platform_vi": "LienHub", "platform_en": "LienHub",
                "sale_2027": {"date": None,
                              "vi": "Chưa công bố. Luật Florida: đợt bán bắt đầu trước hoặc vào ngày 1/6 (năm 2026 bắt đầu " + f[1] + ").",
                              "en": "Not announced yet. Florida law: the sale starts on or before June 1 (in 2026 it began " + f[2] + ").",
                              "source": LIENHUB_SCHEDULE},
                "county_held_vi": "Chứng chỉ không bán được chuyển cho quận; hỏi Tax Collector hoặc xem trang LienHub của quận.",
                "county_held_en": "Unsold certificates become county-held; ask the Tax Collector or see the county's LienHub page.",
                "list_note_vi": "Danh sách nằm trong LienHub (cần đăng ký), nên chúng tôi không có danh sách công khai.",
                "list_note_en": "The list sits inside LienHub (registration required), so there is no public list to show.",
                "links": [
                    {"vi": f"Tax Collector {name}", "en": f"{name} Tax Collector", "url": o["tax_collector_site"], "primary": True},
                    {"vi": f"LienHub – {name}", "en": f"LienHub – {name}", "url": hub},
                ],
            }
        else:
            row = {
                "slug": slug, "name": name, "platform": None,
                "platform_vi": "Chưa xác minh (không có trong danh sách LienHub; hỏi Tax Collector, nhiều quận dùng RealTaxLien hoặc bán tại chỗ)",
                "platform_en": "Not verified (not on LienHub's list; ask the Tax Collector, many counties use RealTaxLien or an in-person sale)",
                "sale_2027": {"date": None,
                              "vi": "Chưa rõ. Luật Florida: đợt bán bắt đầu trước hoặc vào ngày 1/6.",
                              "en": "Unknown. Florida law: the sale starts on or before June 1.",
                              "source": STATUTE_432},
                "county_held_vi": "Hỏi văn phòng Tax Collector về chứng chỉ do quận giữ.",
                "county_held_en": "Ask the Tax Collector's office about county-held certificates.",
                "list_note_vi": "Chúng tôi không tìm thấy danh sách công khai cho quận này.",
                "list_note_en": "We found no public list for this county.",
                "links": [{"vi": f"Tax Collector {name}", "en": f"{name} Tax Collector", "url": o["tax_collector_site"], "primary": True}],
            }
        row.setdefault("featured", False)
        row["sale_2026"] = s26
        row["tax_collector_site"] = o["tax_collector_site"]
        if row.get("name", "").startswith("Hernando"):
            row["name"] = "Hernando"
        out.append(row)
    out.sort(key=lambda r: r["name"])
    return out


GENERAL_LINKS = [
    {"vi": "Lịch bán chứng chỉ của LienHub", "en": "LienHub certificate sale schedules", "url": LIENHUB_SCHEDULE},
    {"vi": "Florida Statutes chương 197", "en": "Florida Statutes chapter 197", "url": "https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0100-0199/0197/0197.html"},
]

# --------------------------------------------------------------------------------------------------------
def log(*a):
    print("[tax-certs]", *a, flush=True)


def fetch(url, ua=UA, timeout=60, binary=False):
    req = urllib.request.Request(url, headers={"User-Agent": ua, "Accept": "*/*"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        data = r.read()
        return (data, dict(r.headers)) if binary else data.decode("utf-8", "replace")


def appraiser_url(county_slug, parcel_id, folio=None):
    """Appraiser link per county. Hillsborough reuses appraiser_links.py (usefullsite=true + PIN form)."""
    if county_slug == "sarasota":
        return SARASOTA_PA.format(id=parcel_id)
    if county_slug == "hillsborough":
        import appraiser_links as al
        folio = folio or parcel_id
        pin = al.lookup_pin(folio) if hasattr(al, "lookup_pin") else None
        return al.HCPA_PIN_URL.format(pin=pin) if pin else al.HCPA_SEARCH_URL.format(folio=folio)
    return None


# ---- Sarasota PDF ------------------------------------------------------------------------------------
ROW_RE = re.compile(
    r"^\s*(\d{10})\s+(\d{4})\s+(\d+)\s+([\d,]+)\s+\$([\d,]+\.\d\d)\s+(\d+(?:\.\d+)?)\s+(\d{4})\s+\$([\d,]+\.\d\d)\s+([\d.]+)\s+\$([\d,]+\.\d\d)\s*$")


def money(s):
    return round(float(s.replace(",", "")), 2)


def parse_sarasota_pdf(text, list_date):
    certs, section, accr_pct = [], None, None
    skipped = []
    for ln in text.splitlines():
        m = re.match(r"\s*(\d{4}) CERTIFICATES\s*$", ln)
        if m:
            section = int(m.group(1)); continue
        m = re.search(r"TAX YEAR\s+([\d.]+)%", ln)
        if m:
            accr_pct = float(m.group(1)); continue
        m = ROW_RE.match(ln)
        if not m:
            if re.match(r"\s*\d{10}\b", ln):
                skipped.append(ln.strip())
            continue
        acct, cyear, cno, av, face, rate, tyear, accr, fee, price = m.groups()
        cyear = int(cyear)
        if section and cyear != section:
            skipped.append(ln.strip()); continue
        face_v, accr_v, fee_v, price_v = money(face), money(accr), money(fee), money(price)
        # sanity: purchase price = face + accrued interest + fee (rounded to cents)
        if abs(face_v + accr_v + fee_v - price_v) > 0.02:
            skipped.append(ln.strip()); continue
        certs.append({
            "id": f"sarasota-{cyear}-{cno}",
            "county_slug": "sarasota", "county": "Sarasota",
            "parcel_id": acct, "cert_year": cyear, "cert_no": int(cno),
            "tax_year": int(tyear),
            "assessed_value": int(av.replace(",", "")),
            "face_amount": face_v, "interest_rate": float(rate),
            "accrued_interest": accr_v, "accrued_pct": accr_pct, "fee": fee_v,
            "purchase_price": price_v, "price_as_of": list_date,
            "expires_year": cyear + 7,
        })
    if skipped:
        log("sarasota: skipped %d unparsable/inconsistent rows, e.g. %r" % (len(skipped), skipped[:2]))
    return certs


def sarasota_certificates():
    data, headers = fetch(SARASOTA_PDF, binary=True)
    if not data.startswith(b"%PDF"):
        raise RuntimeError("Sarasota county-held list did not return a PDF")
    with tempfile.TemporaryDirectory() as td:
        pdf = Path(td) / "ch.pdf"
        pdf.write_bytes(data)
        txt = subprocess.run(["pdftotext", "-layout", str(pdf), "-"], capture_output=True, text=True, timeout=120, check=True).stdout
        info = subprocess.run(["pdfinfo", str(pdf)], capture_output=True, text=True, timeout=60).stdout
    list_date = None
    m = re.search(r"CreationDate:\s+\w+ (\w+) +(\d+) [\d:]+ (\d{4})", info)
    if m:
        try:
            list_date = dt.datetime.strptime(f"{m.group(1)} {m.group(2)} {m.group(3)}", "%b %d %Y").date().isoformat()
        except ValueError:
            pass
    modified = headers.get("Last-Modified") or headers.get("last-modified")
    if not list_date and modified:
        try:
            list_date = dt.datetime.strptime(modified, "%a, %d %b %Y %H:%M:%S %Z").date().isoformat()
        except ValueError:
            pass
    certs = parse_sarasota_pdf(txt, list_date)
    if not certs:
        raise RuntimeError("no rows parsed from the Sarasota PDF")
    return certs, list_date, modified


def load_json(path, default):
    try:
        return json.loads(Path(path).read_text(encoding="utf-8"))
    except Exception:
        return default


def clean(s):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", s or ""))).strip()


def read_sarasota_parcel(parcel_id):
    page = fetch(SARASOTA_PA.format(id=parcel_id), ua=BROWSER_UA, timeout=45)
    txt = clean(re.sub(r"<script.*?</script>|<style.*?</style>", "", page, flags=re.S))
    if "Property Record Information" not in txt:
        raise RuntimeError("unexpected parcel page")
    sit = re.search(r"Situs Address:\s*(.*?)\s*Land Area:", txt)
    use = re.search(r"Property Use:\s*(.*?)\s*Status\b", txt)
    return {"situs": sit.group(1).strip() if sit else None, "use": use.group(1).strip() if use else None}


def enrich_sarasota(certs, fetch_parcels=True):
    cache = load_json(PARCEL_CACHE, {})
    ids = sorted({c["parcel_id"] for c in certs})
    todo = [i for i in ids if i not in cache]
    if fetch_parcels and todo:
        log(f"sarasota: reading {min(len(todo), MAX_NEW_PARCELS_PER_RUN)} of {len(todo)} uncached parcels from the property appraiser (throttled {PARCEL_DELAY_S}s)")
        fails = 0
        for n, pid in enumerate(todo[:MAX_NEW_PARCELS_PER_RUN]):
            try:
                rec = read_sarasota_parcel(pid)
                rec["fetched"] = dt.date.today().isoformat()
                cache[pid] = rec
                fails = 0
            except Exception as e:  # noqa: BLE001
                fails += 1
                log(f"  {pid}: {e}")
                if fails >= 5:
                    log("  too many consecutive failures, stopping parcel lookups for this run")
                    break
            time.sleep(PARCEL_DELAY_S)
            if (n + 1) % 25 == 0:
                PARCEL_CACHE.write_text(json.dumps(cache, indent=0, sort_keys=True), encoding="utf-8")
        PARCEL_CACHE.write_text(json.dumps(cache, indent=0, sort_keys=True), encoding="utf-8")
    for c in certs:
        rec = cache.get(c["parcel_id"]) or {}
        sit = (rec.get("situs") or "").strip()
        use = (rec.get("use") or "").strip()
        c["address"] = re.sub(r",\s*FL,?\s*", ", FL ", sit).strip(" ,") if sit else None
        c["property_use"] = use or None
        c["appraiser_url"] = appraiser_url("sarasota", c["parcel_id"])
        c["purchase_url"] = SARASOTA_PAGE
        c["source_url"] = SARASOTA_PDF
    return certs


# ---- main ----------------------------------------------------------------------------------------------
def build(fetch_parcels=True):
    prev = load_json(OUT, {})
    prev_certs = prev.get("certificates", []) if isinstance(prev, dict) else []
    certs, meta = [], {}
    try:
        sar, list_date, modified = sarasota_certificates()
        sar = enrich_sarasota(sar, fetch_parcels)
        certs.extend(sar)
        meta["sarasota"] = {"as_of": list_date, "file_modified": modified, "fetched_ok": True}
        log(f"sarasota: {len(sar)} county-held certificates (list dated {list_date})")
    except Exception as e:  # noqa: BLE001
        log("sarasota: FAILED, keeping previous rows:", e)
        old = [c for c in prev_certs if c.get("county_slug") == "sarasota"]
        certs.extend(old)
        pm = (prev.get("counties") or []) if isinstance(prev, dict) else []
        old_meta = next((c.get("list_source", {}) for c in pm if c.get("slug") == "sarasota"), {})
        meta["sarasota"] = {"as_of": old_meta.get("as_of"), "file_modified": old_meta.get("file_modified"), "fetched_ok": False}

    counties = []
    for c in statewide_counties():
        row = json.loads(json.dumps(c))  # deep copy
        mine = [x for x in certs if x["county_slug"] == c["slug"]]
        row["count"] = len(mine)
        if mine:
            row["list_status"] = "list"
            ls = row.setdefault("list_source", {})
            ls.update({k: v for k, v in meta.get(c["slug"], {}).items() if v is not None})
        else:
            row["list_status"] = "links_only"
        counties.append(row)
    certs.sort(key=lambda x: (x["county_slug"], -x["cert_year"], x["cert_no"]))
    doc = {"generated_at": None, "counties": counties, "general_links": GENERAL_LINKS, "certificates": certs}
    # keep generated_at stable when nothing else changed (avoids timestamp-only diffs)
    if isinstance(prev, dict) and {k: v for k, v in prev.items() if k != "generated_at"} == {k: v for k, v in doc.items() if k != "generated_at"}:
        doc["generated_at"] = prev.get("generated_at")
    else:
        doc["generated_at"] = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    OUT.write_text(json.dumps(doc, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    log(f"wrote {OUT.relative_to(ROOT)}: {len(certs)} certificates")


def check_links():
    import urllib.error
    urls = []
    for c in statewide_counties():
        urls += [l["url"] for l in c["links"]] + [c["sale_2027"]["source"]]
    urls += [l["url"] for l in GENERAL_LINKS]
    for u in dict.fromkeys(urls):
        try:
            req = urllib.request.Request(u, headers={"User-Agent": BROWSER_UA})
            with urllib.request.urlopen(req, timeout=30) as r:
                print(r.status, u)
        except urllib.error.HTTPError as e:
            print(e.code, u, "(bot check / blocked for scripts)" if e.code in (403, 429, 503) else "")
        except Exception as e:  # noqa: BLE001
            print("ERR", u, e)


if __name__ == "__main__":
    if "--check-links" in sys.argv:
        check_links()
    else:
        try:
            build(fetch_parcels="--no-fetch-parcels" not in sys.argv)
        except Exception as e:  # noqa: BLE001  never fail the rebuild
            log("unexpected error, leaving previous data in place:", e)
    sys.exit(0)
