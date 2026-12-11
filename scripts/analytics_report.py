#!/usr/bin/env python3
"""Owner report from the site's own cookieless analytics (public.analytics_events) for the last 7 and 30 days.

Prints counts only -- no emails, no account ids. Sign-ups by source come from auth.users.raw_user_meta_data
(utm_source / referrer stored at sign-up), also as counts.
Usage: python3 scripts/analytics_report.py [--days 7 30] [--json]
"""
import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from sb_admin import sql  # noqa: E402

EVENTS = ["page_view", "signup_started", "signup_completed", "email_confirmed", "property_saved",
          "newsletter_subscribed", "contact_sent"]


def report(days):
    w = f"created_at >= now() - interval '{int(days)} days'"
    out = {"days": days}
    out["events"] = {r["event"]: r["n"] for r in sql(
        f"select event, count(*)::int n from public.analytics_events where {w} group by 1")}
    s = sql(f"select count(distinct session_id)::int sessions, "
            f"count(distinct user_id)::int signed_in_users from public.analytics_events where {w}")[0]
    out.update(s)
    out["top_pages"] = sql(f"select path, count(*)::int views, count(distinct session_id)::int sessions "
                           f"from public.analytics_events where {w} and event='page_view' group by 1 order by 2 desc limit 15")
    out["top_referrers"] = sql(
        f"select coalesce(split_part(split_part(referrer,'://',2),'/',1),'(direct)') host, count(distinct session_id)::int sessions "
        f"from public.analytics_events where {w} and event='page_view' group by 1 order by 2 desc limit 10")
    out["utm"] = sql(
        f"select coalesce(utm_source,'(none)') utm_source, coalesce(utm_medium,'(none)') utm_medium, "
        f"coalesce(utm_campaign,'(none)') utm_campaign, count(distinct session_id)::int sessions, "
        f"count(*) filter (where event='signup_completed')::int signups "
        f"from public.analytics_events where {w} and (utm_source is not null or event='signup_completed') "
        f"group by 1,2,3 order by 4 desc limit 15")
    out["daily"] = sql(f"select (created_at at time zone 'America/New_York')::date::text as day, count(*) filter (where event='page_view')::int views, "
                       f"count(distinct session_id)::int sessions from public.analytics_events where {w} group by 1 order by 1")
    out["accounts"] = sql(
        f"select coalesce(raw_user_meta_data->>'utm_source', nullif(split_part(split_part(raw_user_meta_data->>'referrer','://',2),'/',1),''), '(direct/unknown)') source, "
        f"count(*)::int signups, count(email_confirmed_at)::int confirmed, "
        f"count(*) filter (where raw_user_meta_data->>'newsletter_opt_in'='true')::int newsletter_opt_in "
        f"from auth.users where created_at >= now() - interval '{int(days)} days' group by 1 order by 2 desc")
    out["newsletter"] = sql(
        f"select count(*) filter (where unsubscribed_at is null)::int active, "
        f"count(*) filter (where {w})::int new, "
        f"count(*) filter (where unsubscribed_at >= now() - interval '{int(days)} days')::int unsubscribed "
        f"from public.newsletter_subscribers")[0]
    out["contact_messages_new"] = sql(f"select count(*)::int n from public.contact_messages where {w}")[0]["n"]
    return out


def show(r):
    e = r["events"]
    print(f"\n=== Last {r['days']} days ===")
    print(f"Sessions (tabs): {r['sessions']:,}   page views: {e.get('page_view',0):,}   signed-in users seen: {r['signed_in_users']}")
    print("Funnel: " + " -> ".join(f"{k} {e.get(k,0)}" for k in EVENTS[1:4]) +
          f"   | saves {e.get('property_saved',0)}  newsletter {e.get('newsletter_subscribed',0)}  contact {e.get('contact_sent',0)}")
    print("Top pages:");  [print(f"  {p['views']:>6}  {p['sessions']:>5} sess  {p['path']}") for p in r["top_pages"]]
    print("Top referrers (sessions):");  [print(f"  {x['sessions']:>6}  {x['host'] or '(direct)'}") for x in r["top_referrers"]]
    print("UTM campaigns:");  [print(f"  {x['sessions']:>6} sess {x['signups']:>3} signups  {x['utm_source']} / {x['utm_medium']} / {x['utm_campaign']}") for x in r["utm"]]
    print("New accounts by source:");  [print(f"  {x['signups']:>4} ({x['confirmed']} confirmed, {x['newsletter_opt_in']} newsletter)  {x['source']}") for x in r["accounts"]]
    n = r["newsletter"]
    print(f"Newsletter: {n['active']} active subscribers, {n['new']} new, {n['unsubscribed']} unsubscribed   Contact messages: {r['contact_messages_new']}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--days", type=int, nargs="+", default=[7, 30])
    ap.add_argument("--json", action="store_true")
    a = ap.parse_args()
    rs = [report(d) for d in a.days]
    if a.json:
        print(json.dumps(rs, indent=2))
    else:
        for r in rs:
            show(r)


if __name__ == "__main__":
    main()
