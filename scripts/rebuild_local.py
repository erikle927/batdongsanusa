#!/usr/bin/env python3
"""Rebuild this 5-area site from the latest Researcher files in /workspace/tax-deed-data/."""
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = Path("/workspace/tax-deed-data")
SLUGS = "pinellas,hillsborough,pasco,sarasota,hernando"

cmd = [
    sys.executable,
    str(ROOT / "scripts" / "convert_listings.py"),
    "--listings", str(DATA / "master_listings.json"),
    "--counties", str(DATA / "counties.json"),
    "--outdir", str(ROOT / "data"),
    "--site-dir", str(ROOT),
    "--slugs", SLUGS,
]
rc = subprocess.call(cmd)
# Short sales page (ban-ngan.html): reads /workspace/short-sales/ if present; never fails the rebuild
subprocess.call([sys.executable, str(ROOT / "scripts" / "build_short_sales.py")])
# Tax certificates page (chung-chi-thue.html): public county-held certificate lists -> data/tax_certificates.json;
# network or parse failures keep the previous data and never fail the rebuild
subprocess.call([sys.executable, str(ROOT / "scripts" / "build_tax_certificates.py")])
# Buyer stats (ket-qua.html section + homepage teaser): statewide buyer_type counts -> data/buyer_stats.json; never fails the rebuild
subprocess.call([sys.executable, str(ROOT / "scripts" / "build_buyer_stats.py")])
raise SystemExit(rc)
