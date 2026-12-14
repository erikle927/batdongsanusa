#!/usr/bin/env python3
"""Weekly digest (bilingual: Vietnamese first, then English) of the next 14 days of Florida tax deed auctions.

Writes /workspace/digests/YYYY-MM-DD.md and .html (outside the repo -- the digest contains members-only
listing details and must NOT be committed or published on the public site). Intended as the body of the
newsletter, once Erik picks an email tool; nothing is sent from here.

Sources (read-only):
  /workspace/tax-deed-data/master_listings.json        current statewide listings
  /workspace/tax-deed-data/snapshots/<date>-statewide*  the snapshot ~7 days ago, to find new listings
  data/short_sales.json (built by build_short_sales.py) short sale highlights (no MLS photos are used)

Usage: python3 scripts/weekly_digest.py [--date YYYY-MM-DD] [--days 14] [--out /workspace/digests]
"""
import argparse
import datetime as dt
import html
import json
import re
from collections import defaultdict
from pathlib import Path

import sys
sys.path.insert(0, str(Path(__file__).resolve().parent))
from disclaimer_text import reminder_html, reminder_md  # one-line Disclaimer & Terms reminder 

ROOT = Path(__file__).resolve().parent.parent
DATA = Path("/workspace/tax-deed-data")
SITE = "https://batdongsanusa.com"
# Header image for the HTML digest (absolute URL on the live site; ~680px display width, 1200px file for retina screens).
BANNER_HEADER_SRC = SITE + "/images/banner/email-banner-1200.jpg"
UTM = "utm_source=newsletter&utm_medium=email&utm_campaign=digest-{d}"
WD_VI = ["Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy", "Chủ Nhật"]
TYPE_VI = {"residential": "Nhà ở", "vacant_land": "Đất trống", "commercial": "Thương mại", "agricultural": "Nông nghiệp",
           "condo": "Căn hộ", "mobile_home": "Nhà di động", "industrial": "Công nghiệp", "other": "Khác"}
TYPE_EN = {"residential": "Residential", "vacant_land": "Vacant land", "commercial": "Commercial", "agricultural": "Agricultural",
           "condo": "Condo", "mobile_home": "Mobile home", "industrial": "Industrial", "other": "Other"}


def num(v):
    try:
        return float(str(v).replace(",", "").replace("$", ""))
    except (TypeError, ValueError):
        return None


def usd(v):
    return "—" if v is None else "${:,.0f}".format(v)


def d_vi(d):
    return f"{WD_VI[d.weekday()]}, {d.day:02d}/{d.month:02d}/{d.year}"


def d_en(d):
    return d.strftime("%a, %b ") + str(d.day) + d.strftime(", %Y")


def ptype(x, lang):
    t = (x.get("property_type") or "other").strip() or "other"
    return (TYPE_VI if lang == "vi" else TYPE_EN).get(t, t.replace("_", " ").capitalize())


def listing_url(x, d):
    return f"{SITE}/chi-tiet.html?id={x['listing_id']}&{UTM.format(d=d)}"


def snapshot_week_ago(today):
    snaps = sorted(p for p in (DATA / "snapshots").glob("*-statewide*") if (p / "master_listings.json").exists())
    target = today - dt.timedelta(days=7)
    best = None
    for p in snaps:
        m = re.match(r"(\d{4}-\d{2}-\d{2})", p.name)
        if m and dt.date.fromisoformat(m.group(1)) <= target:
            best = p  # sorted, so the last one <= target (latest version of that day) wins
    return best


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--date", default=dt.date.today().isoformat())
    ap.add_argument("--days", type=int, default=14)
    ap.add_argument("--out", default="/workspace/digests")
    ap.add_argument("--banner-src", default=None,
                    help="override the header image URL (e.g. a local path for a preview before the image is live)")
    a = ap.parse_args()
    global BANNER_HEADER_SRC
    if a.banner_src:
        BANNER_HEADER_SRC = a.banner_src
    today = dt.date.fromisoformat(a.date)
    end = today + dt.timedelta(days=a.days)
    rows = json.load(open(DATA / "master_listings.json"))

    up = []
    for x in rows:
        if x.get("status") != "active" or x.get("auction_type") != "tax_deed":
            continue
        try:
            sd = dt.date.fromisoformat((x.get("sale_date") or "")[:10])
        except ValueError:
            continue
        if today <= sd <= end:
            x["_d"] = sd
            x["_bid"] = num(x.get("opening_bid"))
            x["_val"] = num(x.get("just_value")) or num(x.get("assessed_value"))
            up.append(x)

    # per-county
    by = defaultdict(list)
    for x in up:
        by[(x["county"], x.get("county_slug"))].append(x)
    counties = sorted(by.items(), key=lambda kv: (min(i["_d"] for i in kv[1]), kv[0][0]))

    # lowest opening bids (with a known bid)
    lowest = sorted([x for x in up if x["_bid"]], key=lambda x: x["_bid"])[:10]

    # new this week: in the current file (active, any date) but not in the snapshot ~7 days ago
    snap = snapshot_week_ago(today)
    new = []
    if snap:
        old_ids = {r.get("listing_id") for r in json.load(open(snap / "master_listings.json"))}
        new = [x for x in rows if x.get("status") == "active" and x.get("listing_id") not in old_ids]
    new_by = defaultdict(int)
    for x in new:
        new_by[x["county"]] += 1

    # short sales: biggest estimated discount vs county just value, active only
    ss = []
    ssp = ROOT / "data" / "short_sales.json"
    if ssp.exists():
        sj = json.load(open(ssp))
        ss = [s for s in sj.get("listings", []) if (s.get("status") or "active") == "active"
              and s.get("est_discount_pct") and s.get("list_price")]
        ss.sort(key=lambda s: -s["est_discount_pct"])
        ss = ss[:5]

    d = today.isoformat()
    total = len(up)
    title_vi = f"Bản tin Bất Động Sản USA — {today.day:02d}/{today.month:02d}/{today.year}"
    title_en = f"Bất Động Sản USA newsletter — {today.strftime('%B')} {today.day}, {today.year}"

    # ---------- Markdown ----------
    md = [f"# {title_vi}", f"*{title_en}*", ""]
    md += [f"**{total:,}** tài sản đấu giá chứng thư thuế tại **{len(by)}** quận Florida trong 14 ngày tới "
           f"({d_vi(today)} – {d_vi(end)}).  ",
           f"*{total:,} tax deed properties in {len(by)} Florida counties over the next 14 days "
           f"({d_en(today)} – {d_en(end)}).*", ""]
    md += ["## Theo quận / By county", "",
           "| Quận / County | Phiên đầu tiên / First sale | Tài sản / Properties | Giá mở thấp nhất / Lowest opening bid |",
           "|---|---|---:|---:|"]
    for (c, slug), xs in counties:
        first = min(i["_d"] for i in xs)
        lo = min((i["_bid"] for i in xs if i["_bid"]), default=None)
        md.append(f"| [{c}]({SITE}/khu-vuc/{slug}.html?{UTM.format(d=d)}) | {d_vi(first)} / {d_en(first)} | {len(xs)} | {usd(lo)} |")
    md += ["", "## 10 giá mở thấp nhất / 10 lowest opening bids", ""]
    for x in lowest:
        md.append(f"- **{usd(x['_bid'])}** — {x['county']} · {ptype(x,'vi')} / {ptype(x,'en')} · "
                  f"{d_vi(x['_d'])} · giá trị / value {usd(x['_val'])} — "
                  f"[{x.get('property_address_or_description','')}]({listing_url(x, d)})")
    md += ["", "## Mới trong tuần / New this week", ""]
    if snap:
        md.append(f"**{len(new):,}** tài sản mới được thêm kể từ {snap.name[:10]}. / "
                  f"*{len(new):,} properties added since {snap.name[:10]}.*")
        md.append("")
        for c, n in sorted(new_by.items(), key=lambda kv: -kv[1])[:10]:
            md.append(f"- {c}: {n}")
    else:
        md.append("Chưa có dữ liệu so sánh. / *No comparison snapshot yet.*")
    md += ["", "## Bán ngắn (short sale) nổi bật / Short sale highlights", ""]
    if ss:
        for s in ss:
            md.append(f"- **{usd(s['list_price'])}** — {s.get('address')}, {s.get('city')} ({s.get('county')}) · "
                      f"thấp hơn giá trị thẩm định ~{s['est_discount_pct']:.0f}% / ~{s['est_discount_pct']:.0f}% below just value "
                      f"({usd(s.get('just_value'))})")
        md.append(f"\n[Xem tất cả / See all]({SITE}/ban-ngan.html?{UTM.format(d=d)})")
    else:
        md.append("Đang cập nhật. / *Coming soon.*")
    md += ["", "---",
           "Thông tin chỉ để tham khảo, không phải lời khuyên pháp lý hay đầu tư. Ngày giờ có thể thay đổi; luôn kiểm tra trang chính thức của quận.  ",
           "*For information only; not legal or investment advice. Dates can change; always check the county's official site.*", "",
           reminder_md(), "",
           f"Hủy đăng ký / Unsubscribe: {SITE}/huy-dang-ky.html?token={{{{unsubscribe_token}}}}", ""]

    # ---------- HTML (inline styles, email-friendly) ----------
    e = html.escape
    navy, gold = "#0a2342", "#c9a227"
    td = 'style="padding:8px 10px;border-bottom:1px solid #e5e1d8;font-size:14px"'
    th = 'style="padding:8px 10px;border-bottom:2px solid #e5e1d8;font-size:13px;text-align:left;background:#f7f4ee"'
    h = [f'<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">'
         f'<title>{e(title_vi)}</title></head>',
         f'<body style="margin:0;background:#f7f4ee;font-family:\'Be Vietnam Pro\',Arial,sans-serif;color:#1d2433">',
         f'<div style="max-width:680px;margin:0 auto;background:#fff">',
         f'<a href="{SITE}/?{UTM.format(d=d)}" style="display:block;line-height:0">'
         f'<img src="{e(BANNER_HEADER_SRC)}" width="680" alt="Bất Động Sản USA – nhà ở Florida, cờ Mỹ và tượng Nữ thần Tự do" '
         f'style="display:block;width:100%;max-width:680px;height:auto;border:0;outline:none;text-decoration:none"></a>',
         f'<div style="background:{navy};color:#fff;padding:24px;border-left:8px solid {gold}">'
         f'<div style="font-size:22px;font-weight:800">{e(title_vi)}</div>'
         f'<div style="font-size:14px;opacity:.85;margin-top:4px">{e(title_en)}</div></div>',
         '<div style="padding:20px 24px">',
         f'<p style="font-size:16px;margin:0 0 4px"><strong>{total:,}</strong> tài sản đấu giá chứng thư thuế tại '
         f'<strong>{len(by)}</strong> quận Florida trong 14 ngày tới ({e(d_vi(today))} – {e(d_vi(end))}).</p>',
         f'<p style="font-size:14px;color:#5b6475;margin:0 0 18px"><em>{total:,} tax deed properties in {len(by)} Florida counties '
         f'over the next 14 days ({e(d_en(today))} – {e(d_en(end))}).</em></p>',
         f'<h2 style="font-size:18px;color:{navy};margin:18px 0 8px">Theo quận <span style="color:#5b6475;font-weight:500">/ By county</span></h2>',
         f'<table style="width:100%;border-collapse:collapse"><tr><th {th}>Quận / County</th><th {th}>Phiên đầu / First sale</th>'
         f'<th {th}>Tài sản / Props</th><th {th}>Giá mở thấp nhất / Lowest bid</th></tr>']
    for (c, slug), xs in counties:
        first = min(i["_d"] for i in xs)
        lo = min((i["_bid"] for i in xs if i["_bid"]), default=None)
        h.append(f'<tr><td {td}><a style="color:{navy};font-weight:600" href="{e(SITE)}/khu-vuc/{e(slug)}.html?{UTM.format(d=d)}">{e(c)}</a></td>'
                 f'<td {td}>{e(d_vi(first))}<br><span style="color:#5b6475;font-size:12px">{e(d_en(first))}</span></td>'
                 f'<td {td}>{len(xs)}</td><td {td}>{usd(lo)}</td></tr>')
    h.append('</table>')
    h.append(f'<h2 style="font-size:18px;color:{navy};margin:22px 0 8px">10 giá mở thấp nhất <span style="color:#5b6475;font-weight:500">/ 10 lowest opening bids</span></h2><ul style="padding-left:18px;margin:0">')
    for x in lowest:
        h.append(f'<li style="margin:6px 0;font-size:14px"><strong>{usd(x["_bid"])}</strong> — {e(x["county"])} · {e(ptype(x,"vi"))} / {e(ptype(x,"en"))} · '
                 f'{e(d_vi(x["_d"]))} · giá trị / value {usd(x["_val"])}<br>'
                 f'<a style="color:{navy}" href="{e(listing_url(x, d))}">{e(x.get("property_address_or_description",""))}</a></li>')
    h.append('</ul>')
    h.append(f'<h2 style="font-size:18px;color:{navy};margin:22px 0 8px">Mới trong tuần <span style="color:#5b6475;font-weight:500">/ New this week</span></h2>')
    if snap:
        h.append(f'<p style="font-size:14px;margin:0 0 6px"><strong>{len(new):,}</strong> tài sản mới kể từ {snap.name[:10]} · '
                 f'<em>{len(new):,} properties added since {snap.name[:10]}</em></p><p style="font-size:14px;margin:0">' +
                 " · ".join(f"{e(c)}: {n}" for c, n in sorted(new_by.items(), key=lambda kv: -kv[1])[:10]) + '</p>')
    h.append(f'<h2 style="font-size:18px;color:{navy};margin:22px 0 8px">Bán ngắn nổi bật <span style="color:#5b6475;font-weight:500">/ Short sale highlights</span></h2>')
    if ss:
        h.append('<ul style="padding-left:18px;margin:0">')
        for s in ss:
            h.append(f'<li style="margin:6px 0;font-size:14px"><strong>{usd(s["list_price"])}</strong> — {e(str(s.get("address")))}, {e(str(s.get("city")))} ({e(str(s.get("county")))})<br>'
                     f'<span style="color:#5b6475">thấp hơn giá trị thẩm định ~{s["est_discount_pct"]:.0f}% · ~{s["est_discount_pct"]:.0f}% below just value ({usd(s.get("just_value"))})</span></li>')
        h.append(f'</ul><p style="font-size:14px"><a style="color:{navy}" href="{SITE}/ban-ngan.html?{UTM.format(d=d)}">Xem tất cả / See all →</a></p>')
    else:
        h.append('<p style="font-size:14px">Đang cập nhật. / <em>Coming soon.</em></p>')
    h.append(f'<p style="margin:24px 0 0"><a href="{SITE}/lich.html?{UTM.format(d=d)}" style="display:inline-block;background:{gold};color:{navy};'
             f'font-weight:700;padding:12px 18px;border-radius:10px;text-decoration:none">Xem lịch đấu giá đầy đủ / Full auction calendar →</a></p>')
    h.append('</div><div style="padding:16px 24px;background:#f7f4ee;font-size:12px;color:#5b6475">'
             'Thông tin chỉ để tham khảo, không phải lời khuyên pháp lý hay đầu tư. Ngày giờ có thể thay đổi; luôn kiểm tra trang chính thức của quận.<br>'
             '<em>For information only; not legal or investment advice. Dates can change; always check the county\'s official site.</em>'
             + reminder_html() + '<p style="margin:10px 0 0">' +
             f'<a style="color:#5b6475" href="{SITE}/huy-dang-ky.html?token={{{{unsubscribe_token}}}}">Hủy đăng ký / Unsubscribe</a></p></div></div></body></html>')

    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    (out / f"{d}.md").write_text("\n".join(md), encoding="utf-8")
    (out / f"{d}.html").write_text("\n".join(h), encoding="utf-8")
    print(f"digest {d}: {total} properties, {len(by)} counties, {len(new)} new since "
          f"{snap.name if snap else '-'}, {len(ss)} short sales -> {out}/{d}.md + .html")


if __name__ == "__main__":
    main()
