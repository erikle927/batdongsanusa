#!/usr/bin/env python3
"""Public (no sign-in) county pages, sitemap.xml and the public listing count on the home page.

Writes:
  khu-vuc/index.html          all 67 counties: next auction date, auction format, link to each county page
  khu-vuc/<slug>.html         one page per county: next auction date, platform, official links (auction site,
                              Clerk, Property Appraiser, Tax Collector) and a "sign up free to see N listings" button
  sitemap.xml                 public pages only (lastmod changes only when a page's content changes;
                              state in scripts/sitemap_state.json)
  index.html                  updates the public open-listings count (<span class="pub-count">)

Inputs are county-level public facts only: /workspace/tax-deed-data/counties.json (Researcher county info:
next sale date/time, platform, auction URL, Clerk page, listing COUNTS) and scripts/fl_county_offices.json
(Appraiser / Tax Collector / https Clerk links). No listing rows are read or published.
Called by scripts/rebuild_local.py; safe to run on its own: python3 scripts/build_public_pages.py
"""
import datetime as dt
import hashlib
import json
import re
import sys
from html import escape
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
from site_head import head, FOOT, SITE, current_version  # noqa: E402

COUNTIES = Path("/workspace/tax-deed-data/counties.json")
OFFICES = ROOT / "scripts" / "fl_county_offices.json"
OUT = ROOT / "khu-vuc"
STATE = ROOT / "scripts" / "sitemap_state.json"
TODAY = dt.datetime.now(ZoneInfo("America/New_York")).date()
VI_DOW = ["Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy", "Chủ Nhật"]

# Public pages for the sitemap (path, changefreq, priority). Members-only and noindex pages are left out on purpose.
STATIC_PAGES = [
    ("", "weekly", "1.0"),
    ("giao-duc.html", "monthly", "0.8"),
    ("xem-truoc.html", "monthly", "0.7"),
    ("khu-vuc/", "weekly", "0.8"),
    ("gioi-thieu.html", "yearly", "0.5"),
    ("lien-he.html", "yearly", "0.5"),
    ("disclaimer.html", "yearly", "0.3"),
    ("dieu-khoan.html", "yearly", "0.3"),
    ("quyen-rieng-tu.html", "yearly", "0.3"),
]


def h(s):
    return escape(str(s), quote=True)


def missing(v):
    return v is None or str(v).strip().lower() in ("", "not found", "none", "n/a", "null")


def first_url(v):
    if missing(v):
        return None
    m = re.search(r"https?://[^\s)\"'<>]+", str(v))
    return m.group(0).rstrip(".,;") if m else None


def fmt_vi(d):
    return f"{VI_DOW[d.weekday()]}, {d.day:02d}/{d.month:02d}/{d.year}"


def fmt_en(d):
    return d.strftime("%A, %B ") + str(d.day) + d.strftime(", %Y")


def n_vi(n):
    return f"{n:,}".replace(",", ".")


def next_sale(c):
    dates = []
    for raw in [c.get("next_sale_date")] + str(c.get("upcoming_sale_dates_90d") or "").split(";"):
        raw = str(raw or "").strip()[:10]
        if re.match(r"^\d{4}-\d{2}-\d{2}$", raw):
            d = dt.date.fromisoformat(raw)
            if d >= TODAY:
                dates.append(d)
    if not dates:
        return None, None
    d = min(dates)
    time = c.get("next_sale_time") if str(c.get("next_sale_date") or "")[:10] == d.isoformat() else None
    return d, (None if missing(time) else str(time))


BUILT_COUNTIES = ROOT / "data" / "counties.json"


def apply_built_county_data(rows):
    """Use the county values computed by scripts/convert_listings.py (data/counties.json, written just before this
    script in rebuild_local.py): next_sale_date / next_sale_time after skipping sale dates with no open listings,
    and upcoming_active_listings counted from the built listings (which include sale-day status overrides).
    Only county-level counts and dates are read. Falls back to the Researcher values if the built file is missing."""
    try:
        built = json.loads(BUILT_COUNTIES.read_text(encoding="utf-8"))
        built = built.get("counties", []) if isinstance(built, dict) else built
    except Exception:  # noqa: BLE001
        return rows
    by = {c.get("slug"): c for c in built if isinstance(c, dict)}
    out = []
    for c in rows:
        slug = c.get("county_slug") or re.sub(r"[^a-z0-9]+", "-", c["county"].lower()).strip("-")
        b = by.get(slug)
        if b:
            c = dict(c)
            c["next_sale_date"] = b.get("next_sale_date")
            c["next_sale_time"] = b.get("next_sale_time")
            if b.get("upcoming_sale_date_list") is not None:
                # next_sale() takes the earliest of next_sale_date and this list, so drop dates before the
                # adjusted next sale (dates that no longer have open listings).
                nd = str(b.get("next_sale_date") or "")[:10]
                c["upcoming_sale_dates_90d"] = "; ".join(
                    d for d in (b.get("upcoming_sale_date_list") or []) if nd and str(d)[:10] >= nd)
            if b.get("upcoming_active_listings") is not None:
                c["upcoming_active_listings"] = b.get("upcoming_active_listings")
        out.append(c)
    return out


def platform_kind(p):
    s = str(p or "").lower()
    if not s or missing(p):
        return ("Chưa rõ", "Not known")
    if "in-person" in s or "in person" in s:
        return ("Trực tiếp tại văn phòng Clerk", "In person at the Clerk's office")
    if "online" in s or "realauction" in s or "realtaxdeed" in s or "realforeclose" in s:
        return ("Trực tuyến", "Online")
    return ("Khác", "Other")


# Counties whose Clerk hasn't confirmed where an in-person sale is held. For Hamilton the label applies only while the
# source data still says to confirm the location, so it drops away once a location is posted. Holmes's Clerk page
# names no building or room (only "in person" and the start time), so its label stays until this list changes.
CONFIRM_LOCATION = {"hamilton", "glades", "lafayette"}
CONFIRM_LOCATION_ALWAYS = {"holmes"}
CONFIRM_LOCATION_LABEL = ("Trực tiếp, xác nhận địa điểm với văn phòng Clerk", "In person, confirm location with the Clerk")


def confirm_location(c):
    if c["slug"] in CONFIRM_LOCATION_ALWAYS:
        return True
    return c["slug"] in CONFIRM_LOCATION and "confirm location" in str(c["platform"] or "").lower()


def county_kind(c):
    return CONFIRM_LOCATION_LABEL if confirm_location(c) else platform_kind(c["platform"])


def load():
    if not COUNTIES.exists():
        print(f"[public-pages] {COUNTIES} not found; skipped", file=sys.stderr)
        return None
    rows = json.loads(COUNTIES.read_text(encoding="utf-8"))
    rows = rows if isinstance(rows, list) else rows.get("counties", [])
    rows = apply_built_county_data(rows)
    offices = {o["slug"]: o for o in json.loads(OFFICES.read_text(encoding="utf-8"))["counties"]}
    out = []
    for c in rows:
        slug = c.get("county_slug") or re.sub(r"[^a-z0-9]+", "-", c["county"].lower()).strip("-")
        o = offices.get(slug, {})
        clerk = first_url(c.get("clerk_tax_deed_page"))
        if clerk and clerk.startswith("http://") and o.get("clerk_https"):
            clerk = o["clerk_https"]
        d, t = next_sale(c)
        out.append({
            "name": c["county"], "slug": slug, "next": d, "time": t,
            "platform": None if missing(c.get("auction_platform")) else str(c["auction_platform"]),
            "auction_url": first_url(c.get("auction_url")), "clerk": clerk,
            "appraiser": o.get("appraiser_site"), "collector": o.get("tax_collector_site"),
            "open": int(c.get("upcoming_active_listings") or 0),
            "checked": str(c.get("last_checked") or "")[:10],
        })
    return sorted(out, key=lambda r: r["name"])


def bi(tag, vi, en, cls="", attrs=""):
    c = f' class="{cls}"' if cls else ""
    return f'<{tag}{c}{attrs} data-en="{h(en)}">{escape(vi)}</{tag}>'


def link_li(label_vi, label_en, url, note_vi="", note_en=""):
    if not url:
        return (f'<li><span data-en="{h(label_en)}">{escape(label_vi)}</span>: '
                f'<span class="muted" data-en="not found on an official page yet">chưa tìm thấy trên trang chính thức</span></li>')
    return (f'<li><a href="{h(url)}" rel="noopener" target="_blank"><span data-en="{h(label_en)}">{escape(label_vi)}</span> ↗</a>'
            f' <span class="pc-host">{escape(re.sub(r"^https?://(www\\.)?", "", url).split("/")[0])}</span></li>')


def county_page(c, v):
    name = c["name"]
    title_vi = f"Đấu giá chứng thư thuế quận {name}, Florida"
    title_en = f"{name} County, Florida tax deed auctions"
    when_vi = fmt_vi(c["next"]) if c["next"] else None
    desc_vi = (f"Quận {name}, Florida: phiên đấu giá chứng thư thuế (tax deed) kế tiếp "
               + (f"ngày {c['next'].day:02d}/{c['next'].month:02d}/{c['next'].year}" if c["next"] else "chưa được đăng")
               + ", hình thức đấu giá và liên kết chính thức (Clerk, Property Appraiser, Tax Collector). Bằng tiếng Việt.")
    desc_en = (f"{name} County, Florida: next tax deed auction "
               + (f"on {c['next'].strftime('%b')} {c['next'].day}, {c['next'].year}" if c["next"] else "not posted yet")
               + ", auction format and official links (Clerk, Property Appraiser, Tax Collector).")
    kind_vi, kind_en = county_kind(c)
    # The label already says to confirm the location, so don't repeat the source text next to it.
    platform_text = None if confirm_location(c) else c["platform"]
    if c["next"]:
        t = f" · {escape(c['time'])}" if c["time"] else ""
        next_html = f'<time datetime="{c["next"].isoformat()}" data-fmt="long">{escape(when_vi)}</time>{t}'
    else:
        next_html = bi("span", "Chưa có phiên nào được đăng trên trang chính thức", "No auction posted on the official site yet", "muted")
    n = c["open"]
    nxt = f"quan.html?slug={c['slug']}"
    signup = "dang-nhap.html?mode=signup&amp;next=" + nxt.replace("?", "%3F").replace("=", "%3D")
    if n:
        cta_h = bi("h2", f"{n_vi(n)} tài sản đang mở tại {name}", f"{n:,} open properties in {name}")
        cta_btn = bi("a", f"Đăng ký miễn phí để xem {n_vi(n)} tài sản", f"Sign up free to see {n:,} properties", "btn btn-gold", f' href="{signup}"')
        mem_btn = bi("a", f"Xem {n_vi(n)} tài sản tại {name} →", f"See {n:,} properties in {name} →", "btn btn-gold", f' href="{nxt}"')
    else:
        cta_h = bi("h2", f"Hiện chưa có tài sản đang mở tại {name}", f"No open properties in {name} right now")
        cta_btn = bi("a", "Đăng ký miễn phí để nhận thông báo", "Sign up free to get alerts", "btn btn-gold", f' href="{signup}"')
        mem_btn = bi("a", f"Xem trang quận {name} →", f"See the {name} county page →", "btn btn-gold", f' href="{nxt}"')
    body = f"""<div class="wrap page-head narrow">
  <p class="crumbs"><a href="khu-vuc/" data-en="Florida counties">Các quận Florida</a> › {escape(name)}</p>
  {bi("h1", title_vi, title_en)}
  {bi("p", f"Phiên đấu giá kế tiếp, hình thức đấu giá và liên kết chính thức của quận {name}. Thông tin công khai, cập nhật từ trang của quận.", f"The next auction, the auction format and official links for {name} County. Public information, updated from the county's own sites.")}
</div>
<div class="wrap section pc-wrap" style="padding-top:0">
  <div class="pc-grid">
    <section class="pc-card">
      <dl class="pc-facts">
        {bi("dt", "Phiên đấu giá kế tiếp", "Next auction")}
        <dd>{next_html}</dd>
        {bi("dt", "Hình thức", "Format")}
        <dd><strong>{bi("span", kind_vi, kind_en)}</strong>{(' · <span class="pc-platform" lang="en">' + escape(platform_text) + "</span>") if platform_text else ""}</dd>
      </dl>
      {bi("h2", "Liên kết chính thức", "Official links")}
      <ul class="pc-links">
        {link_li("Trang đấu giá của quận", "County auction site", c["auction_url"])}
        {link_li("Clerk (thư ký tòa án) — chứng thư thuế", "Clerk of Court — tax deeds", c["clerk"])}
        {link_li("Property Appraiser (sở thẩm định)", "Property Appraiser", c["appraiser"])}
        {link_li("Tax Collector (sở thu thuế)", "Tax Collector", c["collector"])}
      </ul>
      <p class="muted pc-note"><span data-en="Checked:">Kiểm tra lần cuối:</span> <time datetime="{h(c['checked'])}" data-fmt="short">{escape(".".join(reversed(c['checked'].split("-"))).replace(".", "/") if c['checked'] else "—")}</time>. {bi("span", "Ngày giờ có thể thay đổi; luôn kiểm tra trên trang chính thức của quận trước khi đặt cọc hoặc trả giá. Không phải lời khuyên pháp lý hay đầu tư.", "Dates and times can change; always check the county's official site before depositing or bidding. Not legal or investment advice.")}</p>
    </section>
    <aside class="pc-cta">
      <div class="guest-only">
        {cta_h}
        {bi("p", "Danh sách tài sản (địa chỉ, giá mở, giá trị thẩm định, ảnh) chỉ dành cho thành viên. Đăng ký miễn phí bằng email.", "Property listings (address, opening bid, assessed value, photos) are for members. Sign up free with your email.")}
        <p class="pc-cta-actions">{cta_btn}</p>
        <p class="pc-cta-links"><a href="dang-nhap.html?next={nxt.replace('?', '%3F').replace('=', '%3D')}" data-en="Already a member? Sign in">Đã có tài khoản? Đăng nhập</a> · <a href="xem-truoc.html" data-en="See what members get">Xem thành viên được gì</a></p>
      </div>
      <div class="member-only">
        {cta_h}
        <p class="pc-cta-actions">{mem_btn}</p>
      </div>
    </aside>
  </div>
  <div class="share-bar" data-share></div>
  <p class="pc-more"><a href="khu-vuc/" data-en="← All 67 Florida counties">← Tất cả 67 quận Florida</a> · <a href="giao-duc.html" data-en="Guide to tax deed auctions">Hướng dẫn đấu giá chứng thư thuế</a></p>
</div>
"""
    return head(title_vi=title_vi, title_en=title_en, desc_vi=desc_vi, desc_en=desc_en, path=f"khu-vuc/{c['slug']}.html",
                page="public-county", version=v, base=True) + body + FOOT


def index_page(rows, v):
    total = sum(r["open"] for r in rows)
    with_sale = [r for r in rows if r["next"]]
    trs = []
    for r in rows:
        kv, ke = county_kind(r)
        when = (f'<time datetime="{r["next"].isoformat()}" data-fmt="short">{r["next"].day:02d}/{r["next"].month:02d}/{r["next"].year}</time>'
                if r["next"] else bi("span", "Chưa có lịch", "Not scheduled", "muted"))
        trs.append(f'<tr><td><a href="khu-vuc/{r["slug"]}.html"><strong>{escape(r["name"])}</strong></a></td>'
                   f'<td>{when}</td><td>{bi("span", kv, ke)}</td></tr>')
    body = f"""<div class="wrap page-head narrow">
  {bi("h1", "Đấu giá chứng thư thuế tại 67 quận Florida", "Tax deed auctions in Florida's 67 counties")}
  {bi("p", f"Mỗi quận có trang riêng với phiên đấu giá kế tiếp, hình thức đấu giá và liên kết chính thức. Hiện {len(with_sale)} quận đã đăng phiên sắp tới.", f"Every county has its own page with the next auction, the auction format and official links. {len(with_sale)} counties have an upcoming auction posted right now.")}
</div>
<div class="wrap section" style="padding-top:0">
  <div class="cta-card guest-only pc-index-cta">
    <div class="cta-text">
      {bi("h2", f"Đăng ký miễn phí để xem {n_vi(total)} tài sản đang mở", f"Sign up free to see {total:,} open properties")}
      {bi("p", "Danh sách tài sản, lịch, kết quả và nhà bán ngắn chỉ dành cho thành viên.", "Listings, the calendar, results and short sales are for members.")}
    </div>
    <div class="cta-actions">
      {bi("a", "Đăng ký", "Sign up", "btn btn-gold", ' href="dang-nhap.html?mode=signup"')}
      {bi("a", "Xem trước", "Preview", "btn btn-outline", ' href="xem-truoc.html"')}
    </div>
  </div>
  <div class="table-scroll">
  <table class="pc-table">
    <thead><tr>{bi("th", "Quận", "County")}{bi("th", "Phiên kế tiếp", "Next auction")}{bi("th", "Hình thức", "Format")}</tr></thead>
    <tbody>
      {chr(10).join(trs)}
    </tbody>
  </table>
  </div>
  <div class="share-bar" data-share></div>
</div>
"""
    return head(title_vi="Các quận Florida", title_en="Florida counties",
                desc_vi="Lịch phiên đấu giá chứng thư thuế (tax deed) kế tiếp và liên kết chính thức của cả 67 quận Florida, bằng tiếng Việt.",
                desc_en="The next tax deed auction and official links for all 67 Florida counties.",
                path="khu-vuc/", page="public-counties", version=v, base=True) + body + FOOT, total


def write_if_changed(path, text):
    old = path.read_text(encoding="utf-8") if path.exists() else None
    if old != text:
        path.write_text(text, encoding="utf-8")
        return True
    return False


def sitemap(urls_with_files):
    state = json.loads(STATE.read_text(encoding="utf-8")) if STATE.exists() else {}
    items = []
    for path, freq, prio, f in urls_with_files:
        txt = f.read_text(encoding="utf-8") if f.exists() else ""
        txt = re.sub(r"\?v=[0-9a-z]+", "", txt)  # version bumps alone don't count as content changes
        sha = hashlib.sha256(txt.encode()).hexdigest()[:16]
        prev = state.get(path)
        if not prev or prev.get("sha") != sha:
            state[path] = {"sha": sha, "lastmod": TODAY.isoformat()}
        items.append(f"  <url><loc>{SITE}/{path}</loc><lastmod>{state[path]['lastmod']}</lastmod>"
                     f"<changefreq>{freq}</changefreq><priority>{prio}</priority></url>")
    STATE.write_text(json.dumps(state, indent=1, sort_keys=True) + "\n", encoding="utf-8")
    xml = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + "\n".join(items) + "\n</urlset>\n"
    return write_if_changed(ROOT / "sitemap.xml", xml)


def update_home_count(total):
    p = ROOT / "index.html"
    s = p.read_text(encoding="utf-8")
    new = re.sub(r'<span class="pub-count" data-en="[^"]*">[^<]*</span>',
                 f'<span class="pub-count" data-en="{total:,}">{n_vi(total)}</span>', s)
    return write_if_changed(p, new)


def main():
    rows = load()
    if rows is None:
        return 0
    v = current_version(ROOT)
    OUT.mkdir(exist_ok=True)
    changed = 0
    for c in rows:
        changed += write_if_changed(OUT / f"{c['slug']}.html", county_page(c, v))
    idx, total = index_page(rows, v)
    changed += write_if_changed(OUT / "index.html", idx)
    keep = {f"{c['slug']}.html" for c in rows} | {"index.html"}
    for f in OUT.glob("*.html"):
        if f.name not in keep:
            f.unlink(); changed += 1
    home = update_home_count(total)
    urls = [(p, fr, pr, ROOT / (p if p and not p.endswith("/") else (p + "index.html"))) for p, fr, pr in STATIC_PAGES]
    urls += [(f"khu-vuc/{c['slug']}.html", "weekly", "0.6", OUT / f"{c['slug']}.html") for c in rows]
    sm = sitemap(urls)
    print(f"[public-pages] {len(rows)} county pages ({changed} changed), {total:,} open listings (count only), "
          f"home count {'updated' if home else 'unchanged'}, sitemap {'updated' if sm else 'unchanged'} ({len(urls)} URLs)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
