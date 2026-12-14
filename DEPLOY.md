# Redeploy Bất Động Sản USA (GitHub Pages)

Live site: https://batdongsanusa.com  
Repo: https://github.com/erikle927/batdongsanusa  
Pages source: branch `main`, folder `/` (repo root). Custom domain: `batdongsanusa.com`.

The published site is static HTML/CSS/JS. There is no server. **The data is members-only and is NOT on GitHub Pages**:
`data/` is in `.gitignore`; the JSON lives in the private Supabase Storage bucket `site-data` (see "Members-only access" below).

## After a data refresh (researcher ping)

On the box, with the latest Researcher files in `/workspace/tax-deed-data/`:

```bash
cd /workspace/vn-taxdeeds-local
python3 scripts/rebuild_local.py      # rebuild data/ AND upload changed files to Storage bucket "site-data"
```

`rebuild_local.py` rebuilds `data/*.json` + `data/by_county/*.json` locally, then runs `scripts/upload_data.py`, which upserts
only files whose sha256 changed (state in `data/.upload_state.json`) using the secret key in
`~/.secrets/supabase_service_role` (chmod 600, never committed, never printed). The live site shows the new data as soon as
the upload finishes; it needs no push. If the upload fails you'll see `WARNING: upload to Supabase Storage failed`; fix and
run `python3 scripts/upload_data.py` (add `--all` to force every file). `python3 scripts/rebuild_local.py --no-upload` builds
locally without touching live data. The rebuild does not change the HTML, CSS or JS, so the language switch and mobile layout
are kept. `generated_at` timestamps no longer need reverting (data/ is not in git).

`rebuild_local.py` also runs `scripts/build_public_pages.py`, which regenerates the **public** county pages `khu-vuc/*.html`,
`sitemap.xml` and the public listing count on the home page from `/workspace/tax-deed-data/counties.json` (county-level facts
and counts only, never listing rows). Those files are in git, so they need the push below.

Then commit and push anything else that changed (`khu-vuc/`, `sitemap.xml`, `index.html`, images under `images/parcels`,
`images/short-sales`, HTML/CSS/JS):

```bash
cd /workspace/vn-taxdeeds-local
git add -A   # data/, screenshots and zips are gitignored
git status   # must NOT list data/*.json
git commit -m "Refresh tax deed listings"
git push origin main
```

If the service key file is ever missing: it is the project's secret API key (Supabase dashboard -> Project Settings -> API
Keys), or fetch it with the Management API token (`GET /v1/projects/fqquopmqgwndnnfzhiwb/api-keys?reveal=true`) straight into
`~/.secrets/supabase_service_role` without printing it.

Do not commit `screenshots/` or `.zip` files (they are gitignored). Keep `.nojekyll` and the `CNAME` file (`batdongsanusa.com`) in the repo root.

The local preview server (`python3 scripts/serve.py`, http://127.0.0.1:8766/) is only for checking the rebuild on the box. Do not point the live site at it.

## Statewide coverage (all 67 Florida counties)

`rebuild_local.py` converts every county in the Researcher data (no `--slugs`). Counties with listings get listings, calendar,
results, sold and detail data; every one of the 67 counties gets a county page (`quan.html?slug=<slug>`) and a card on
`cac-quan.html` (with a search box). The home page keeps the 5 featured cards plus an "All 67 counties" card.

- County filters (`tai-san`, `ket-qua`, `da-ban`) list every county that has rows on that page, A-Z, with counts.
  The short-sales filter is separate and unchanged.
- `data/auctions.json` is a slimmed index (~4.5 MB raw, ~0.4 MB over the wire: Supabase Storage serves it brotli-compressed).
  Detail-only fields live in `data/by_county/<slug>.json`, which `chi-tiet.html` loads on demand.
- Property Appraiser / Tax Collector home pages for all 67 counties: `scripts/fl_county_offices.json` (from Florida DOR's
  Local Officials directory, https://floridarevenue.com/property/pages/localofficials.aspx, each URL checked 2026-12-10).
  It also holds `clerk_https`, the verified https form of the Researcher's `http://` Clerk links. Merged into `counties.json`
  as `appraiser_site`, `tax_collector_site`.
- Tax certificates: `build_tax_certificates.py` keeps the 5 hand-researched counties and generates the other 62 from
  LienHub's county list + 2026 schedule (`scripts/lienhub_2026_schedule.json`, from https://lienhub.com/doc/certsales/schedule)
  and the DOR Tax Collector links. Counties not on LienHub show "platform not verified". When LienHub publishes the 2027
  schedule, update that JSON (and the 2027 text) by hand.
- Photos: only the 5 featured counties are cached under `images/parcels/` (`CACHE_IMAGE_SLUGS` in `convert_listings.py`).
  Other counties hotlink the public https Esri / county GIS aerial (`hotlink_image`), so the repo doesn't grow by ~450 MB.
  MLS photos are never used.

## Property photos

Every listing card, table row (desktop) and detail page shows a photo, or a clean placeholder ("Ảnh không có sẵn" / "No photo available") when none exists. A broken image URL falls back to the placeholder automatically. Cards and the detail photo show a small Street photo / Ảnh đường phố or Aerial / Ảnh vệ tinh badge, plus a short source credit (Esri, HCPA, Pinellas County). The detail page has a "View on map" / "Xem bản đồ" link when the Researcher provided a Google Maps pin.

Photos are stored in the repo as `images/parcels/<parcel_id>.jpg` (JPEG, long edge at most 800px). A weekday rebuild copies Researcher thumbnails from `image_path` when they exist (Pinellas and Hillsborough) and otherwise downloads a public https aerial (`image_url` from Esri or a county GIS server). Already-cached files are reused, so only new listings are fetched. Google Street View Static URLs are never downloaded or written into the site JSON: they contain a third-party API key and return 403 when the page referrer is this site. Use the cached thumbnail instead. If a listing has no usable image, or a cache step fails, the rebuild still succeeds and the placeholder is shown.

Where photos come from, in order (later wins):

1. A cached file already in `images/parcels/<parcel_id>.jpg` (reused on later rebuilds).
2. The Researcher's local thumbnail at `image_path` (copied and resized into the folder above).
3. A public https `image_url` that is not a Google/API-key host (downloaded and resized).
4. Manual corrections: `data-overrides/images.json` (never touched by rebuilds). This always wins, including `null` to hide a wrong photo.

```json
{
  "pinellas-2024-00510-20261118": "https://example.com/house.jpg",
  "13-27-15-67896-000-0110": { "image": "https://example.com/card.jpg", "image_wide": "https://example.com/big.jpg" },
  "hillsborough-2026-30-lands": null
}
```

Key = `listing_id` or `parcel_id`. Value = image URL, a repo file such as `images/parcels/abc.jpg` (commit the file), an object with `image` / `image_wide`, or `null` to hide a wrong photo. Keys starting with `_` are ignored; an invalid entry prints a warning and is skipped. Then run `python3 scripts/rebuild_local.py`, commit and push as above. Only use photos you have the right to show (own photos, or a source that permits hotlinking).

## First-time Pages setup (already done)

These commands were used once. Re-run only if Pages is disabled or the domain changes:

```bash
gh auth setup-git
gh api -X POST repos/erikle927/batdongsanusa/pages \
  -f 'source[branch]=main' -f 'source[path]=/'
gh api -X PUT repos/erikle927/batdongsanusa/pages \
  -f cname=batdongsanusa.com
# After DNS points at GitHub and the certificate is issued:
gh api -X PUT repos/erikle927/batdongsanusa/pages \
  -F https_enforced=true
```

## DNS at Namecheap (already configured separately)

- `A` record for `@` / `batdongsanusa.com` → `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`
- `CNAME` for `www` → `erikle927.github.io`

Check DNS and Pages:

```bash
dig +short batdongsanusa.com
dig +short www.batdongsanusa.com
gh api repos/erikle927/batdongsanusa/pages
```

After a push, the site is usually live within a minute or two at https://batdongsanusa.com and (with a redirect once the custom domain is active) https://erikle927.github.io/batdongsanusa/.

## Languages and mobile

- Vietnamese is the default; English is a one-tap switch (VI / EN buttons in the header on every page). The choice is saved in `localStorage` (`vnTaxdeeds.lang`) and also works from a link: `?lang=en` or `?lang=vi`.
- One set of pages. All dynamic text (cards, calendar, detail pages, rules, labels, footer) uses `T("vietnamese", "english")` in `js/app.js`. Static HTML text (headings, form labels, guide, titles/meta) is translated at load from the dictionary in `js/i18n-en.js` (key = the Vietnamese text in the HTML, value = English). When you edit Vietnamese text in an HTML page, update the matching key in `js/i18n-en.js`.
- Newer pages (guides, about, contact, preview, unsubscribe, khu-vuc/) carry their English inline instead of in the dictionary:
  `data-en="text"`, `data-en-html="markup"`, `data-en-placeholder`, `data-en-aria`, and `<meta name="bds:title-en">` /
  `<meta name="bds:description-en">` for the title and description. Edit both languages in the same tag.
- Listing data (addresses, numbers) is shared by both languages. Dates show as `dd/mm/yyyy` in Vietnamese and `Dec 8, 2026` in English.
- Mobile: responsive CSS at the end of `css/styles.css` (compact header with menu, VI/EN switch always visible, tables collapse into cards via `data-label` on small screens, compact calendar badges, 16px inputs, 44px tap targets).
- Headless check used for this work: Playwright + the box's Chrome at 375x812, 360x740 and 1280x800 in both languages (no JS errors, no horizontal overflow, no leftover Vietnamese in English mode). Scripts live in `/workspace/vn-i18n-test/` (`check.py`, run with `./venv/bin/python check.py`); they expect a static server on port 8923 (`python3 -m http.server 8923 --bind 127.0.0.1` in this folder).

## Cache busting
GitHub Pages sends `Cache-Control: max-age=600`, so browsers can run an old `app.js` against new HTML for up to 10 minutes. All
pages load scripts/CSS as `js/app.js?v=<VERSION>`. After changing any file under `js/` or `css/`, bump the version everywhere:
`python3 scripts/normalize_heads.py --version <new> && python3 scripts/build_public_pages.py` (root pages + this file, then
the generated `khu-vuc/` pages). The current value is `20261213d`.

## Members-only access (sign-up required)

- **Public pages** (no sign-in): `index.html` (landing view: hero with the open-listing COUNT, what members get, newsletter
  box, sign-up call to action — no listing data, teasers or stats unless signed in), `dang-nhap.html`, `giao-duc.html`
  (guides), `xem-truoc.html` (preview with FAKE sample data), `gioi-thieu.html`, `lien-he.html`, `huy-dang-ky.html`,
  `quyen-rieng-tu.html`, `disclaimer.html`, and `khu-vuc/` (67 county pages + index: next auction date, platform, official
  links and a listing count only). Public pages are `STATIC_PUBLIC` in `js/app.js`: they never download `site-data`, even for
  signed-in members.
- **Protected pages** (everything else: tai-san, chi-tiet, lich, ket-qua, da-ban, ban-ngan, chung-chi-thue, cac-quan, quan,
  saved, thong-bao): an inline `<head>` script sends visitors with no stored Supabase session to
  `dang-nhap.html?next=<page>`; after sign-in (or the email confirmation link) they return to `next`. `app.js boot()` checks
  `getSession()` again, and signing out on a protected page leaves it. New protected pages must get the same head script
  (copy it from `tai-san.html`) — only `PUBLIC_PAGES` in `js/app.js` / `js/auth.js` are public.
- **Real enforcement is server-side**: data is only in the PRIVATE bucket `site-data` with storage RLS policy
  `"site-data: authenticated read"` = `FOR SELECT TO authenticated USING (bucket_id = 'site-data')`. No anon policy exists, so
  the publishable key alone gets "Object not found". `js/app.js fetchJson("data/...")` downloads via
  `window.BDS_SB.storage.from("site-data").download(...)` with the user's session and caches per tab (memory +
  sessionStorage `bds.data.v1:*`, cleared on sign-out). An expired/invalid session is sent back to sign-in.
- **Still public**: images (`images/parcels/*`, `images/short-sales/*`) and the HTML/JS/CSS. Old commits in git history
  still contain the old `data/*.json` (removed from the tree in the gating commit, not purged from history).
- Auth URL config: Site URL `https://batdongsanusa.com`; redirect allow list `https://batdongsanusa.com/**`,
  `https://www.batdongsanusa.com/**`.

## Accounts (Supabase Auth)

- Supabase project: **batdongsanusa** (ref `fqquopmqgwndnnfzhiwb`, us-east-1, free plan, org "erikle927's Org").
- Client: `js/auth.js` (loaded on every page after `js/app.js`), using supabase-js **2.120.0** pinned from jsDelivr
  (`dist/umd/supabase.js`, with an SRI `integrity` hash). Upgrade = change the version + recompute the sha384 hash.
- `js/auth.js` contains only the project URL and the **public publishable key** (`sb_publishable_...`). That key is
  safe in the browser because every table is protected by RLS. **Never** put a `service_role` / secret key in this repo.
- Features: email + password sign-up (email confirmation ON), sign-in, sign-out, forgot/reset password
  (`dang-nhap.html?mode=signin|signup|forgot|reset`), header account menu (`#account-slot`), home call-to-action
  (`#account-cta`), ♡ save buttons on cards and detail pages, `saved.html`, and alert settings saved to the account
  on `thong-bao.html` when signed in (localStorage fallback when signed out). No alert emails are sent yet.
- Tables (public schema, RLS on, owner-only policies `TO authenticated` with `(select auth.uid()) = user_id`;
  `anon` has no grants):
  - `saved_listings(user_id uuid → auth.users, listing_id text, created_at)`, PK (user_id, listing_id); select/insert/delete.
  - `alert_prefs(user_id uuid PK → auth.users, counties text[], max_bid numeric, email_opt_in bool, auction_type, frequency, updated_at)`; select/insert/update/delete.
- Auth email links point to `https://batdongsanusa.com/dang-nhap.html?confirmed=1` (sign-up) and
  `https://batdongsanusa.com/dang-nhap.html?mode=reset` (password reset). On localhost the current origin is used.

### Dashboard settings that must be set by hand (no API tool for these)

1. Supabase Dashboard → project **batdongsanusa** → Authentication → URL Configuration
   - Site URL: `https://batdongsanusa.com`
   - Redirect URLs: add `https://batdongsanusa.com/**` and `https://www.batdongsanusa.com/**`
2. Authentication → Emails → SMTP Settings: enable custom SMTP (Resend, Postmark, SES, SendGrid...).
   The built-in mailer only delivers to members of the Supabase org and only a few emails per hour, so real
   visitors cannot receive confirmation / reset emails until custom SMTP is set up.

## Recently sold page (`da-ban.html`)

- Built entirely in the browser from `data/auctions.json` (listings with `status == "sold"`), so a normal `python3 scripts/rebuild_local.py` refresh updates it. No hand-edited data and no extra build step.
- Card = photo + "Sold for $X" (`winning_bid`) + auction date, address, save heart, and an "Auction Equity" bar.
- **Auction Equity = `just_value` (county Property Appraiser just/market value estimate) − `winning_bid`.** It is shown only when both numbers exist and are > 0 (a negative result is shown as "−", in grey). `assessed_value` is not used.
- The homepage "Recently sold" section shows the 3 newest sold listings; it hides itself if there are none.

## Short sales page (`ban-ngan.html`)

- Data comes from Lisa's file `/workspace/short-sales/short_sales_latest.json` (or, if that is missing, per-county CSVs in
  `/workspace/short-sales/<county>/*.csv`). `python3 scripts/rebuild_local.py` calls `scripts/build_short_sales.py`, which
  cleans the rows and writes `data/short_sales.json`. If there is no source, it writes an empty list and the page shows
  "Đang cập nhật / Coming soon". The short-sales step never fails the rebuild.
- **Copyright:** `photo_urls` (MLS listing photos) are dropped by the build script and never downloaded, copied or hotlinked.
  A card shows our own cached parcel image `images/parcels/<parcel_id>.jpg` only when the parcel_id matches; otherwise it
  shows the neutral placeholder.
- Cards link out to `listing_url` (https only, new tab, `rel="noopener noreferrer nofollow"`). The listing agent and
  brokerage are shown on the card as MLS attribution.
- Est. discount = county `just_value` − `list_price`, shown only when both exist (otherwise the source's
  `est_discount_usd`, if present, is used and the county value is derived from it).
- Counties for this page: Pinellas, Hillsborough, Pasco, Manatee, Sarasota.
- Nav: "Miễn trừ trách nhiệm / Disclaimer" was moved out of the main nav (it stays in the footer) to make room for "Bán ngắn / Short Sales".
- Status: each listing has `status` active / pending / unverified (blank or unknown becomes unverified). Cards show a small
  "Đang chờ / Pending" or "Chưa xác minh / Unverified" badge. The status filter defaults to Active + Pending; Unverified
  is shown only when chosen. The filter options and the count line show counts.
- Bottom bar "Giá niêm yết so với giá trị quận / List price vs. county just value" = `just_value` vs `list_price`, hidden when
  `just_value` is null. Sort "Rẻ nhất so với giá trị quận / Lowest vs. county value" orders by percentage, below-value first.
- Data checks written to `issues` in `data/short_sales.json`: duplicate ids, duplicate addresses, missing/zero price,
  missing address, non-https listing URLs (an http:// URL is upgraded only if the https version responds), and brokerage
  suffixes ("INC"/"LLC") split from the agent name by a stray comma, which are merged back.
- Short-sale photos (county public records only, never the MLS `photo_urls`): `scripts/short_sale_images.py` is called by
  `build_short_sales.py` and writes `images/short-sales/<MLS id>.jpg` (max 800px, JPEG q82) plus `images/short-sales/manifest.json`.
  Order: Manatee County Property Appraiser building photo (photo.server) -> county aerial centred on lat/lon (HCPA 2025,
  Pinellas 2026, Pasco 2026, Sarasota 2026, Manatee 2025) -> Esri World Imagery only if the county service fails -> placeholder.
  Hillsborough's `streetLevelURL` is Google Street View, so it is not used; Pinellas, Pasco and Sarasota publish no building photos.
  Incremental: ids already in the manifest are never refetched; "no image" ids are retried after 7 days. Requests are throttled
  and retried, and any failure just leaves the card on the placeholder. Cards show a credit line ("Ảnh: ..." / "Photo: ...",
  or "Ảnh vệ tinh" / "Aerial: ..."). Commit `images/short-sales/` with the data.

## Tax certificates page (`chung-chi-thue.html`, nav "Chứng chỉ thuế / Tax Certificates")

- Property tax certificates (real estate liens), not tax deeds. The page is rendered by `js/tax-certificates.js` (guide,
  per-county 2027 dates/platform/links, filterable list) from `data/tax_certificates.json`; all text uses `T(vi, en)`.
- The guide cites Florida Statutes ch. 197 (197.172, .402, .432, .4725, .472, .482, .502, .542); figures were verified against the
  2026 statute text on leg.state.fl.us and each Tax Collector's page on 2026-12-10. Re-check the facts and the `COUNTIES`
  block in `scripts/build_tax_certificates.py` (2027 sale dates, platforms, links) each autumn; `python3 scripts/build_tax_certificates.py --check-links`
  prints the HTTP status of every link (LienHub, county-taxes.com and RealAuction answer scripts with a Cloudflare 403 browser check;
  they are linked from the counties' own official pages and open fine in a browser).
- `python3 scripts/rebuild_local.py` runs `scripts/build_tax_certificates.py` last. It never fails the rebuild and keeps the previous
  data if a fetch fails. `generated_at` only changes when content changes (no timestamp-only diffs to revert).
- **Only genuinely public, unauthenticated data is ingested.** Sarasota publishes its county-held certificates as a PDF
  (`https://www.sarasotataxcollector.gov/files/docs/CountyHeldCertificates.pdf`, parsed with `pdftotext -layout`; needs poppler-utils).
  Addresses / property use come from the Sarasota Property Appraiser's public parcel page (`/propertysearch/parcel/<id>`,
  robots.txt allows it, 1.1 s throttle, cached in `scripts/sarasota_parcel_cache.json`; commit the cache).
- Pinellas, Hillsborough, Pasco and Hernando keep county-held certificates inside LienHub / RealAuction / county-taxes.com
  (Cloudflare browser check and/or registered-bidder login). We do not bypass that, so those counties are `list_status:"links_only"`:
  the page shows a clear note and official links, never invented data.
- Hillsborough rows (if a public list ever appears) would link through `appraiser_links.py` (`appraiser_url()` in the build script).
- Purchase prices in the Sarasota PDF are as of the PDF date (shown on each card); county-held interest accrues at 1.5%/month.

## Buyer stats: counties where 3rd-party bidders win the most (`ket-qua.html` section + homepage teaser)

- `scripts/build_buyer_stats.py` (last step of `rebuild_local.py`, never fails the rebuild) reads the statewide
  `/workspace/tax-deed-data/master_listings.json` and writes `data/buyer_stats.json`: per county, sold listings whose
  `buyer_type` is "3rd Party Bidder" or "Cert Holder", plus the 3rd-party share %. It also stores the sale-date window and
  `as_of` (newest `last_updated`). No numbers are hardcoded. `generated_at` only changes when content changes.
- `js/buyer-stats.js` renders the section on `ket-qua.html` (sortable by count or %, minimum-recorded-sales filter, our 5
  areas highlighted) and a top-5 teaser on the homepage (`#bs-home-section`).

## Property Appraiser links (all counties)
All per-listing appraiser links go through `scripts/appraiser_links.py` (statewide rules, checked 2026-12-10):
http -> https for every host that serves the same parcel page over https (`UPGRADE_HOSTS`); whitespace trimmed (Martin);
Nassau `maps.nassauflpa.com` -> `maps.ncpafl.com`; Lee `PropertyQuery.aspx?STRAP=` -> `DisplayParcel.aspx?FolioID=<id>`
(folio read from LeePA's 302 redirect, cached in `scripts/lee_folio_cache.json`, commit it; no folio -> Lee property search);
Osceola (`ira.property-appraiser.org` 404) and St. Lucie (`rerecordcard` needs the account number) -> their parcel search
pages. Known caveats: qPublic (Schneider) may show a Cloudflare check to scripts (fine in a real browser); Highlands
`hcpao.org` serves an incomplete certificate chain (some browsers warn); Escambia `escpa.org` failed in the box's Chrome over
HTTP/2 but returns the parcel page over HTTP/1.1.

### Hillsborough / Pasco / Sarasota details
- Hillsborough: HCPA `#/parcel/basic/<id>` needs the PIN (strap), not the 10-digit folio. The source data uses the folio,
  which shows "Cannot read property". `scripts/appraiser_links.py` (called from `convert_listings.py` before output is written)
  maps folio -> PIN via `BasicSearch?folio=` (exact folio match only) and rewrites the link to
  `https://gis.hcpafl.org/propertysearch/#/parcel/basic/<PIN>`. The map is cached in `scripts/hcpa_folio_pin_cache.json`
  (commit it), so later rebuilds only look up new folios, sequentially with a 0.6 s delay.
  If HCPA has no record for the folio, the link becomes `https://gis.hcpafl.org/propertysearch/#/search/basic/folio=<folio>`.

- Pasco and Sarasota source links use `http://`, which returns HTTP 500; they are rewritten to `https://`.
- Mobile (iPhone/Android phones): HCPA's `propertysearch/js/app.js` redirects small screens to `https://gis.hcpafl.org/MobileSearch/`
  (JS, keeps the hash; the mobile app ignores `#/parcel/basic/<PIN>` and shows a blank search form). `?usefullsite=true`
  (the "Link to Full Site" parameter) disables that redirect. So Hillsborough links are
  `https://gis.hcpafl.org/propertysearch/?usefullsite=true#/parcel/basic/<PIN>` (search fallback:
  `https://gis.hcpafl.org/propertysearch/?usefullsite=true#/search/basic/folio=<folio>`). Tested on iPhone 13 (portrait and
  landscape), Pixel 7, iPad Mini and desktop Chrome. `MobileSearch/?pin=<PIN>` also opens the parcel on the mobile site, but
  shows the mobile layout on desktop too.

### Short sales: statewide batches (batch 1 on 2026-12-10: 601 listings, 14 counties)

- A new batch only needs `python3 scripts/rebuild_local.py` (then commit any new `images/short-sales/*.jpg`,
  `manifest.json` and `scripts/short_sale_geo_cache.json`, and push). No code change is needed for new counties.
- The county filter on `ban-ngan.html` is built from the data: every county present, A-Z, with counts. County names and
  slugs for all 67 counties come from `scripts/fl_county_offices.json` ("St. Lucie" -> `st-lucie`, "Saint Johns" -> `st-johns`).
- Missing, blank or zero values for just_value, beds, baths, sqft, lot size and year built are stored as null and shown as
  "không có" / "n/a", never 0. A listing without a county just value shows "County just value: n/a" in the comparison bar
  and sorts last under "Lowest vs. county value".
- Photos: the 5 Tampa Bay counties (Pinellas, Hillsborough, Pasco, Sarasota, Manatee) keep cached public-record images in
  `images/short-sales/`. Every other county shows a hotlinked public Esri World Imagery aerial (no repo files), the same
  policy as tax-deed listings outside the cached counties.
- Listings without lat/lon get coordinates from the Florida DOR statewide cadastral parcel layer (by parcel id) or the
  US Census geocoder (by address), cached in `scripts/short_sale_geo_cache.json`. Listings that can't be located show the
  placeholder.
- Short-sale cards have no Property Appraiser button (they link to the listing page), so `appraiser_links.py` is not
  involved.
- Batch 2 (2026-12-10): 1,006 listings, 26 counties. Listings removed from Lisa's file are dropped from `data/short_sales.json`,
  and `short_sale_images.py` deletes their cached image, manifest row and geocode entry.
- "Check PA match" in `data_notes`: the JSON does not carry `data_notes`, so the build reads it from
  `/workspace/short-sales/florida_short_sales_latest.xlsx` (or the per-county CSVs) by listing id, only if that file covers
  every current id. Those listings get `pa_check: true`, show an amber "cần kiểm tra / needs check" tag on the comparison bar,
  are not counted as "below county value", and sort after the confident comparisons in "Lowest vs. county value".
- Final batch (2026-12-10): 1,194 listings, 58 counties. The ban-ngan county filter lists all 67 counties (0 for the 9 with
  none); choosing a county with no short sales shows "Hiện chưa có bán ngắn / No short sales found right now".
  County pages (`quan.html`) have a short-sales section with the county's count and a link, or the same message.

## Security hardening (2026-12-11)

- **Escaping:** listing/certificate fields inserted into HTML go through `escapeHtml` (js/app.js) or `esc` (js/auth.js,
  js/tax-certificates.js, js/buyer-stats.js). Status/auction-type badge fallbacks, coordinates, beds/baths, the status badge
  class, and certificate number/year/rate are escaped too. The short-sale and sold card titles (`ssTitle`, `soldTitle`) are
  escaped once, where they are inserted; don't escape them inside the helper as well or "&" shows as "&amp;".
- **Content-Security-Policy:** every HTML page has a CSP `<meta>` tag plus
  `<meta name="referrer" content="strict-origin-when-cross-origin">`, right after the viewport meta. It allows this site,
  jsDelivr (supabase-js), Google Fonts, the Supabase project (https + wss) and Cloudflare Turnstile (script/frame/connect).
  Images may come from any https host, data: or blob:. `script-src`/`style-src` keep `'unsafe-inline'` because the pages have
  small inline head scripts (language + members-only redirect) and inline `style=""` attributes. If you add a new external
  script, font, API or iframe, add its origin to the CSP on every page.
- **Passwords:** minimum length is **8** on the server (Supabase auth `password_min_length = 8`) and in the browser
  (`PASSWORD_MIN` in js/auth.js, sign-up and set-new-password forms, with a bilingual hint).
- **Sign-up message:** signing up with an email that already has an account shows a neutral message that doesn't reveal
  whether the account exists, with links to sign in and reset the password.

## Cloudflare Turnstile (optional bot check, currently OFF)

The sign-in, sign-up and forgot-password forms support Cloudflare Turnstile. It is **off**: `TURNSTILE_SITE_KEY = ""` near the
top of `js/auth.js`. While it is empty nothing is rendered, no Turnstile script is loaded, and no `captchaToken` is sent.
Supabase CAPTCHA protection is also off (`security_captcha_enabled = false`).

To turn it on (do the steps in this order so visitors are never locked out):

1. Cloudflare dashboard → Turnstile → Add widget. Hostnames: `batdongsanusa.com`, `www.batdongsanusa.com` (add
   `localhost` only if you test locally). Widget mode: Managed. Copy the **site key** and the **secret key**.
2. In `js/auth.js` set `TURNSTILE_SITE_KEY = "<site key>"` (public; never put the secret key in the repo).
3. Bump `?v=` everywhere (`python3 scripts/normalize_heads.py --version <new> && python3 scripts/build_public_pages.py`), then commit and push. Wait for GitHub Pages to deploy and check that the
   widget shows on `dang-nhap.html` (sign in, sign up, forgot password).
4. Only then enable verification in Supabase: Authentication → Attack Protection → Enable CAPTCHA protection,
   provider **Turnstile**, paste the **secret key**. (Management API equivalent: `security_captcha_enabled: true`,
   `security_captcha_provider: "turnstile"`, `security_captcha_secret: "<secret>"`.) If Supabase is enabled before the site
   sends tokens, every sign-in, sign-up and reset request fails with "captcha protection: request disallowed".
5. Test sign-in, sign-up and forgot password on the live site.

To turn it off again: disable CAPTCHA in Supabase first, then set `TURNSTILE_SITE_KEY = ""`, bump `?v=`, commit and push.
The CSP already allows `https://challenges.cloudflare.com` (on every page, including `khu-vuc/`).
(Checked 2026-12-11: these steps are still accurate after the marketing work; Turnstile is only on `dang-nhap.html`, the
newsletter and contact forms do not use it.)

## Marketing features (2026-12-11)

**Analytics (in-house, cookieless).** `js/analytics.js` (every page) inserts rows into `public.analytics_events`:
`page_view`, `signup_started`, `signup_completed`, `email_confirmed`, `property_saved`, `newsletter_subscribed`,
`contact_sent`. A row has the event, the path (no query/hash), the external referrer (origin + path, page views only), utm_*
from the first page of the tab, a random per-tab id in sessionStorage (`bds.sid`), the language and, when signed in, the user
id. **No cookies, no IP.** Nothing is sent when the browser has Do Not Track or Global Privacy Control on. Browsers can only
INSERT (column grants + RLS); nobody can read the table with the publishable key.
Report: `python3 scripts/analytics_report.py` (7 and 30 days; `--json` for raw). Uses the Management API token.

**Attribution at sign-up.** The first landing page of a tab stores utm_*, the external referrer and the landing path in
sessionStorage `bds.attr.v1`; sign-up sends them in `options.data` (user_metadata) with `newsletter_opt_in` and `signup_lang`.

**Newsletter.** Unchecked opt-in at sign-up + an email-only box on the home page and in the footer.
Table `public.newsletter_subscribers` (unique lowercase email, random `unsubscribe_token`, `unsubscribed_at`). The boxes call
the SECURITY DEFINER RPC `public.newsletter_subscribe(email, source, lang)`, which validates the email and inserts it or does
nothing if it is already listed (an unsubscribed email stays unsubscribed), so the answer is the same neutral "you're on the
list" message either way. Browsers can't read the table (direct INSERT of email/source/lang is also allowed by RLS).
The sign-up opt-in is added by the trigger `newsletter_from_signup` on `auth.users` **after the email is confirmed**.
Unsubscribe: `https://batdongsanusa.com/huy-dang-ky.html?token=<unsubscribe_token>` calls the SECURITY DEFINER RPC
`public.newsletter_unsubscribe(uuid)`, which only flips that token's row and returns true/false. Nothing can list emails.
No email is sent by the site. **Export** before each send:
`python3 scripts/export_newsletter.py` → `/workspace/newsletter-exports/newsletter_YYYY-MM-DD.csv` (chmod 600, never commit)
with `email, lang, source, subscribed_at, unsubscribe_url`. Import into the email tool, put each row's `unsubscribe_url` and
a postal address in the footer. The home/footer box has no confirmation email: send a one-time "confirm you want this"
email (double opt-in) before the first newsletter.
Weekly issue: `python3 scripts/weekly_digest.py` → `/workspace/digests/YYYY-MM-DD.md` + `.html` (next 14 days, per-county
counts, lowest bids, new this week, short sale highlights). It contains members-only details: keep it out of the repo.

**Contact.** `lien-he.html` form → `public.contact_messages` (insert-only; honeypot field `website`). Read them in the Supabase
dashboard (Table editor) or SQL: `select created_at, name, email, message from contact_messages where handled_at is null
order by created_at desc;` then set `handled_at = now()`. `info@batdongsanusa.com` is shown as "forwarding being set up":
the domain has no MX record yet.

**SEO / sharing.** `robots.txt` (public pages allowed, members pages disallowed, sitemap line), `sitemap.xml` (public pages
only, generated by `build_public_pages.py`, lastmod tracked in `scripts/sitemap_state.json`). Every page has og:* +
`twitter:card=summary_large_image` with `images/og-image.png` (1200×630), `favicon.ico`, `images/apple-touch-icon.png`.
The home page has Organization + WebSite JSON-LD (no listing data). Public pages have a share bar (Messenger, Zalo, copy
link; shared links get `utm_source=<network>&utm_medium=share`). Social links in the footer: fill `SOCIAL_LINKS` at the top
of `js/app.js` (empty = hidden), bump `?v=`.
SQL for all of this: `supabase/2026-12-11_marketing.sql` (already applied).

## Private admin dashboard (live since 2026-12-13, after Erik's go-live yes)
- Page `quan-tri.html` + `js/admin.js` + `css/admin.css`. Own minimal head: `noindex`, no analytics script, no site navigation; it is **not** in `sitemap.xml`, `robots.txt` or any menu (keep it that way: `scripts/normalize_heads.py` skips it; `build_public_pages.py` builds the sitemap from an explicit list). Signed-out visitors see a "please sign in" link (`dang-nhap.html?next=quan-tri.html`) and no data; signed-in non-admins are sent to `index.html`.
- Access is enforced in the database (`supabase/2026-12-13_admin_dashboard.sql`, applied): table `admin_users` (RLS on, no policies, no grants), `is_admin()` and `admin_dashboard(p_days)` are SECURITY DEFINER, check `auth.uid()` against `admin_users`, raise `42501` otherwise; EXECUTE revoked from `public`/`anon`. The RLS on `analytics_events`, `newsletter_subscribers` and `contact_messages` is unchanged. Seeded with erik.le927@gmail.com.
- To add or remove an admin: `insert into public.admin_users(user_id) values ('<auth user id>')` / `delete from public.admin_users where user_id = '<id>'` (Supabase SQL editor or Management API).
- **Members tab** (preview branch `members-preview`; production waits for Erik's yes): `quan-tri.html#members` (or the "Thành viên / Members" tab). One RPC, `admin_members()` (`supabase/2026-12-13_admin_members.sql`, applied; rollback `drop function public.admin_members();`): SECURITY DEFINER, `search_path=''`, raises `not found` (42501) unless `is_admin()`; EXECUTE revoked from public/anon, granted to authenticated. No new tables or grants. Returns members (email, sign-up date, email confirmed, last sign-in, source from `user_metadata` utm_*/referrer/landing_page, latest `disclaimer_agreements` row, newsletter status matched by user_id or email) and newsletter-only subscribers (no account). Source shows "Unknown" when the account has no sign-up metadata (accounts created before attribution existed) and "Direct (no UTM/referrer)" when it was recorded but empty. Search by email, sort by sign-up date, CSV built in the browser (Blob; no server request; cells starting with `= + - @` are prefixed with `'`). The page never logs emails and sends no analytics.
- Erik opens `https://batdongsanusa.com/dang-nhap.html?next=/quan-tri.html` and signs in with his normal account; an admin is taken straight to the dashboard (a plain sign-in by an admin also goes there). No link to it anywhere.
- Ranges: 7 / 30 / 90 days or all time (America/New_York days). Counts only: no emails or message text are returned.

## Disclaimer & Terms of Use agreement (LIVE, version 1.0, effective 2026-12-13)

Approved by Erik; final text from Alex's `disclaimer-draft-v1.md` (attorney-review notes are NOT page content and are not in the repo).
- Version constant: `DISCLAIMER_VERSION = "1.0"` in `js/app.js` (exposed as `window.BDS_DISCLAIMER_VERSION`). Bump it (e.g. "1.1") and update the version/date line on `dieu-khoan.html` when the wording changes; every member then sees the blocking re-agree modal. The DB accepts any version string made of letters, digits, `.`, `_`, `-`.
- Page: `dieu-khoan.html` (public, indexed, in the sitemap via `STATIC_PAGES` in `build_public_pages.py`): 7 sections in Vietnamese + English (`data-en`), "Phiên bản 1.0 – Hiệu lực 13/12/2026". The older `disclaimer.html` stays as the general site disclaimer.
- Sign-up form (`js/auth.js`): required, unchecked `#au-terms` checkbox ("Tôi đã đọc và đồng ý với ..."), separate from the optional newsletter box; the Create account button stays disabled until it is ticked; `disclaimer_version` + `disclaimer_agreed_at` go into the sign-up `user_metadata`.
- Members: `ensureDisclaimerAgreement()` runs after sign-in / page load. If their latest row in `disclaimer_agreements` is not the current version, a blocking modal offers "I agree" (RPC `record_disclaimer_agreement`) or "Log out". Accounts less than 30 days old whose sign-up metadata already carries the current version are recorded silently on first visit. It fails open on network/database errors. `quan-tri.html` does not load `auth.js`, so the modal never appears on the admin dashboard.
- SQL (applied): `supabase/2026-12-13_disclaimer.sql` (table `disclaimer_agreements`, RLS own-rows select/insert, RPC) and `supabase/2026-12-13_disclaimer_enforce.sql` (BEFORE INSERT trigger `disclaimer_required` on `auth.users`: rejects sign-ups without a well-formed `disclaimer_version` and a recent `disclaimer_agreed_at`). The `app_metadata.disclaimer_waived = true` bypass does NOT work when creating users through the Auth admin API (GoTrue inserts the row before applying app_metadata): to create a user from a script, pass `user_metadata` with `disclaimer_version` and a current `disclaimer_agreed_at` instead. Rollback: `drop trigger if exists disclaimer_required on auth.users;`.
- Footer reminder: property pages (`PROPERTY_PAGES` in `js/app.js`) and emails (`scripts/disclaimer_text.py`, used by `scripts/weekly_digest.py`; use it in any future alert/newsletter template).
