#!/usr/bin/env python3
"""Rebuild the statewide site (all 67 Florida counties) from the latest Researcher files in /workspace/tax-deed-data/.

Counties with listings get listing/calendar/results data; every county gets a county page (platform, Clerk,
Property Appraiser and Tax Collector links). Pass --no-upload to build locally only.
"""
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = Path("/workspace/tax-deed-data")

cmd = [
    sys.executable,
    str(ROOT / "scripts" / "convert_listings.py"),
    "--listings", str(DATA / "master_listings.json"),
    "--counties", str(DATA / "counties.json"),
    "--outdir", str(ROOT / "data"),
    "--site-dir", str(ROOT),
]
rc = subprocess.call(cmd)
# Short sales page (ban-ngan.html): reads /workspace/short-sales/ if present; never fails the rebuild
subprocess.call([sys.executable, str(ROOT / "scripts" / "build_short_sales.py")])
# Tax certificates page (chung-chi-thue.html): public county-held certificate lists -> data/tax_certificates.json;
# network or parse failures keep the previous data and never fail the rebuild
subprocess.call([sys.executable, str(ROOT / "scripts" / "build_tax_certificates.py")])
# Buyer stats (ket-qua.html section + homepage teaser): statewide buyer_type counts -> data/buyer_stats.json; never fails the rebuild
subprocess.call([sys.executable, str(ROOT / "scripts" / "build_buyer_stats.py")])
# Public county pages (khu-vuc/*.html), sitemap.xml and the home page's public listing COUNT: county-level public
# facts only (next sale date, platform, official links, counts) -- no listing rows. Commit + push the changed files.
subprocess.call([sys.executable, str(ROOT / "scripts" / "build_public_pages.py")])
# Members-only data: data/ is NOT published on GitHub Pages (it's in .gitignore). Upload changed files to the private
# Supabase Storage bucket "site-data" (readable only by signed-in users). Key: ~/.secrets/supabase_service_role.
# Pass --no-upload to build locally without touching the live data.
if "--no-upload" not in sys.argv:
    up = subprocess.call([sys.executable, str(ROOT / "scripts" / "upload_data.py")])
    if up != 0:
        print("WARNING: upload to Supabase Storage failed -- the live site still shows the previous data. "
              "Fix and re-run: python3 scripts/upload_data.py", file=sys.stderr)
raise SystemExit(rc)
