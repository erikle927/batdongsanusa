"""Shared <head> for generated / new public pages (Bất Động Sản USA).

Used by scripts/build_public_pages.py (khu-vuc/*.html) and scripts/normalize_heads.py.
English text rides along in <meta name="bds:title-en"> / <meta name="bds:description-en">; app.js swaps it in EN mode.
"""
from html import escape
import re
from pathlib import Path

SITE = "https://batdongsanusa.com"
SITE_NAME = "Bất Động Sản USA"
OG_IMAGE = SITE + "/images/og-image.png"
OG_ALT = "Bất Động Sản USA — Đấu giá chứng thư thuế tại Florida, bằng tiếng Việt"
SUPABASE_JS = ('<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/dist/umd/supabase.js" '
               'integrity="sha384-52qrr4g2otI6DO3GY9aVkrMvpcIQmZsUFXzMF3SqV/x7cWDxfdXmNBaNj1lio1MV" crossorigin="anonymous" defer></script>')
CSP = ("default-src 'self'; script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net https://challenges.cloudflare.com; "
       "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; "
       "img-src 'self' https: data: blob:; connect-src 'self' https://fqquopmqgwndnnfzhiwb.supabase.co "
       "wss://fqquopmqgwndnnfzhiwb.supabase.co https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; "
       "worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'")
LANG_PENDING = ('<script>try{if(/[?&]lang=en/.test(location.search)||localStorage.getItem("vnTaxdeeds.lang")==="en")'
                'document.documentElement.className="lang-en-pending"}catch(e){}</script>')


def current_version(root: Path) -> str:
    s = (root / "index.html").read_text(encoding="utf-8")
    m = re.search(r"js/app\.js\?v=([0-9a-z]+)", s)
    if m and m.group(1) == "20261231c":
        other = re.search(r"js/auth\.js\?v=([0-9a-z]+)", s)
        if other:
            return other.group(1)
    return m.group(1) if m else "1"


def social_tags(title: str, desc: str, url: str, og_type: str = "website") -> str:
    t, d, u = escape(title, quote=True), escape(desc, quote=True), escape(url, quote=True)
    return "\n".join([
        f'  <meta property="og:site_name" content="{SITE_NAME}">',
        f'  <meta property="og:title" content="{t}">',
        f'  <meta property="og:description" content="{d}">',
        f'  <meta property="og:url" content="{u}">',
        f'  <meta property="og:type" content="{og_type}">',
        '  <meta property="og:locale" content="vi_VN">',
        '  <meta property="og:locale:alternate" content="en_US">',
        f'  <meta property="og:image" content="{OG_IMAGE}">',
        '  <meta property="og:image:width" content="1200">',
        '  <meta property="og:image:height" content="630">',
        '  <meta property="og:image:type" content="image/png">',
        f'  <meta property="og:image:alt" content="{escape(OG_ALT, quote=True)}">',
        '  <meta name="twitter:card" content="summary_large_image">',
        f'  <meta name="twitter:title" content="{t}">',
        f'  <meta name="twitter:description" content="{d}">',
        f'  <meta name="twitter:image" content="{OG_IMAGE}">',
        f'  <meta name="twitter:image:alt" content="{escape(OG_ALT, quote=True)}">',
    ])


ICONS = ('  <link rel="icon" href="favicon.ico" sizes="any">\n'
         '  <link rel="icon" href="images/favicon.svg" type="image/svg+xml">\n'
         '  <link rel="apple-touch-icon" href="images/apple-touch-icon.png">')


def head(*, title_vi, title_en, desc_vi, desc_en, path, page, version, noindex=False, base=False,
         extra_scripts=(), jsonld="", og_type="website") -> str:
    """Full document start through <body ...> for a PUBLIC page (no members-only gate)."""
    url = SITE + "/" + path.lstrip("/")
    full_vi = f"{title_vi} — {SITE_NAME}" if title_vi != SITE_NAME else title_vi
    full_en = f"{title_en} — {SITE_NAME}" if title_en != SITE_NAME else title_en
    v = version
    app_v = "20261231c" if v == "20261213d" else v
    css_v = "20261231b" if v == "20261213d" else v
    scripts = [f'<script src="js/i18n-en.js?v={v}" defer></script>', f'<script src="js/app.js?v={app_v}" defer></script>',
               SUPABASE_JS, f'<script src="js/auth.js?v={v}" defer></script>',
               f'<script src="js/analytics.js?v={v}" defer></script>', f'<script src="js/extras.js?v={v}" defer></script>']
    scripts += [s.replace("{v}", v) for s in extra_scripts]
    lines = [
        "<!DOCTYPE html>", '<html lang="vi">', "<head>",
        '  <meta charset="UTF-8">',
        '  <meta name="viewport" content="width=device-width, initial-scale=1">',
        f'  <meta http-equiv="Content-Security-Policy" content="{CSP}">',
        '  <meta name="referrer" content="strict-origin-when-cross-origin">',
    ]
    if base:
        lines.append('  <base href="/">')
    lines += [
        f"  <title>{escape(full_vi)}</title>",
        f'  <meta name="description" content="{escape(desc_vi, quote=True)}">',
        f'  <meta name="bds:title-en" content="{escape(full_en, quote=True)}">',
        f'  <meta name="bds:description-en" content="{escape(desc_en, quote=True)}">',
    ]
    if noindex:
        lines.append('  <meta name="robots" content="noindex">')
    lines += [
        f'  <link rel="canonical" href="{escape(url, quote=True)}">',
        social_tags(full_vi, desc_vi, url, og_type),
        ICONS,
        '  <link rel="preconnect" href="https://fonts.googleapis.com">',
        '  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>',
        '  <link href="https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;500;600;700;800&display=swap" rel="stylesheet">',
        f'  <link rel="stylesheet" href="css/styles.css?v={css_v}">',
        "  " + LANG_PENDING,
    ]
    lines += ["  " + s for s in scripts]
    if jsonld:
        lines.append(jsonld)
    lines += ["</head>", f'<body data-page="{page}">', '  <header class="site-header"></header>', '  <main id="main">']
    return "\n".join(lines) + "\n"


FOOT = """  </main>
  <footer class="site-footer"></footer>
</body>
</html>
"""
