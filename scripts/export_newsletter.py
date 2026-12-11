#!/usr/bin/env python3
"""Export the active newsletter list to a private CSV for an email tool (Resend Broadcasts, Mailchimp, ...).

Writes /workspace/newsletter-exports/newsletter_YYYY-MM-DD.csv (chmod 600, outside the repo -- never commit it)
with: email, lang, source, subscribed_at, unsubscribe_url. Prints only the count.
Every email must include its own unsubscribe_url (https://batdongsanusa.com/huy-dang-ky.html?token=...).
Also use a real postal address in the footer (CAN-SPAM). Re-export right before each send so people who
unsubscribed are dropped.
"""
import csv
import datetime as dt
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from sb_admin import sql  # noqa: E402

rows = sql("select email, lang, source, created_at::text subscribed_at, unsubscribe_token::text token "
           "from public.newsletter_subscribers where unsubscribed_at is null order by created_at")
out = Path("/workspace/newsletter-exports")
out.mkdir(mode=0o700, exist_ok=True)
f = out / f"newsletter_{dt.date.today().isoformat()}.csv"
fd = os.open(f, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
with os.fdopen(fd, "w", newline="") as fh:
    w = csv.writer(fh)
    w.writerow(["email", "lang", "source", "subscribed_at", "unsubscribe_url"])
    for r in rows:
        w.writerow([r["email"], r["lang"] or "vi", r["source"], r["subscribed_at"],
                    f"https://batdongsanusa.com/huy-dang-ky.html?token={r['token']}"])
os.chmod(f, 0o600)
print(f"{len(rows)} active subscribers -> {f}")
