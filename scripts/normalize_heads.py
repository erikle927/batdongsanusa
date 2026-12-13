#!/usr/bin/env python3
"""Keep the <head> of every page consistent and bump the cache-busting version.

  python3 scripts/normalize_heads.py --version 20261211c

For each *.html in the site root: rewrites the og:/twitter: tags (large image card, og:image, per-page title and
description taken from <title> / meta description / canonical), the favicon links, adds js/analytics.js and
js/extras.js after js/auth.js, adds the Organization/WebSite JSON-LD to index.html, and replaces ?v=<old> with the
new version (also in DEPLOY.md). Then re-run scripts/build_public_pages.py so khu-vuc/ picks up the version.
"""
import argparse
import html
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
from site_head import social_tags, ICONS, SITE, SITE_NAME, OG_IMAGE  # noqa: E402

JSONLD = {
    "@context": "https://schema.org",
    "@graph": [
        {"@type": "Organization", "@id": SITE + "/#organization", "name": SITE_NAME, "url": SITE + "/",
         "logo": {"@type": "ImageObject", "url": SITE + "/images/apple-touch-icon.png", "width": 180, "height": 180},
         "image": OG_IMAGE, "email": "info@batdongsanusa.com",
         "description": "Thông tin đấu giá chứng thư thuế (tax deed), chứng chỉ thuế và nhà bán ngắn tại Florida, bằng tiếng Việt.",
         "areaServed": {"@type": "State", "name": "Florida"}},
        {"@type": "WebSite", "@id": SITE + "/#website", "name": SITE_NAME, "alternateName": "batdongsanusa.com",
         "url": SITE + "/", "inLanguage": ["vi", "en"], "publisher": {"@id": SITE + "/#organization"}},
    ],
}


# Private pages with their own minimal head (no analytics, no og/canonical): never touch them.
SKIP_PAGES = {"quan-tri.html"}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--version", required=True)
    v = ap.parse_args().version
    for f in sorted(ROOT.glob("*.html")):
        if f.name in SKIP_PAGES:
            continue
        s = f.read_text(encoding="utf-8")
        o = s
        title = html.unescape(re.search(r"<title>([^<]*)</title>", s).group(1))
        dm = re.search(r'<meta name="description" content="([^"]*)"', s)
        desc = html.unescape(dm.group(1)) if dm else title
        cm = re.search(r'<link rel="canonical" href="([^"]*)">', s)
        url = cm.group(1) if cm else f"{SITE}/{f.name}"
        s = re.sub(r'\n\s*<meta (property="og:[^"]*"|name="twitter:[^"]*") content="[^"]*">', "", s)
        if cm:
            s = s.replace(cm.group(0), cm.group(0) + "\n" + social_tags(title, desc, url), 1)
        else:
            s = s.replace("</title>", "</title>\n" + social_tags(title, desc, url), 1)
        s = re.sub(r'\n\s*<link rel="icon"[^>]*>', "", s)
        s = re.sub(r'\n\s*<link rel="apple-touch-icon"[^>]*>', "", s)
        s = re.sub(r'(\n\s*<link rel="preconnect" href="https://fonts.googleapis.com">)', "\n" + ICONS + r"\1", s, count=1)
        if "js/analytics.js" not in s:
            s = re.sub(r'(<script src="js/auth\.js\?v=[0-9a-z]+" defer></script>)',
                       r'\1\n  <script src="js/analytics.js?v=X" defer></script>\n  <script src="js/extras.js?v=X" defer></script>', s, count=1)
        if f.name == "index.html" and "application/ld+json" not in s:
            s = s.replace("</head>", '  <script type="application/ld+json">' + json.dumps(JSONLD, ensure_ascii=False) + "</script>\n</head>", 1)
        s = re.sub(r"\?v=[0-9a-zA-Z]+\"", f'?v={v}"', s)
        if s != o:
            f.write_text(s, encoding="utf-8")
            print("updated", f.name)
    d = ROOT / "DEPLOY.md"
    t = d.read_text(encoding="utf-8")
    t2 = re.sub(r"([Tt]he current value is `)[0-9a-z]+(`)", lambda m: m.group(1) + v + m.group(2), t)
    if t2 != t:
        d.write_text(t2, encoding="utf-8")
        print("updated DEPLOY.md")


if __name__ == "__main__":
    main()
