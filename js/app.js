/* Bất Động Sản USA — shared front-end */
(function () {
  "use strict";

  /* ---- language (vi default, en optional; choice kept in localStorage) ---- */
  const STORAGE_LANG = "vnTaxdeeds.lang";
  const LANG = (() => {
    try {
      const q = new URLSearchParams(location.search).get("lang");
      if (q === "en" || q === "vi") { localStorage.setItem(STORAGE_LANG, q); return q; }
      const saved = localStorage.getItem(STORAGE_LANG);
      if (saved === "en" || saved === "vi") return saved;
    } catch (_) { /* storage blocked: stay on default */ }
    return "vi";
  })();
  const EN = LANG === "en";
  const LOCALE = EN ? "en-US" : "vi-VN";
  const T = (vi, en) => (EN ? en : vi);
  const MONTHS_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const NOT_SCHEDULED = T("Chưa lên lịch", "Not scheduled");
  document.documentElement.lang = LANG;

  /* Disclaimer & Terms of Use version. THE one place to change it: bump it when the wording changes and every
     member is asked to agree again (js/auth.js reads window.BDS_DISCLAIMER_VERSION). 1.0 = effective 2026-12-13. */
  const DISCLAIMER_VERSION = "1.0";
  window.BDS_DISCLAIMER_VERSION = DISCLAIMER_VERSION;

  const AS_OF_FALLBACK = "2026-11-24";
  const TZ_LABEL = T("giờ miền Đông (America/New_York)", "Eastern Time (America/New_York)");
  const STORAGE_ALERTS = "vnTaxdeeds.alerts.v1";
  const STORAGE_WATCH = "vnTaxdeeds.watch.v1";
  const STORAGE_WAITLIST = "vnTaxdeeds.waitlist.v1";

  const STATUS_LABEL = {
    upcoming: T("Đang mở", "Open"),
    active: T("Đang mở", "Open"),
    sold: T("Đã bán", "Sold"),
    redeemed: T("Đã chuộc (Redeemed)", "Redeemed"),
    cancelled: T("Đã hủy", "Cancelled"),
    lands_available: T("Đất còn lại (Lands Available)", "Lands Available"),
    unknown: T("Không rõ", "Unknown"),
  };
  const TYPE_LABEL = {
    tax_deed: T("Chứng thư thuế (Tax Deed)", "Tax Deed"),
    foreclosure: T("Phát mãi (Foreclosure)", "Foreclosure"),
  };
  const PROP_TYPE_LABEL = {
    single_family: T("Nhà riêng (Single family)", "Single family"),
    vacant_land: T("Đất trống", "Vacant land"),
    vacant_residential: T("Đất trống thổ cư", "Vacant residential land"),
    condo: T("Căn hộ (Condo)", "Condo"),
    mobile_home: T("Nhà di động (Mobile home)", "Mobile home"),
    multi_family: T("Nhà nhiều hộ", "Multi-family"),
    multifamily: T("Nhà nhiều hộ", "Multi-family"),
    vacant_commercial: T("Đất thương mại trống", "Vacant commercial land"),
    commercial: T("Thương mại", "Commercial"),
    industrial: T("Công nghiệp", "Industrial"),
    agricultural: T("Nông nghiệp", "Agricultural"),
    institutional: T("Tổ chức / công trình công", "Institutional / public facility"),
    government: T("Nhà nước", "Government"),
    other: T("Khác", "Other"),
  };
  const SITE_NAME = "Bất Động Sản USA";
  const SITE_HOST = "batdongsanusa.com";
  const SITE_ORIGIN = "https://batdongsanusa.com";
  /* Footer social links: the footer shows only the ones with a URL; with all empty the slot stays hidden. */
  const SOCIAL_LINKS = {
    facebook: "",  // e.g. "https://www.facebook.com/<page>"
    zalo: "",      // e.g. "https://zalo.me/<oa-id>"
    youtube: "",   // e.g. "https://www.youtube.com/@<channel>"
    tiktok: "",    // e.g. "https://www.tiktok.com/@<account>"
  };
  // Featured areas (home page cards, footer). Every one of Florida's 67 counties has data/pages; see areaOptions().
  const LOCAL_AREAS = [
    { slug: "pinellas", label: "Pinellas" },
    { slug: "hillsborough", label: "Hillsborough" },
    { slug: "pasco", label: "Pasco" },
    { slug: "sarasota", label: "Sarasota" },
    { slug: "hernando", label: "Spring Hill (Hernando)", highlightCity: "Spring Hill" },
  ];
  const AREA_BY_SLUG = Object.fromEntries(LOCAL_AREAS.map((a) => [a.slug, a]));

  const TIER_LABEL = {
    full: T("Đầy đủ", "Full"),
    partial: T("Một phần", "Partial"),
    calendar_only: T("Chỉ lịch", "Calendar only"),
  };
  const COVERAGE_CODE_VI = {
    OK: T("Dữ liệu đầy đủ, không có cảnh báo.",
      "Complete data, no warnings."),
    APPRAISER_NOT_MATCHED: T("Không khớp được với dữ liệu thẩm định (Property Appraiser / DOR).",
      "Could not be matched to property appraiser data (Property Appraiser / DOR)."),
    APPRAISER_RECORD_NOT_FOUND: T("Không tìm thấy hồ sơ thẩm định cho thửa này.",
      "No property appraiser record was found for this parcel."),
    CERT_NOT_ON_PLATFORM: T("Nền tảng đấu giá không ghi số chứng nhận thuế (certificate).",
      "The auction platform does not list the tax certificate number."),
    CLERK_SITE_NO_RESPONSE: T("Trang Clerk không phản hồi khi thu thập dữ liệu.",
      "The Clerk's website did not respond when the data was collected."),
    FROM_PUBLISHED_NOTICE: T("Mô tả pháp lý hoặc giờ lấy từ thông báo đăng công của Clerk.",
      "Legal description or time taken from the Clerk's published notice."),
    IN_PERSON_NO_LIST: T("Phiên trực tiếp tại Clerk; chưa thu được danh sách từng tài sản.",
      "In-person sale at the Clerk; the list of individual properties has not been collected."),
    LISTINGS_FROM_PUBLISHED_NOTICE: T("Danh sách lấy từ thông báo đăng công, không phải từ nền tảng đấu giá.",
      "Listings come from the published notice, not from an auction platform."),
    LISTINGS_JS_NOT_CAPTURED: T("Danh sách tài sản trên trang (JavaScript) chưa thu thập được.",
      "The property list on the page (loaded with JavaScript) could not be collected."),
    MATCHED_VIA_ALT_KEY_CROSSWALK: T("Khớp thửa qua mã định danh phụ (alternate key).",
      "Parcel matched through an alternate key."),
    NO_COORDINATES: T("Chưa có tọa độ (lat/lon).",
      "No coordinates (lat/lon) yet."),
    NO_LAND_AREA: T("Chưa có diện tích đất.",
      "No land area yet."),
    NO_LAND_AREA_CONDO: T("Không có diện tích đất (thường gặp với căn hộ/condo).",
      "No land area (common for condos)."),
    NO_SALES_SCHEDULED: T("Trang Clerk ghi rõ hiện không có phiên hoặc tài sản chứng thư thuế được liệt kê.",
      "The Clerk's page states that no tax deed sales or properties are currently listed."),
    NO_SALES_SCHEDULED_ON_PLATFORM: T("Lịch nền tảng đấu giá không có ngày bán chứng thư thuế nào (cả quá khứ lẫn tương lai) trong các tháng đã kiểm tra.",
      "The auction platform's calendar shows no tax deed sale dates (past or future) in the months checked."),
    NO_SITE_ADDRESS: T("Nguồn không cung cấp địa chỉ thửa.",
      "The source does not provide a street address for this parcel."),
    ONLY_PAST_SALE_POSTED: T("Nguồn chính thức chỉ có ngày bán đã qua, chưa có phiên từ hôm nay trở đi.",
      "The official source only lists past sale dates; no sale from today onward is posted yet."),
    OPENING_BID_NOT_FOUND: T("Nguồn không công bố giá mở (opening bid).",
      "The source does not publish an opening bid."),
    RULES_MAY_BE_FORECLOSURE: T("Quy tắc trên trang có thể dành cho phát mãi (foreclosure); cần đối chiếu với chứng thư thuế.",
      "The rules on the page may be for foreclosure sales; check them against tax deed rules."),
    SITE_403: T("Trang nguồn trả lỗi 403 / tường Cloudflare; không vượt qua, nên chưa đọc được danh sách.",
      "The source site returned a 403 error / Cloudflare wall; we did not bypass it, so the list could not be read."),
    SITE_HTTP_500: T("Trang nguồn trả lỗi 500 khi thu thập.",
      "The source site returned a 500 error during collection."),
    TAX_DEED_PAGE_NOT_FOUND: T("Không tìm thấy trang chứng thư thuế của Clerk.",
      "The Clerk's tax deed page was not found."),
    TIME_ASSUMED: T("Giờ bán được suy ra từ giờ chuẩn của quận (không do nguồn đăng).",
      "Sale time is inferred from the county's usual time (not posted by the source)."),
    TIME_NOT_POSTED: T("Nguồn chưa đăng giờ bắt đầu phiên.",
      "The source has not posted a start time for the sale."),
    UNVERIFIED_THIRD_PARTY_DATES_NOT_USED: T("Có ngày từ nguồn thứ ba chưa xác minh — không dùng.",
      "Some dates from an unverified third-party source were not used."),
    CITY_FROM_CITY_LIMITS: T("Thành phố suy ra từ ranh giới đô thị chính thức (khi địa chỉ không ghi thành phố).",
      "City inferred from official city limits (when the address does not list a city)."),
    UNINCORPORATED_BY_CITY_LIMITS: T("Thửa nằm ngoài ranh giới đô thị (xác định bằng tọa độ và bản đồ ranh giới 2021).",
      "Parcel lies outside city limits (determined by coordinates and the 2021 boundary map)."),
    CASE_CERT_NOT_ON_PLATFORM: T("Nền tảng đấu giá không hiện số hồ sơ (case) hay số chứng nhận thuế (certificate).",
      "The auction platform shows neither a case number nor a tax certificate number."),
    MATCHED_VIA_COUNTY_GIS: T("Thông tin thửa lấy từ lớp GIS của quận (không có trong dữ liệu DOR tiểu bang).",
      "Parcel information taken from the county GIS layer (not in the state DOR data)."),
    LISTINGS_FROM_CLERK_LIST_AND_PUBLISHED_NOTICE: T("Danh sách lấy từ bảng Active Tax Deed của Clerk và thông báo đăng công (Notice of Application).",
      "Listings come from the Clerk's Active Tax Deed list and the published Notice of Application."),
    LISTINGS_FROM_PUBLIC_XHR: T("Danh sách lấy từ phản hồi tìm kiếm công khai của nền tảng (không cần đăng nhập).",
      "Listings come from the platform's public search response (no login needed)."),
    LISTINGS_FROM_CLERK_PAGE: T("Danh sách lấy từ trang chứng thư thuế chính thức của Clerk.",
      "Listings come from the Clerk's official tax deed page."),
    CALENDAR_NOT_READ: T("Không đọc được lịch của nền tảng đấu giá; chưa rõ các phiên sắp tới, không có nghĩa là không có phiên nào.",
      "The auction platform's calendar could not be read; upcoming sales are unknown, which does not mean there are none."),
    CALENDAR_OFFLINE_UNREAD: T("Lịch của nền tảng đấu giá đang ngừng hoạt động nên chưa đọc được; chưa rõ các phiên sắp tới.",
      "The auction platform's calendar is offline, so it could not be read; upcoming sales are unknown."),
    DUPLICATE_PLATFORM_ITEM_KEPT_SEPARATE: T("Nền tảng đấu giá có nhiều mục cho cùng một hồ sơ, chứng nhận thuế, thửa đất, ngày bán và giá mở; mỗi mục được giữ riêng với trạng thái của chính nó.",
      "The auction platform has multiple items for the same case, certificate, parcel, sale date and opening bid; each item is shown separately with its own status."),
    BROWSER_CHECK_REQUIRED: T("Không thể đọc nguồn danh sách chính thức bằng công cụ tự động; danh sách được giữ từ lần đọc gần nhất đã lưu trên trình duyệt và cần được kiểm tra thủ công trên trình duyệt.",
      "The official listing source cannot be read automatically; listings are kept from the last saved browser check and need to be checked manually in a browser."),
  };

  const SALE_SOURCE_VI = {
    "auction platform calendar": T("Lịch nền tảng đấu giá", "Auction platform calendar"),
    "official Clerk/auction list": T("Danh sách chính thức của Clerk / sàn đấu giá", "Official Clerk / auction list"),
    "Pinellas Clerk realTDM list (not yet on the RealAuction calendar)": T("Danh sách Clerk realTDM (Pinellas), chưa có trên lịch RealAuction", "Clerk realTDM list (Pinellas), not yet on the RealAuction calendar"),
  };
  const PAGE_SIZE = 24;
  const MISSING_RE = /^(not found|n\/a|na|unknown|confidential|none|null)$/i;

  const state = {
    auctions: null,
    counties: null,
    listings: [],
    ready: null,
  };

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.from((root || document).querySelectorAll(sel)); }
  function isMissing(v) {
    if (v == null || v === "") return true;
    const s = String(v).trim();
    return !s || MISSING_RE.test(s);
  }
  function textOrDash(v) {
    return isMissing(v) ? "—" : String(v).trim();
  }

  function pageName() {
    return document.body.getAttribute("data-page") || "";
  }

  function fmtMoney(n) {
    if (n == null || n === "" || Number.isNaN(Number(n))) return "—";
    return "$" + Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  function fmtMoneyShort(n) {
    if (n == null || n === "" || Number.isNaN(Number(n))) return "—";
    const v = Number(n);
    if (v >= 1000 && Math.abs(v - Math.round(v)) < 0.005) {
      return "$" + Math.round(v).toLocaleString("en-US");
    }
    return fmtMoney(v);
  }
  function fmtDate(iso) {
    if (!iso) return NOT_SCHEDULED;
    const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return iso;
    if (EN) return `${MONTHS_EN[Number(m[2]) - 1]} ${Number(m[3])}, ${m[1]}`;
    return `${m[3]}/${m[2]}/${m[1]}`;
  }
  function isAssumedTime(v) {
    return v === true || v === "yes" || v === "true";
  }
  function formatSaleTime(time, assumed) {
    if (isAssumedTime(assumed)) {
      if (isMissing(time)) return T("giờ dự kiến", "estimated time");
      const t = String(time).replace(/\s*\((giờ dự kiến|estimated time)\)\s*/g, "").trim();
      return t + T(" (giờ dự kiến)", " (estimated time)");
    }
    if (isMissing(time)) return null;
    return String(time).trim();
  }
  function fmtDateTime(iso, time, assumed) {
    const d = fmtDate(iso);
    const t = formatSaleTime(time, assumed);
    if (d === NOT_SCHEDULED) return t || d;
    return t ? `${d} · ${t}` : d;
  }
  function zoneLabel(iso) {
    const s = String(iso || "");
    if (/-06:00$/.test(s)) return T("giờ miền Trung (CT)", "Central Time (CT)");
    if (/-04:00$/.test(s) || /-05:00$/.test(s)) return T("giờ miền Đông (America/New_York)", "Eastern Time (America/New_York)");
    return TZ_LABEL;
  }
  function fmtChecked(s) {
    if (isMissing(s)) return "—";
    const m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/);
    if (!m) return String(s).replace("T", " ");
    return `${fmtDate(`${m[1]}-${m[2]}-${m[3]}`)} ${m[4]}:${m[5]} (${zoneLabel(s)})`;
  }
  function maybeLink(s) {
    if (isMissing(s)) return "—";
    const raw = String(s).trim();
    const m = raw.match(/https?:\/\/[^\s)]+/i);
    if (!m) return escapeHtml(raw);
    const url = m[0].replace(/[.,;]+$/, "");
    const rest = raw.replace(m[0], "").trim();
    return `<a href="${escapeHtml(url)}" rel="noopener" target="_blank">${escapeHtml(url)}</a>${rest ? " " + escapeHtml(rest) : ""}`;
  }
  function asOfDate() {
    return (state.auctions && state.auctions.as_of) || AS_OF_FALLBACK;
  }
  function todayISO() { return asOfDate(); }
  function isUpcoming(listing) {
    const st = listing.status;
    if (st === "upcoming" || st === "active") return true;
    return false;
  }
  function isPastResult(listing) {
    const st = listing.status;
    if (st === "sold" || st === "redeemed" || st === "cancelled" || st === "lands_available") return true;
    if (!listing.sale_date) return false;
    return listing.sale_date < todayISO();
  }
  function slugify(s) {
    return String(s || "")
      .toLowerCase()
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
  }
  function statusClass(s) { return "badge-" + (String(s || "unknown").replace(/[^a-z0-9_-]/gi, "") || "unknown"); }
  function typeClass(t) { return t === "foreclosure" ? "badge-fc" : "badge-td"; }
  function displayAddress(l, opts) {
    opts = opts || {};
    if (isMissing(l.address) || /^(unknown|confidential|not found)$/i.test(String(l.address).trim())) {
      return isUnincorporated(l)
        ? T("Không có địa chỉ đường · ngoài thành phố (unincorporated)", "No street address · unincorporated area")
        : T("Địa chỉ không công bố", "Address not published");
    }
    let addr = String(l.address).trim();
    const legal = addr.match(/Legal:\s*([\s\S]+)/i);
    if (/^No site address/i.test(addr) && legal) {
      addr = T("Mô tả pháp lý: ", "Legal description: ") + legal[1].trim();
    }
    if (opts.short && addr.length > 90) addr = addr.slice(0, 87) + "…";
    return addr;
  }
  function isUnincorporated(l) {
    return l && (l.city_is_unincorporated === "yes" || l.city_is_unincorporated === true);
  }
  function displayCity(l) {
    const city = isMissing(l.city) ? null : prettyCity(l.city);
    if (isUnincorporated(l)) {
      const un = T("ngoài thành phố (unincorporated)", "unincorporated area");
      return city ? (city + " · " + un) : un;
    }
    return city || "—";
  }
  function parseCoverageCodes(raw) {
    if (!raw) return [];
    if (Array.isArray(raw)) {
      return raw.map((it) => {
        if (!it) return null;
        if (typeof it === "string") return { code: it, count: null };
        return { code: it.code, count: it.count != null ? Number(it.count) : null };
      }).filter((it) => it && it.code);
    }
    if (isMissing(raw)) return [];
    return String(raw).split(";").map((part) => {
      part = part.trim();
      if (!part) return null;
      const m = part.match(/^([A-Za-z][A-Za-z0-9_]+)(?::(\d+))?$/);
      return m ? { code: m[1], count: m[2] ? Number(m[2]) : null } : { code: part, count: null };
    }).filter(Boolean);
  }
  function coverageExplain(code) {
    return COVERAGE_CODE_VI[code] || T("Cảnh báo về độ phủ dữ liệu (chưa có diễn giải chi tiết).", "Data coverage warning (no detailed explanation yet).");
  }
  function coverageHTML(raw, opts) {
    opts = opts || {};
    let items = parseCoverageCodes(raw);
    if (!items.length) return "";
    const onlyOk = items.length === 1 && items[0].code === "OK";
    if (!onlyOk) items = items.filter((it) => it.code !== "OK");
    const groups = new Map();
    items.forEach((it) => {
      const text = coverageExplain(it.code);
      if (!groups.has(text)) groups.set(text, new Map());
      const codes = groups.get(text);
      const prev = codes.get(it.code) || 0;
      codes.set(it.code, Math.max(prev, it.count || 0));
    });
    const lis = Array.from(groups, ([text, codes]) => {
      const counts = Array.from(codes.values());
      const total = counts.every((n) => n > 0) ? counts.reduce((sum, n) => sum + n, 0) : 0;
      const count = total ? ` (${total} ${T("tài sản", "properties")})` : "";
      return `<li>${escapeHtml(text)}${escapeHtml(count)}</li>`;
    }).join("");
    const title = opts.title || T("Ghi chú dữ liệu", "Data notes");
    return `<div class="coverage-notes"><h3 class="coverage-title">${escapeHtml(title)}</h3><ul>${lis}</ul></div>`;
  }
  function param(name) {
    return new URLSearchParams(location.search).get(name);
  }
  function unique(arr) { return Array.from(new Set(arr.filter(Boolean))); }

  function numOrNull(v) {
    if (isMissing(v)) return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  function strOrNull(v) {
    return isMissing(v) ? null : String(v).trim();
  }

  function saleSourceLabel(src) {
    if (isMissing(src)) return null;
    return SALE_SOURCE_VI[src] || src;
  }
  function parseUpcomingSales(raw) {
    if (Array.isArray(raw)) {
      /* already structured */
    } else if (isMissing(raw)) {
      return [];
    } else if (typeof raw === "string") {
      const s = raw.trim();
      if (!s) return [];
      if (s.startsWith("[")) {
        try { raw = JSON.parse(s); }
        catch { return []; }
      } else {
        raw = s.split(/\s*;\s*/).filter(Boolean).map((part) => {
          const bits = part.split("|").map((b) => b.trim());
          return { date: bits[0], time: bits[1], active_count: bits[2], listed_count: bits[3] };
        });
      }
    }
    if (!Array.isArray(raw)) return [];
    const out = [];
    const seen = new Set();
    for (const ev of raw) {
      if (!ev || typeof ev !== "object") continue;
      const date = ev.date && /^\d{4}-\d{2}-\d{2}$/.test(String(ev.date)) ? String(ev.date) : null;
      if (!date || seen.has(date)) continue;
      seen.add(date);
      const active = ev.active_count;
      const listed = ev.listed_count;
      out.push({
        date,
        time: isMissing(ev.time) ? null : String(ev.time).trim(),
        time_is_assumed: ev.time_is_assumed,
        active_count: active === "" || active == null ? null : Number(active),
        listed_count: listed === "" || listed == null ? null : Number(listed),
        source: isMissing(ev.source) ? null : String(ev.source).trim(),
      });
    }
    out.sort((a, b) => a.date.localeCompare(b.date));
    return out;
  }
  function numOrNull(v) {
    if (isMissing(v)) return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  function isYes(v) { return String(v || "").trim().toLowerCase() === "yes"; }
  function isNo(v) { return String(v || "").trim().toLowerCase() === "no"; }
  function parseRecentPastSales(raw) {
    if (isMissing(raw)) return [];
    let items = raw;
    if (typeof raw === "string") {
      const s = raw.trim();
      if (!s) return [];
      if (s.startsWith("[")) {
        try { items = JSON.parse(s); }
        catch { return []; }
      } else if (s.includes("|")) {
        items = s.split(/\s*;\s*/).filter(Boolean).map((part) => {
          const bits = part.split("|").map((b) => b.trim());
          return {
            date: bits[0],
            time: bits[1],
            listed_count: bits[2],
            sold_count: bits[3],
            redeemed_count: bits[4],
            cancelled_count: bits[5],
            list_loaded: bits[6],
          };
        });
      } else {
        const out = [];
        const re = /(\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/\d{4})(?:\s*\((\d+)\s*listed\))?/gi;
        let m;
        while ((m = re.exec(s))) {
          let date = m[1];
          if (date.includes("/")) {
            const [mo, d, y] = date.split("/");
            date = y + "-" + String(mo).padStart(2, "0") + "-" + String(d).padStart(2, "0");
          }
          out.push({ date, listed_count: m[2] ? Number(m[2]) : null });
        }
        return out;
      }
    }
    if (!Array.isArray(items)) return [];
    const out = [];
    const seen = new Set();
    for (const ev of items) {
      if (!ev || typeof ev !== "object") continue;
      const date = ev.date && /^\d{4}-\d{2}-\d{2}$/.test(String(ev.date)) ? String(ev.date) : null;
      if (!date || seen.has(date)) continue;
      seen.add(date);
      out.push({
        date,
        time: isMissing(ev.time) ? null : String(ev.time).trim(),
        list_loaded: isMissing(ev.list_loaded) ? null : String(ev.list_loaded).trim().toLowerCase(),
        listed_count: numOrNull(ev.listed_count),
        sold_count: numOrNull(ev.sold_count),
        redeemed_count: numOrNull(ev.redeemed_count),
        cancelled_count: numOrNull(ev.cancelled_count),
        still_active_count: numOrNull(ev.still_active_count),
        source: isMissing(ev.source) ? null : String(ev.source).trim(),
      });
    }
    out.sort((a, b) => a.date.localeCompare(b.date));
    return out;
  }
  function pastSaleSourceHTML(src) {
    if (isMissing(src)) return "—";
    if (SALE_SOURCE_VI[src]) return escapeHtml(SALE_SOURCE_VI[src]);
    if (/Laserfiche/i.test(src)) {
      const url = (String(src).match(/https?:\/\/[^\s)]+/) || [])[0];
      return T("Thư mục công Laserfiche của Clerk", "Clerk's public Laserfiche folder") + (url ? " — " + maybeLink(url) : "");
    }
    return maybeLink(src);
  }
  function countCell(v, loadedNo) {
    if (loadedNo) return "—";
    return v == null || Number.isNaN(v) ? "—" : String(v);
  }
  function recentPastSalesHTML(c) {
    const rows = parseRecentPastSales(c.recent_past_sales && c.recent_past_sales.length ? c.recent_past_sales : c.recent_past_sale_dates);
    if (!rows.length) return `<p class="muted">${T("Chưa có phiên gần đây trong dữ liệu.", "No recent sales in the data yet.")}</p>`;
    const H = {
      date: T("Ngày", "Date"), time: T("Giờ", "Time"), listed: T("Đã liệt kê", "Listed"),
      sold: T("Đã bán", "Sold"), redeemed: T("Đã chuộc", "Redeemed"), cancelled: T("Đã hủy", "Cancelled"),
      note: T("Ghi chú", "Notes"),
    };
    const body = rows.map((ev) => {
      const unloaded = isNo(ev.list_loaded);
      const time = formatSaleTime(ev.time, ev.time_is_assumed) || "—";
      const note = unloaded
        ? `<span class="note-unloaded">${T("Chưa tải danh sách từng tài sản.", "Property-level list not loaded yet.")}</span>`
        : (ev.still_active_count ? (ev.still_active_count + T(" vẫn đang mở", " still open")) : "");
      return `<tr>
        <td data-label="${H.date}">${escapeHtml(fmtDate(ev.date))}</td>
        <td data-label="${H.time}">${escapeHtml(time)}</td>
        <td data-label="${H.listed}">${countCell(ev.listed_count, unloaded)}</td>
        <td data-label="${H.sold}">${countCell(ev.sold_count, unloaded)}</td>
        <td data-label="${H.redeemed}">${countCell(ev.redeemed_count, unloaded)}</td>
        <td data-label="${H.cancelled}">${countCell(ev.cancelled_count, unloaded)}</td>
        <td data-label="${H.note}">${note}${ev.source ? `<div class="muted">${pastSaleSourceHTML(ev.source)}</div>` : ""}</td>
      </tr>`;
    }).join("");
    return `<div class="table-wrap"><table class="sale-schedule past-sales stack">
      <thead><tr><th>${H.date}</th><th>${H.time}</th><th>${H.listed}</th><th>${H.sold}</th><th>${H.redeemed}</th><th>${H.cancelled}</th><th>${H.note}</th></tr></thead>
      <tbody>${body}</tbody>
    </table></div>`;
  }

  const DEPOSIT_TIMING_VI = {
    before_sale: T("Trước phiên (trước khi trả giá)", "Before the sale (before bidding)"),
    at_sale: T("Tại phiên (khi thắng giá)", "At the sale (when you win)"),
    before_sale_and_at_sale_text: T("Văn bản nêu cả trước phiên và tại phiên", "Text mentions both before and at the sale"),
  };
  const PAYMENT_DAY_VI = {
    next_business_day: T("Ngày làm việc tiếp theo", "Next business day"),
    same_day: T("Trong cùng ngày", "Same day"),
  };
  const PAYMENT_METHOD_VI = {
    cash: T("Tiền mặt (cash)", "Cash"),
    "cashier's check": T("Séc thủ quỹ (cashier's check)", "Cashier's check"),
    "cashiers check": T("Séc thủ quỹ (cashier's check)", "Cashier's check"),
    "certified check": T("Séc được chứng nhận (certified check)", "Certified check"),
    "money order": "Money order",
    "wire transfer": T("Chuyển khoản (wire transfer)", "Wire transfer"),
    ACH: "ACH",
    ach: "ACH",
    "no personal checks": T("Không nhận séc cá nhân", "No personal checks"),
  };
  const RULE_NOTE_FIXED = [
    ["deposit text mentions both a pre-sale deposit and a deposit on the winning bid", T("Văn bản quy định đề cập cả đặt cọc trước phiên và đặt cọc khi thắng giá.", "The deposit text mentions both a pre-sale deposit and a deposit on the winning bid.")],
    ["payment text gives both an hours limit and a clock/day deadline", T("Văn bản thanh toán nêu cả hạn theo số giờ và hạn theo đồng hồ hoặc ngày.", "The payment text gives both an hours limit and a clock/day deadline.")],
    ["payment text mentions both a same-day and a next-business-day deadline", T("Văn bản thanh toán nêu cả hạn trong cùng ngày và hạn vào ngày làm việc tiếp theo.", "The payment text mentions both a same-day and a next-business-day deadline.")],
    ["rules text is from a combined foreclosure/tax deed site and may describe foreclosure sales", T("Văn bản quy định lấy từ trang kết hợp phát mãi (foreclosure) và chứng thư thuế; có thể mô tả phiên phát mãi.", "The rules text is from a combined foreclosure/tax deed site and may describe foreclosure sales.")],
    ["rules text is from a combined foreclosure/tax deed site", T("Văn bản quy định lấy từ trang kết hợp phát mãi (foreclosure) và chứng thư thuế; có thể mô tả phiên phát mãi.", "The rules text is from a combined foreclosure/tax deed site and may describe foreclosure sales.")],
    ["no rules text", T("Chưa có văn bản quy định.", "No rules text available.")],
  ];
  function translateRuleNote(note) {
    if (isMissing(note)) return null;
    let rest = String(note).trim();
    const out = [];
    while (rest) {
      rest = rest.replace(/^[;\s]+/, "");
      if (!rest) break;
      const clock = rest.match(/^payment text has several clock deadlines \((.+?)\)(?:;\s*first used)?/i);
      if (clock) {
        out.push(T("Văn bản thanh toán có nhiều giờ hết hạn (" + clock[1] + "); dùng giá trị đầu tiên.", "The payment text lists several clock deadlines (" + clock[1] + "); the first one is used."));
        rest = rest.slice(clock[0].length);
        continue;
      }
      let matched = false;
      for (const [en, vi] of RULE_NOTE_FIXED) {
        if (rest.startsWith(en)) {
          out.push(vi);
          rest = rest.slice(en.length);
          matched = true;
          break;
        }
      }
      if (matched) continue;
      const cut = rest.indexOf("; ");
      out.push(cut < 0 ? rest : rest.slice(0, cut));
      rest = cut < 0 ? "" : rest.slice(cut);
    }
    return out.join(" ");
  }
  function fmtPct(v) {
    if (isMissing(v)) return "—";
    const s = String(v).trim();
    return s.endsWith("%") ? s : s + "%";
  }
  function fmtUsdAmount(v) {
    if (isMissing(v)) return "—";
    const n = Number(String(v).replace(/,/g, ""));
    if (!Number.isFinite(n)) return escapeHtml(String(v));
    return n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });
  }
  function fmtPaymentMethods(v) {
    if (isMissing(v)) return "—";
    return String(v).split(/\s*;\s*/).filter(Boolean).map((m) => {
      const key = m.trim();
      return PAYMENT_METHOD_VI[key] || PAYMENT_METHOD_VI[key.toLowerCase()] || key;
    }).join("; ");
  }
  function fmtDocStamps(v) {
    if (isMissing(v)) return "—";
    const n = Number(v);
    const num = Number.isFinite(n) ? n.toLocaleString(LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : String(v);
    return EN ? "$" + num + " per $100 of the winning bid" : num + " USD / 100 USD giá thắng";
  }
  function rulesHTML(c) {
    const pending = T("Quy định đặt cọc đang cập nhật. Kiểm tra FAQ trên trang đấu giá chính thức.", "Deposit rules are being updated. Check the FAQ on the official auction site.");
    if (!c) return `<p class="pill-wait">${pending}</p>`;
    const timing = isMissing(c.deposit_timing) ? "—" : (DEPOSIT_TIMING_VI[c.deposit_timing] || c.deposit_timing);
    const refund = isNo(c.deposit_refundable) ? T("Không hoàn lại", "Non-refundable") : "—";
    const day = isMissing(c.payment_deadline_day) ? "—" : (PAYMENT_DAY_VI[c.payment_deadline_day] || c.payment_deadline_day);
    const hours = isMissing(c.payment_deadline_hours) ? "—" : (String(c.payment_deadline_hours).replace(/\.0$/, "") + T(" giờ", " hours"));
    const excludes = isYes(c.payment_excludes_weekends_holidays) ? T("Có — không tính cuối tuần và ngày lễ", "Yes — weekends and holidays excluded") : "—";
    const note = translateRuleNote(c.rules_structured_note);
    const rows = [
      [T("Tỷ lệ đặt cọc", "Deposit rate"), fmtPct(c.deposit_pct)],
      [T("Số tiền tối thiểu", "Minimum amount"), fmtUsdAmount(c.deposit_min_usd)],
      [T("Số tiền cố định", "Flat amount"), fmtUsdAmount(c.deposit_flat_usd)],
      [T("Thời điểm đặt cọc", "Deposit timing"), timing],
      [T("Hoàn lại đặt cọc", "Deposit refundable"), refund],
      [T("Thời hạn thanh toán", "Payment deadline"), hours],
      [T("Giờ hết hạn thanh toán", "Payment deadline time"), textOrDash(c.payment_deadline_time)],
      [T("Ngày hết hạn", "Deadline day"), day],
      [T("Không tính cuối tuần / ngày lễ", "Weekends / holidays excluded"), excludes],
      [T("Hình thức thanh toán", "Payment methods"), fmtPaymentMethods(c.payment_methods)],
      [T("Thuế tem (documentary stamps)", "Documentary stamps (doc stamps)"), fmtDocStamps(c.doc_stamps_per_100_usd)],
    ];
    const table = `<div class="table-wrap"><table class="kv rules-table">
      ${rows.map(([k, v]) => `<tr><th>${escapeHtml(k)}</th><td>${v === "—" ? "—" : escapeHtml(v)}</td></tr>`).join("")}
      ${note ? `<tr><th>${T("Ghi chú", "Notes")}</th><td>${escapeHtml(note)}</td></tr>` : ""}
    </table></div>`;
    const enParts = [];
    if (!isMissing(c.deposit_rules)) enParts.push(`<p>${escapeHtml(c.deposit_rules)}</p>`);
    if (!isMissing(c.payment_deadline)) enParts.push(`<p><strong>${T("Hạn thanh toán:", "Payment deadline:")}</strong> ${escapeHtml(c.payment_deadline)}</p>`);
    if (c.rules_source) enParts.push(`<p class="muted">${T("Nguồn quy tắc:", "Rules source:")} ${maybeLink(c.rules_source)}</p>`);
    const collapse = enParts.length
      ? `<details class="rules-source"><summary>${T("Văn bản gốc (tiếng Anh)", "Original text from the source")}</summary><div class="rules-en">${enParts.join("")}</div></details>`
      : "";
    const hasAny = rows.some(([, v]) => v && v !== "—") || note || enParts.length;
    if (!hasAny) {
      return `<p class="pill-wait">${T("Quy định đặt cọc đang cập nhật cho quận này. Kiểm tra FAQ trên trang đấu giá chính thức.", "Deposit rules for this county are being updated. Check the FAQ on the official auction site.")}</p>`;
    }
    return table + collapse;
  }

  function upcomingSalesHTML(c) {
    const sales = c.upcoming_sales_90d || [];
    const days = c.upcoming_sale_days_90d != null ? c.upcoming_sale_days_90d : sales.length;
    const active = c.upcoming_active_listings_90d;
    const listed = c.upcoming_listed_90d;
    if (!sales.length && !days) {
      return `<p class="muted">${T("Chưa có phiên trong 90 ngày tới.", "No sales in the next 90 days.")}</p>`;
    }
    const H = { date: T("Ngày", "Date"), time: T("Giờ", "Time"), open: T("Đang mở", "Open"), listed: T("Đã liệt kê", "Listed"), source: T("Nguồn", "Source") };
    const totals = [];
    if (days) totals.push(`<strong>${days}</strong> ${T("ngày bán", days === 1 ? "sale day" : "sale days")}`);
    if (active != null) totals.push(`<strong>${active}</strong> ${T("tài sản đang mở", "open properties")}`);
    if (listed != null) totals.push(`<strong>${listed}</strong> ${T("mục đã liệt kê", "listed items")}`);
    const rows = sales.map((ev) => {
      const time = formatSaleTime(ev.time, ev.time_is_assumed) || "—";
      const src = saleSourceLabel(ev.source);
      return `<tr>
        <td data-label="${H.date}"><a href="lich.html?date=${encodeURIComponent(ev.date)}">${escapeHtml(fmtDate(ev.date))}</a></td>
        <td data-label="${H.time}">${escapeHtml(time)}</td>
        <td data-label="${H.open}">${ev.active_count == null || Number.isNaN(ev.active_count) ? "—" : ev.active_count}</td>
        <td data-label="${H.listed}">${ev.listed_count == null || Number.isNaN(ev.listed_count) ? "—" : ev.listed_count}</td>
        <td data-label="${H.source}">${src ? escapeHtml(src) : "—"}</td>
      </tr>`;
    }).join("");
    return `
      ${totals.length ? `<p class="sale-totals">${totals.join(" · ")} ${T("trong 90 ngày tới.", "in the next 90 days.")}</p>` : ""}
      ${sales.length ? `<div class="table-wrap"><table class="sale-schedule stack">
        <thead><tr><th>${H.date}</th><th>${H.time}</th><th>${H.open}</th><th>${H.listed}</th><th>${H.source}</th></tr></thead>
        <tbody>${rows}</tbody>
      </table></div>` : ""}`;
  }
  function normalizeListing(raw, countyIndex) {
    const countyName = strOrNull(raw.county || raw.county_name) || "";
    const countySlug = strOrNull(raw.county_slug) || (countyIndex[countyName.toLowerCase()] && countyIndex[countyName.toLowerCase()].slug) || slugify(countyName);
    let saleDate = strOrNull(raw.sale_date || raw.saleDate);
    const auctionDate = strOrNull(raw.auction_date);
    if (!saleDate && auctionDate) saleDate = auctionDate.slice(0, 10);
    const parcel = strOrNull(raw.parcel_id || raw.parcelId || raw.parcel) || "";
    const listingId = strOrNull(raw.listing_id) || raw.id || [countySlug, slugify(parcel), (saleDate || "unscheduled").replace(/-/g, "")].join("-");
    let auctionType = (strOrNull(raw.auction_type || raw.type) || "tax_deed").toLowerCase();
    if (auctionType === "fc" || auctionType === "foreclose") auctionType = "foreclosure";
    if (auctionType === "td" || auctionType === "taxdeed" || auctionType === "tax-deed") auctionType = "tax_deed";
    let status = (strOrNull(raw.site_status) || strOrNull(raw.status) || "unknown").toLowerCase();
    if (status === "active") status = "upcoming";
    let ptype = strOrNull(raw.property_type) || "other";
    if (ptype === "vacant_residential" || ptype === "vacant_commercial") ptype = "vacant_land";
    if (ptype === "multifamily") ptype = "multi_family";
    const cleaned = {};
    for (const [k, v] of Object.entries(raw)) {
      cleaned[k] = isMissing(v) ? null : v;
    }
    return {
      ...cleaned,
      listing_id: String(listingId),
      county: countyName,
      county_slug: countySlug,
      county_fips: strOrNull(raw.county_fips) || (countyIndex[countySlug] && countyIndex[countySlug].county_fips) || null,
      parcel_id: parcel || null,
      address: strOrNull(raw.address || raw.property_address_or_description || raw.property_address),
      city: strOrNull(raw.city),
      zip: strOrNull(raw.zip || raw.zipcode),
      auction_type: auctionType,
      sale_date: saleDate,
      sale_time: strOrNull(raw.sale_time || raw.saleTime),
      auction_date: auctionDate,
      opening_bid: numOrNull(raw.opening_bid),
      winning_bid: numOrNull(raw.winning_bid != null ? raw.winning_bid : raw.sold_amount),
      buyer_type: strOrNull(raw.buyer_type || raw.sold_to),
      assessed_value: numOrNull(raw.assessed_value),
      just_value: numOrNull(raw.just_value),
      status,
      property_type: ptype,
      lat: numOrNull(raw.lat != null ? raw.lat : raw.latitude),
      lon: numOrNull(raw.lon != null ? raw.lon : (raw.lng != null ? raw.lng : raw.longitude)),
      data_quality_tier: strOrNull(raw.data_quality_tier),
      last_updated: strOrNull(raw.last_updated),
      coverage_tier: strOrNull(raw.coverage_tier),
      case_no: strOrNull(raw.case_no),
      certificate_no: strOrNull(raw.certificate_no),
      city_is_unincorporated: strOrNull(raw.city_is_unincorporated) || (raw.city_is_unincorporated === true ? "yes" : null),
      time_is_assumed: strOrNull(raw.time_is_assumed) || (raw.time_is_assumed === true ? "yes" : "no"),
      coverage_note_code: strOrNull(raw.coverage_note_code),
      coverage_codes: raw.coverage_codes || parseCoverageCodes(raw.coverage_note_code),
      is_sample: !!raw.is_sample,
      land_use_warning_en: landUseWarningText(raw.land_use_warning_en),
      land_use_warning_vi: landUseWarningText(raw.land_use_warning_vi),
    };
  }

  function landUseWarningText(v) {
    if (isMissing(v)) return null;
    const text = String(v).trim();
    return text.toLowerCase() === "none" ? null : text;
  }
  function landUseWarning(l) {
    const vi = landUseWarningText(l.land_use_warning_vi);
    const en = landUseWarningText(l.land_use_warning_en);
    return EN ? (en || vi) : (vi || en);
  }
  function landUseWarningHTML(l) {
    const text = landUseWarning(l);
    if (!text) return "";
    return `<div class="land-use-warning" role="note"><h3>${escapeHtml(T("Cảnh báo sử dụng đất", "Land-use warning"))}</h3><p>${escapeHtml(text)}</p></div>`;
  }
  function landUseWarningTag(l) {
    if (!landUseWarning(l)) return "";
    return `<span class="badge land-use-warning-tag">${escapeHtml(T("⚠ Cảnh báo đất", "⚠ Land-use warning"))}</span>`;
  }

  function normalizeCounty(raw) {
    const auctionUrl = strOrNull(raw.auction_url || raw.calendar_url);
    const c = {
      ...raw,
      name: strOrNull(raw.name || raw.county) || "",
      slug: strOrNull(raw.slug || raw.county_slug) || slugify(raw.name || raw.county || ""),
      county_fips: strOrNull(raw.county_fips || raw.fips),
      auction_url: auctionUrl,
      clerk_tax_deed_page: strOrNull(raw.clerk_tax_deed_page),
      next_sale_date: strOrNull(raw.next_sale_date),
      next_sale_time: strOrNull(raw.next_sale_time),
      upcoming_sale_dates: strOrNull(raw.upcoming_sale_dates),
      upcoming_sales_90d: parseUpcomingSales(raw.upcoming_sales_90d),
      upcoming_sale_date_list: Array.isArray(raw.upcoming_sale_date_list) ? raw.upcoming_sale_date_list : [],
      upcoming_sale_days_90d: raw.upcoming_sale_days_90d == null ? null : Number(raw.upcoming_sale_days_90d),
      upcoming_active_listings_90d: raw.upcoming_active_listings_90d == null ? null : Number(raw.upcoming_active_listings_90d),
      upcoming_listed_90d: raw.upcoming_listed_90d == null ? null : Number(raw.upcoming_listed_90d),
      recent_past_sale_dates: strOrNull(raw.recent_past_sale_dates),
      recent_past_sales: parseRecentPastSales(raw.recent_past_sales && raw.recent_past_sales.length ? raw.recent_past_sales : raw.recent_past_sale_dates),
      deposit_rules: strOrNull(raw.deposit_rules),
      payment_deadline: strOrNull(raw.payment_deadline),
      deposit_pct: strOrNull(raw.deposit_pct),
      deposit_min_usd: strOrNull(raw.deposit_min_usd),
      deposit_flat_usd: strOrNull(raw.deposit_flat_usd),
      deposit_timing: strOrNull(raw.deposit_timing),
      deposit_refundable: strOrNull(raw.deposit_refundable),
      payment_deadline_hours: strOrNull(raw.payment_deadline_hours),
      payment_deadline_time: strOrNull(raw.payment_deadline_time),
      payment_deadline_day: strOrNull(raw.payment_deadline_day),
      payment_excludes_weekends_holidays: strOrNull(raw.payment_excludes_weekends_holidays),
      payment_methods: strOrNull(raw.payment_methods),
      doc_stamps_per_100_usd: strOrNull(raw.doc_stamps_per_100_usd),
      rules_structured_note: strOrNull(raw.rules_structured_note),
      rules_source: strOrNull(raw.rules_source),
      access_notes: strOrNull(raw.access_notes),
      coverage_tier: strOrNull(raw.coverage_tier),
      coverage_note_code: strOrNull(raw.coverage_note_code),
      coverage_codes: raw.coverage_codes || parseCoverageCodes(raw.coverage_note_code),
      auction_method: strOrNull(raw.auction_method),
      url_verified: !!(raw.url_verified || auctionUrl),
      url_source: strOrNull(raw.url_source) || (auctionUrl ? "researcher_counties" : null),
      url_status: raw.url_status || (auctionUrl ? "verified" : "dang_cap_nhat"),
      has_listing_data: !!(raw.has_listing_data || raw.listing_count),
    };
    if ((!c.upcoming_sale_date_list || !c.upcoming_sale_date_list.length) && c.upcoming_sales_90d.length) {
      c.upcoming_sale_date_list = c.upcoming_sales_90d.map((ev) => ev.date);
    }
    if (c.upcoming_sale_days_90d == null && c.upcoming_sales_90d.length) c.upcoming_sale_days_90d = c.upcoming_sales_90d.length;
    return c;
  }

  /* ---------- members-only data ----------
     Site data (data/*.json, data/by_county/*.json) is NOT published on GitHub Pages any more. It lives in the PRIVATE
     Supabase Storage bucket "site-data"; a storage RLS policy lets only signed-in (authenticated) users read it.
     We download it with the visitor's own session through the shared supabase-js client from auth.js (window.BDS_SB)
     and keep it in memory + sessionStorage for this tab. */
  const DATA_BUCKET = "site-data";
  // Pages anyone can open. They never download members-only data (site-data bucket).
  const PUBLIC_PAGES = { home: 1, login: 1, privacy: 1, disclaimer: 1, education: 1, about: 1, contact: 1, preview: 1, unsubscribe: 1, terms: 1, "public-county": 1, "public-counties": 1 };
  const STATIC_PUBLIC = { login: 1, privacy: 1, disclaimer: 1, education: 1, about: 1, contact: 1, preview: 1, unsubscribe: 1, terms: 1, "public-county": 1, "public-counties": 1 };
  const _dataCache = {};
  const SS_PREFIX = "bds.data.v1:";
  let _sessionPromise = null;

  function isPublicPage() { return !!PUBLIC_PAGES[pageName()]; }

  function loginRedirect() {
    let pg = location.pathname.split("/").pop() || "index.html";
    if (!/\.html$/.test(pg)) pg += ".html";
    const cur = pg + location.search;
    location.replace("dang-nhap.html?next=" + encodeURIComponent(cur));
  }

  // Resolves to the current Supabase session (or null when signed out / auth unavailable).
  function getSession() {
    if (!_sessionPromise) {
      _sessionPromise = (async () => {
        const sb = window.BDS_SB;
        if (!sb) return null;
        try {
          const { data } = await sb.auth.getSession();
          return (data && data.session) || null;
        } catch (_) { return null; }
      })();
    }
    return _sessionPromise;
  }

  async function fetchJson(url) {
    const m = /^data\/(.+\.json)$/.exec(url);
    if (!m) {
      const res = await fetch(url, { cache: "no-cache" });
      if (!res.ok) throw new Error(url + " " + res.status);
      return res.json();
    }
    const key = m[1];
    if (_dataCache[key]) return _dataCache[key];
    _dataCache[key] = (async () => {
      try {
        const hit = sessionStorage.getItem(SS_PREFIX + key);
        if (hit) return JSON.parse(hit);
      } catch (_) {}
      const session = await getSession();
      if (!session) {
        if (!isPublicPage()) loginRedirect();
        throw new Error(T("Cần đăng nhập để xem dữ liệu.", "Please sign in to see the data."));
      }
      const { data, error } = await window.BDS_SB.storage.from(DATA_BUCKET).download(key);
      if (error || !data) {
        const st = error && (error.statusCode || error.status || (error.originalError && error.originalError.status));
        // expired/invalid session -> back to sign-in
        if (!isPublicPage() && /^(400|401|403)$/.test(String(st || ""))) {
          try { await window.BDS_SB.auth.signOut({ scope: "local" }); } catch (_) {}
          loginRedirect();
        }
        throw new Error(key + " " + ((error && error.message) || "download failed"));
      }
      const text = await data.text();
      try { sessionStorage.setItem(SS_PREFIX + key, text); } catch (_) { /* quota: memory cache only */ }
      return JSON.parse(text);
    })();
    _dataCache[key].catch(() => { delete _dataCache[key]; });
    return _dataCache[key];
  }

  async function loadFullListing(listing) {
    if (!listing || !listing.county_slug) return listing;
    if (listing.notes || listing.source_url) return listing;
    if (!state._byCounty) state._byCounty = {};
    const slug = listing.county_slug;
    try {
      if (!state._byCounty[slug]) {
        state._byCounty[slug] = fetchJson("data/by_county/" + slug + ".json");
      }
      const doc = await state._byCounty[slug];
      const rows = Array.isArray(doc) ? doc : (doc.listings || []);
      const full = rows.find((r) => (r.listing_id || r.id) === listing.listing_id);
      return full ? Object.assign({}, listing, normalizeListing(full, {})) : listing;
    } catch (_) {
      return listing;
    }
  }

  async function loadData() {
    if (state.ready) return state.ready;
    state.ready = (async () => {
      const [auctionsDoc, countiesDoc] = await Promise.all([
        fetchJson("data/auctions.json"),
        fetchJson("data/counties.json"),
      ]);
      state.auctions = auctionsDoc;
      const countyRows = Array.isArray(countiesDoc) ? countiesDoc : (countiesDoc.counties || []);
      state.counties = countyRows.map(normalizeCounty);
      const countyIndex = {};
      for (const c of state.counties) {
        countyIndex[c.slug] = c;
        countyIndex[c.name.toLowerCase()] = c;
      }
      const rawList = Array.isArray(auctionsDoc) ? auctionsDoc : (auctionsDoc.listings || auctionsDoc.data || []);
      state.listings = rawList.map((r) => normalizeListing(r, countyIndex));
      return state;
    })();
    return state.ready;
  }

  function headerHTML(active) {
    const link = (href, id, label) =>
      `<a href="${href}" ${active === id ? 'aria-current="page"' : ""}>${label}</a>`;
    return `
      <a class="skip" href="#main">${T("Bỏ qua điều hướng", "Skip navigation")}</a>
      <div class="wrap header-inner">
        <a class="brand" href="index.html">
          <span class="brand-mark">BĐS</span>
          <span><span class="brand-name">${SITE_NAME}</span>
          <span class="brand-sub">${SITE_HOST}</span></span>
        </a>
        <div class="lang-switch" role="group" aria-label="${T("Ngôn ngữ", "Language")}">
          <button type="button" data-lang="vi" lang="vi" aria-pressed="${EN ? "false" : "true"}" title="Tiếng Việt">VI</button>
          <button type="button" data-lang="en" lang="en" aria-pressed="${EN ? "true" : "false"}" title="English">EN</button>
        </div>
        <div class="account-slot" id="account-slot"></div>
        <button class="nav-toggle" type="button" aria-expanded="false" aria-label="${T("Mở menu", "Open menu")}">☰</button>
        <nav class="main-nav">
          ${link("index.html", "home", T("Trang chủ", "Home"))}
          ${link("tai-san.html", "listings", T("Tài sản", "Properties"))}
          ${link("da-ban.html", "sold", T("Đã bán", "Recently Sold"))}
          ${link("lich.html", "calendar", T("Lịch", "Calendar"))}
          ${link("ket-qua.html", "results", T("Kết quả", "Results"))}
          ${link("giao-duc.html", "education", T("Hướng dẫn", "Guide"))}
          ${link("ban-ngan.html", "short-sales", T("Bán ngắn", "Short Sales"))}
          ${link("chung-chi-thue.html", "tax-certs", T("Chứng chỉ thuế", "Tax Certificates"))}
        </nav>
      </div>
      ${active === "listings" ? '<div class="coverage-bar"><div class="wrap" id="coverage-text"></div></div>' : ""}`;
  }

  function newsletterFormHTML(source) {
    const id = "nl-" + source;
    return `<form class="nl-form" data-source="${source}" novalidate>
        <label class="sr-only" for="${id}">Email</label>
        <div class="nl-row"><input id="${id}" type="email" name="email" autocomplete="email" inputmode="email" autocapitalize="none" spellcheck="false" required maxlength="254" placeholder="${T("email@cua-ban.com", "you@example.com")}">
        <button class="btn btn-gold" type="submit">${T("Đăng ký", "Subscribe")}</button></div>
        <p class="nl-msg" role="status" aria-live="polite"></p>
        <p class="nl-fine">${T("Bằng việc đăng ký, bạn đồng ý với", "By subscribing you agree to the")} <a href="quyen-rieng-tu.html">${T("Chính sách quyền riêng tư", "Privacy Policy")}</a>.</p>
      </form>`;
  }
  function socialHTML() {
    const names = { facebook: "Facebook", zalo: "Zalo", youtube: "YouTube", tiktok: "TikTok" };
    const links = Object.keys(SOCIAL_LINKS).filter((k) => /^https:\/\//.test(SOCIAL_LINKS[k] || ""));
    if (!links.length) return `<div class="footer-social" hidden></div>`;
    return `<div class="footer-social"><h3>${T("Theo dõi chúng tôi", "Follow us")}</h3><ul>${links.map((k) =>
      `<li><a href="${escapeHtml(SOCIAL_LINKS[k])}" rel="noopener me" target="_blank">${names[k]}</a></li>`).join("")}</ul></div>`;
  }

  function footerHTML() {
    return `
      <div class="wrap footer-grid">
        <div>
          <h3>${SITE_NAME}</h3>
          <p class="site-domain"><a href="${SITE_ORIGIN}">${SITE_HOST}</a></p>
          <p>${T("Danh sách chứng thư thuế (tax deed) tại cả 67 quận của Florida, bằng tiếng Việt.", "Tax deed listings across all 67 Florida counties.")}</p>
        </div>
        <div>
          <h3>${T("Khám phá", "Explore")}</h3>
          <ul>
            <li><a href="tai-san.html">${T("Danh sách tài sản", "Property listings")}</a></li>
            <li><a href="da-ban.html">${T("Đã bán gần đây", "Recently sold")}</a></li>
            <li><a href="ban-ngan.html">${T("Bán ngắn (Short sales)", "Short sales")}</a></li>
            <li><a href="chung-chi-thue.html">${T("Chứng chỉ thuế (lien)", "Tax certificates (liens)")}</a></li>
            <li><a href="lich.html">${T("Lịch đấu giá", "Auction calendar")}</a></li>
            <li><a href="ket-qua.html">${T("Kết quả đấu giá", "Auction results")}</a></li>
            <li><a href="giao-duc.html">${T("Hướng dẫn", "Guides")}</a></li>
            <li><a href="xem-truoc.html">${T("Xem trước trang thành viên", "Member preview")}</a></li>
            <li><a href="gioi-thieu.html">${T("Giới thiệu", "About")}</a></li>
            <li><a href="lien-he.html">${T("Liên hệ", "Contact")}</a></li>
            <li><a href="disclaimer.html">${T("Miễn trừ trách nhiệm", "Disclaimer")}</a></li>
            <li><a href="dieu-khoan.html">${T("Điều khoản sử dụng", "Terms of Use")}</a></li>
            <li><a href="quyen-rieng-tu.html">${T("Chính sách quyền riêng tư", "Privacy Policy")}</a></li>
          </ul>
        </div>
        <div>
          <h3>${T("Khu vực", "Areas")}</h3>
          <ul>
            <li><a href="khu-vuc/pinellas.html">Pinellas</a></li>
            <li><a href="khu-vuc/hillsborough.html">Hillsborough</a></li>
            <li><a href="khu-vuc/pasco.html">Pasco</a></li>
            <li><a href="khu-vuc/sarasota.html">Sarasota</a></li>
            <li><a href="khu-vuc/hernando.html">Spring Hill (Hernando)</a></li>
            <li><a href="khu-vuc/"><strong>${T("Tất cả 67 quận →", "All 67 counties →")}</strong></a></li>
          </ul>
        </div>
        <div>
          <h3>${T("Bản tin email", "Email newsletter")}</h3>
          <p class="nl-lede">${T("Nhận tin về các phiên đấu giá sắp tới. Chỉ cần email, hủy bất cứ lúc nào.", "Get news about upcoming auctions. Just your email; unsubscribe anytime.")}</p>
          ${newsletterFormHTML("footer")}
          ${socialHTML()}
          <h3 class="footer-sources-h">${T("Nguồn", "Sources")}</h3>
          <ul>
            <li>${T("Nền tảng đấu giá của từng quận", "Each county's auction platform")}</li>
            <li>${T("Văn phòng thẩm định tài sản (Property Appraiser)", "County Property Appraiser offices")}</li>
          </ul>
        </div>
      </div>
      <div class="wrap legal">
        <p>${T("Thông tin trên trang chỉ mang tính tham khảo và <strong>không phải lời khuyên pháp lý, thuế hay đầu tư</strong>. Luôn tự kiểm tra với văn phòng Clerk và trang đấu giá chính thức của quận trước khi trả giá.",
          "The information on this site is for reference only and is <strong>not legal, tax or investment advice</strong>. Always verify with the county clerk and the official auction site before bidding.")}
        <a href="disclaimer.html">${T("Miễn trừ trách nhiệm", "Disclaimer")}</a> ·
        <a href="dieu-khoan.html">${T("Điều khoản sử dụng", "Terms of Use")}</a> ·
        <a href="quyen-rieng-tu.html">${T("Chính sách quyền riêng tư", "Privacy Policy")}</a></p>
        ${propertyFooterReminder()}
      </div>`;
  }

  /* One-line disclaimer reminder in the footer of property pages (listings, detail, county, sold, calendar, results,
     short sales, tax certificates, areas, saved). Final wording v1.0. */
  const PROPERTY_PAGES = { listings: 1, detail: 1, county: 1, counties: 1, sold: 1, calendar: 1, results: 1, "short-sales": 1, "tax-certs": 1, saved: 1 };
  function propertyFooterReminder() {
    if (!PROPERTY_PAGES[pageName()]) return "";
    return `<p class="legal-reminder">${T("Thông tin chỉ để tham khảo và có thể không chính xác. Hãy tự kiểm tra với quận và hỏi ý kiến chuyên gia trước khi đặt giá.", "For information only; details may be wrong or out of date. Verify with the county and consult a professional before you bid.")} <a href="dieu-khoan.html">${T("Điều khoản", "Terms")}</a></p>`;
  }

  function lastUpdatedLabel() {
    const raw = (state.auctions && (state.auctions.last_updated || state.auctions.generated_at)) || (state.counties && state.counties[0] && state.counties[0].last_checked);
    if (!raw) return fmtDate(asOfDate()) + " · " + TZ_LABEL;
    return fmtChecked(raw);
  }
  function setCoverage() {
    const el = $("#coverage-text");
    if (!el) return;
    const sample = state.listings.some((l) => l.is_sample) || (state.auctions && state.auctions.is_sample);
    if (sample) {
      el.innerHTML = `<span><strong>${T("Dữ liệu mẫu", "Sample data")}</strong> — ${T("chỉ dùng để xem giao diện, chưa phải danh sách thật.", "for previewing the layout only, not real listings.")}</span><span>${lastUpdatedLabel()}</span>`;
      return;
    }
    const n = (state.auctions && state.auctions.listing_count) || state.listings.length;
    const upcomingN = state.listings.filter((l) => isUpcoming(l) && l.sale_date && l.sale_date >= todayISO()).length;
    const nCounties = new Set(state.listings.map((l) => l.county_slug)).size;
    el.innerHTML = EN
      ? `<span>${n.toLocaleString(LOCALE)} properties in ${nCounties} Florida counties · ${upcomingN.toLocaleString(LOCALE)} open.</span><span>Updated ${lastUpdatedLabel()}</span>`
      : `<span>${n.toLocaleString(LOCALE)} tài sản tại ${nCounties} quận Florida · ${upcomingN.toLocaleString(LOCALE)} đang mở.</span><span>Cập nhật ${lastUpdatedLabel()}</span>`;
  }

  function setLang(next) {
    try { localStorage.setItem(STORAGE_LANG, next); } catch (_) { /* ignore */ }
    const url = new URL(location.href);
    url.searchParams.delete("lang");
    location.replace(url.toString());
  }
  function bindLang() {
    $$(".lang-switch [data-lang]").forEach((b) => {
      b.addEventListener("click", () => { if (b.dataset.lang !== LANG) setLang(b.dataset.lang); });
    });
  }

  function bindNav() {
    bindLang();
    const header = $(".site-header");
    const btn = $(".nav-toggle");
    if (!header || !btn) return;
    btn.addEventListener("click", () => {
      const open = header.classList.toggle("open");
      btn.setAttribute("aria-expanded", open ? "true" : "false");
    });
  }

  function badgeRow(l) {
    return `<div class="prop-kicker">
      <span class="badge ${typeClass(l.auction_type)}">${escapeHtml(TYPE_LABEL[l.auction_type] || l.auction_type || "")}</span>
      <span class="badge ${statusClass(l.status)}">${escapeHtml(STATUS_LABEL[l.status] || l.status || "")}</span>
    </div>`;
  }

  // ---- Property photos (real photo when l.image exists, otherwise a clean placeholder) ----
  const SVG_HOUSE = '<svg class="ph-icon" viewBox="0 0 64 64" aria-hidden="true" focusable="false"><path d="M8 31 32 10l24 21" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M14 28v26h36V28" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linejoin="round"/><path d="M26 54V38h12v16" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linejoin="round"/></svg>';
  const SVG_LAND = '<svg class="ph-icon" viewBox="0 0 64 64" aria-hidden="true" focusable="false"><path d="M6 50c10-14 18-14 26-4 8-12 16-12 26 4z" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linejoin="round"/><circle cx="46" cy="18" r="6" fill="none" stroke="currentColor" stroke-width="3.5"/><path d="M6 56h52" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/></svg>';
  function placeholderHTML(l, small) {
    const icon = l && l.property_type === "vacant_land" ? SVG_LAND : SVG_HOUSE;
    return `<div class="ph-box${small ? " ph-small" : ""}">${icon}${small ? "" : `<span class="ph-text">${T("Ảnh không có sẵn", "No photo available")}</span>`}</div>`;
  }
  function safeImgUrl(u) {
    return typeof u === "string" && /^(https?:\/\/|images\/)/i.test(u.trim()) ? u.trim() : null;
  }
  function sourceCredit(src) {
    if (!src) return "";
    const map = {
      "Esri World Imagery": "Esri",
      "HCPA": "HCPA",
      "HCPA Aerials 2025": "HCPA",
      "Pinellas County Aerials 2026": "Pinellas County",
    };
    return map[src] || src;
  }
  function typeLabel(t) {
    if (t === "street_view" || t === "building_photo") return T("Ảnh đường phố", "Street photo");
    if (t === "aerial" || t === "map") return T("Ảnh vệ tinh", "Aerial");
    return "";
  }
  function photoBadges(l) {
    const typ = typeLabel(l.image_type);
    const cred = sourceCredit(l.image_source);
    let html = "";
    if (typ) html += `<span class="ph-type">${escapeHtml(typ)}</span>`;
    if (cred) html += `<span class="ph-credit">${escapeHtml(cred)}</span>`;
    return html;
  }
  function safeMapUrl(u) {
    return typeof u === "string" && /^https:\/\/(www\.)?google\.com\/maps(\?|\/)/i.test(u.trim())
      ? u.trim() : null;
  }
  function photoHTML(l, opts) {
    opts = opts || {};
    const url = safeImgUrl(opts.wide ? (l.image_wide || l.image) : l.image);
    if (!url) return placeholderHTML(l, opts.small);
    const alt = `${T("Ảnh bất động sản", "Property photo")}: ${displayAddress(l, { short: true })}`;
    const badges = opts.small ? "" : photoBadges(l);
    const fit = (l.image_type === "street_view" || l.image_type === "building_photo") ? " ph-fit-contain" : "";
    return `<div class="ph-frame"><img class="ph-img${fit}" src="${escapeHtml(url)}" alt="${escapeHtml(alt)}" loading="${opts.eager ? "eager" : "lazy"}" decoding="async" data-ph="${opts.small ? "s" : "l"}" data-ptype="${escapeHtml(l.property_type || "")}">${badges}</div>`;
  }
  // Broken image URL -> swap in the placeholder (error events don't bubble, so listen in the capture phase).
  document.addEventListener("error", (e) => {
    const t = e.target;
    if (!t || t.tagName !== "IMG" || !t.classList.contains("ph-img")) return;
    const frame = t.closest(".ph-frame") || t;
    frame.outerHTML = placeholderHTML({ property_type: t.dataset.ptype }, t.dataset.ph === "s");
  }, true);

  function cardHTML(l) {
    const img = photoHTML(l);
    const loc = [isUnincorporated(l) || l.city ? displayCity(l) : null, areaLabel(l.county_slug || l.county)].filter((x) => x && x !== "—").join(" · ");
    return `<div class="prop-card-wrap"><a class="prop-card" href="chi-tiet.html?id=${encodeURIComponent(l.listing_id)}">
      <div class="prop-photo">${img}<span class="ph-chip">${escapeHtml(areaLabel(l.county_slug || l.county))}</span></div>
      <div class="prop-body">
        ${badgeRow(l)}
        <div class="prop-addr">${escapeHtml(displayAddress(l, { short: true }))}</div>
        ${landUseWarningTag(l)}
        <div class="prop-meta">${escapeHtml(loc)} · ${fmtDateTime(l.sale_date, l.sale_time, l.time_is_assumed)}</div>
        <div class="prop-meta">${T("Thửa (Parcel):", "Parcel:")} ${escapeHtml(l.parcel_id || "—")}</div>
        <div class="prop-bid">
          <div><div class="label">${l.winning_bid != null && l.status === "sold" ? T("Giá bán", "Sold price") : T("Giá mở (Opening bid)", "Opening bid")}</div>
          <div class="amt">${fmtMoney(l.status === "sold" && l.winning_bid != null ? l.winning_bid : l.opening_bid)}</div></div>
        </div>
      </div>
    </a>${saveHeartHTML(l.listing_id)}</div>`;
  }

  function saveHeartHTML(id) {
    return `<button type="button" class="save-heart" data-save-id="${escapeHtml(id)}" aria-pressed="false" aria-label="${T("Lưu tài sản", "Save property")}" title="${T("Lưu tài sản", "Save property")}"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 20.6l-1.3-1.2C5.6 14.8 2.4 11.9 2.4 8.3 2.4 5.4 4.7 3.2 7.5 3.2c1.7 0 3.3.8 4.5 2 1.2-1.2 2.8-2 4.5-2 2.8 0 5.1 2.2 5.1 5.1 0 3.6-3.2 6.5-8.3 11.1L12 20.6z"/></svg></button>`;
  }


  /* ---------- Recently sold ---------- */
  // Auction Equity = county just (market) value estimate - sold price. Only when both numbers exist.
  function isSoldListing(l) { return l.status === "sold"; }
  function soldPrice(l) {
    const v = l.winning_bid;
    return v != null && v !== "" && Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : null;
  }
  function justValue(l) {
    const v = l.just_value;
    return v != null && v !== "" && Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : null;
  }
  function auctionEquity(l) {
    const p = soldPrice(l), v = justValue(l);
    return p != null && v != null ? v - p : null;
  }
  function fmtUSD0(n) { return "$" + Math.round(Math.abs(Number(n))).toLocaleString("en-US"); }
  function fmtShortDate(iso) {
    const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return "";
    return EN ? `${m[2]}/${m[3]}/${m[1]}` : `${m[3]}/${m[2]}/${m[1]}`;
  }
  function soldFacts(l) {
    const parts = [];
    if (l.beds != null && Number.isFinite(Number(l.beds))) parts.push(`${Number(l.beds)} ${T("PN", "Beds")}`);
    if (l.baths != null && Number.isFinite(Number(l.baths))) parts.push(`${Number(l.baths)} ${T("WC", "Baths")}`);
    if (l.sqft != null && Number(l.sqft) > 0) parts.push(`${Number(l.sqft).toLocaleString("en-US")} sqft`);
    if (parts.length) return parts.join(" · ");
    const alt = [];
    if (PROP_TYPE_LABEL[l.property_type]) alt.push(PROP_TYPE_LABEL[l.property_type].replace(/\s*\(.*\)$/, ""));
    if (l.acres != null && Number(l.acres) > 0) alt.push(`${Number(l.acres).toLocaleString("en-US", { maximumFractionDigits: 2 })} ${T("mẫu Anh", "acres")}`);
    return alt.join(" · ");
  }
  function soldTitle(l) {
    const a = displayAddress(l, { short: true });
    const noAddr = isMissing(l.address) || /^(unknown|confidential|not found)$/i.test(String(l.address).trim()) || /^No site address/i.test(String(l.address).trim());
    if (!noAddr || isMissing(l.parcel_id)) return a;
    const kind = (PROP_TYPE_LABEL[l.property_type] || T("Tài sản", "Property")).replace(/\s*\(.*\)$/, "");
    const place = (!isUnincorporated(l) && l.city) ? prettyCity(l.city) : (l.county ? l.county + " County" : "");
    return `${kind} ${l.parcel_id}${place ? ", " + place : ""}, FL${l.zip ? " " + l.zip : ""}`;
  }
  function soldCardHTML(l) {
    const href = `chi-tiet.html?id=${encodeURIComponent(l.listing_id)}`;
    const price = soldPrice(l);
    const eq = auctionEquity(l);
    const kind = l.auction_type === "foreclosure" ? T("Đấu giá phát mãi", "Foreclosure Auction") : T("Đấu giá chứng thư thuế", "Tax Deed Auction");
    const loc = [isUnincorporated(l) || l.city ? displayCity(l) : null, areaLabel(l.county_slug || l.county)].filter((x) => x && x !== "—").join(" · ");
    const facts = soldFacts(l);
    let bar = "";
    if (eq != null) {
      const pos = eq >= 0;
      bar = `<a class="sold-equity ${pos ? "pos" : "neg"}" href="${href}" tabindex="-1">
        <span class="se-icon" aria-hidden="true">$</span>
        <span class="se-text"><span class="se-label">${"Auction Equity"}</span>
        <span class="se-sub">${T("Giá trị thẩm định (just value) của quận ", "County just (market) value ")}${fmtUSD0(justValue(l))}${T(" − giá bán ", " − sold ")}${fmtUSD0(price)}</span></span>
        <span class="se-amt">${pos ? "+" : "−"} ${fmtUSD0(eq)}</span>
      </a>`;
    }
    return `<div class="sold-card">
      <a class="sold-photo prop-photo" href="${href}" aria-label="${escapeHtml(soldTitle(l))}">
        ${photoHTML(l, { overlay: true })}
        <span class="sold-badge">${price != null ? T("Đã bán ", "Sold for ") + fmtUSD0(price) : T("Đã bán", "Sold")}</span>
        <span class="sold-date">${kind} ${escapeHtml(fmtShortDate(l.sale_date))}</span>
      </a>
      <div class="sold-body">
        <a class="sold-main" href="${href}">
          <span class="sold-addr">${escapeHtml(soldTitle(l))}</span>
          <span class="sold-loc">${escapeHtml(loc)}</span>
          ${facts ? `<span class="sold-facts">${escapeHtml(facts)}</span>` : ""}
        </a>
        ${saveHeartHTML(l.listing_id)}
      </div>
      ${bar}
    </div>`;
  }

  function soldList() {
    return state.listings.filter(isSoldListing);
  }

  function initSold() {
    const root = $("#sold-root");
    if (!root) return;
    const all = soldList();
    const counties = areaOptions(all);
    root.innerHTML = `
      <form id="sold-filters" class="filters filters-simple sold-filters">
        <div><label for="s-county">${T("Khu vực", "Area")}</label><select id="s-county" name="county"></select></div>
        <div><label for="s-min">${T("Giá bán tối thiểu ($)", "Min sold price ($)")}</label><input id="s-min" name="min" type="number" min="0" step="100" inputmode="numeric"></div>
        <div><label for="s-max">${T("Giá bán tối đa ($)", "Max sold price ($)")}</label><input id="s-max" name="max" type="number" min="0" step="100" inputmode="numeric"></div>
        <div><label for="s-sort">${T("Sắp xếp", "Sort")}</label><select id="s-sort" name="sort">
          <option value="date">${T("Mới bán nhất", "Newest sale first")}</option>
          <option value="price-desc">${T("Giá bán cao nhất", "Highest sold price")}</option>
          <option value="equity-desc">${T("Chênh lệch giá cao nhất", "Highest equity")}</option>
        </select></div>
      </form>
      <div class="toolbar"><div><strong id="sold-count"></strong></div></div>
      <div id="sold-list"></div>
      <p class="muted sold-note">${T(
        "Chênh lệch giá (Auction Equity) = giá trị thẩm định (just value) của Property Appraiser quận trừ giá bán. Đây chỉ là ước tính của quận, không phải giá thị trường hay giá trị thực tế, và chỉ hiện khi có đủ cả hai con số. Ảnh chỉ để tham khảo. Luôn tự kiểm tra trước khi trả giá.",
        "Auction Equity = the county Property Appraiser's just (market) value estimate minus the sold price. It is the county's estimate only, not a market price or a guaranteed value, and it is shown only when both numbers are available. Photos are for reference only. Always verify before bidding.")}
        <a href="disclaimer.html">${T("Miễn trừ trách nhiệm", "Disclaimer")}</a></p>`;
    const form = $("#sold-filters", root);
    fillSelect(form.elements.county, counties, T("Tất cả khu vực", "All areas"));
    const params = new URLSearchParams(location.search);
    if (params.get("county")) form.elements.county.value = params.get("county");
    let page = 1;
    const render = () => {
      const c = form.elements.county.value;
      const min = form.elements.min.value === "" ? null : Number(form.elements.min.value);
      const max = form.elements.max.value === "" ? null : Number(form.elements.max.value);
      const sort = form.elements.sort.value;
      let list = all.filter((l) => {
        if (c && l.county_slug !== c && l.county !== c) return false;
        const p = soldPrice(l);
        if (min != null && (p == null || p < min)) return false;
        if (max != null && (p == null || p > max)) return false;
        return true;
      });
      const num = (v) => (v == null ? -Infinity : v);
      list.sort((a, b) => {
        if (sort === "price-desc") { const d = num(soldPrice(b)) - num(soldPrice(a)); if (d) return d; }
        else if (sort === "equity-desc") { const d = num(auctionEquity(b)) - num(auctionEquity(a)); if (d) return d; }
        const da = a.sale_date || "", db = b.sale_date || "";
        if (da !== db) return da < db ? 1 : -1;
        return (a.parcel_id || "").localeCompare(b.parcel_id || "");
      });
      const pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
      if (page > pages) page = pages;
      const slice = list.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
      const withEq = list.filter((l) => auctionEquity(l) != null).length;
      $("#sold-count").textContent = list.length
        ? T(`${list.length} tài sản đã bán · ${withEq} có chênh lệch giá`, `${list.length} sold ${list.length === 1 ? "property" : "properties"} · ${withEq} with equity figure`)
        : T("0 tài sản", "0 properties");
      const out = $("#sold-list");
      if (!list.length) { out.innerHTML = `<div class="empty">${T("Không có tài sản đã bán phù hợp bộ lọc.", "No sold properties match these filters.")}</div>`; return; }
      out.innerHTML = `<div class="sold-grid">${slice.map(soldCardHTML).join("")}</div>` + pagerHTML(page, pages, list.length);
      bindPager(out, (n) => { page = n; out.scrollIntoView({ block: "start" }); render(); });
    };
    form.addEventListener("input", () => { page = 1; render(); });
    form.addEventListener("change", () => { page = 1; render(); });
    form.addEventListener("submit", (e) => e.preventDefault());
    render();
  }

  function initHomeSold() {
    const box = $("#sold-teaser");
    if (!box) return;
    const list = soldList().sort((a, b) => (b.sale_date || "").localeCompare(a.sale_date || "") || (a.parcel_id || "").localeCompare(b.parcel_id || "")).slice(0, 3);
    if (!list.length) { const sec = box.closest("section"); sec && (sec.hidden = true); return; }
    box.innerHTML = `<div class="sold-grid">${list.map(soldCardHTML).join("")}</div>`;
  }


  /* ---------- Short sales (MLS listings, not auctions) ---------- */
  const SS_COUNTIES = [
    { value: "pinellas", label: "Pinellas" }, { value: "hillsborough", label: "Hillsborough" },
    { value: "pasco", label: "Pasco" }, { value: "manatee", label: "Manatee" }, { value: "sarasota", label: "Sarasota" },
  ];
  const ssNum = (v) => (v != null && v !== "" && Number.isFinite(Number(v)) ? Number(v) : null);
  // Positive number or null: 0 / blank / missing all count as "not available" (shown as n/a, never 0).
  const ssPos = (v) => { const n = ssNum(v); return n != null && n > 0 ? n : null; };
  const SS_NA = () => T("không có", "n/a");
  function ssUrl(u) { return typeof u === "string" && /^https:\/\//i.test(u.trim()) ? u.trim() : null; }
  function ssParcelImage(l) {
    if (typeof l.image !== "string") return null;
    const u = l.image.trim();
    if (/^images\/(short-sales|parcels)\/[A-Za-z0-9._-]+\.jpg$/i.test(u)) return u;
    // statewide counties: public Esri aerial, hotlinked (never an MLS photo)
    if (/^https:\/\/(server|services)\.arcgisonline\.com\//i.test(u)) return u;
    return null;
  }
  // Credit line for a county public-record image (never an MLS listing photo).
  const SS_CREDITS = {
    "Manatee County Property Appraiser": ["Ảnh: Sở Thẩm định Thuế quận Manatee", "Photo: Manatee County Property Appraiser"],
    "HCPA Aerials 2025": ["Ảnh vệ tinh: Sở Thẩm định Thuế quận Hillsborough", "Aerial: Hillsborough County Property Appraiser"],
    "Pinellas County Aerials 2026": ["Ảnh vệ tinh: GIS quận Pinellas", "Aerial: Pinellas County GIS"],
    "Pasco County Aerials 2026": ["Ảnh vệ tinh: GIS quận Pasco", "Aerial: Pasco County GIS"],
    "Sarasota County Aerials 2026": ["Ảnh vệ tinh: GIS quận Sarasota", "Aerial: Sarasota County GIS"],
    "Manatee County Aerials 2025": ["Ảnh vệ tinh: GIS quận Manatee", "Aerial: Manatee County GIS"],
    "Esri World Imagery": ["Ảnh vệ tinh: Esri", "Aerial: Esri"],
  };
  function ssCredit(l) {
    const c = SS_CREDITS[l.image_source];
    if (c) return T(c[0], c[1]);
    return l.image_type === "building_photo" ? T("Ảnh: Sở Thẩm định Thuế quận", "Photo: County Property Appraiser") : T("Ảnh vệ tinh: GIS quận", "Aerial: County GIS");
  }
  function ssDiscount(l) {
    const jv = ssPos(l.just_value), lp = ssPos(l.list_price);
    if (jv != null && lp != null) return { usd: jv - lp, pct: ((jv - lp) / jv) * 100, jv, lp };
    return null;
  }
  function ssStatus(l) {
    const s = String(l.status || "").toLowerCase();
    return s === "active" || s === "pending" ? s : "unverified";
  }
  const SS_STATUS_LABEL = {
    active: () => T("Đang bán", "Active"),
    pending: () => T("Đang chờ", "Pending"),
    unverified: () => T("Chưa xác minh", "Unverified"),
  };
  function ssTitle(l) {
    const parts = [];
    if (l.address) parts.push(l.address);
    if (l.city && !(l.address && l.address.toLowerCase().includes(String(l.city).toLowerCase()))) parts.push(l.city);
    let t = parts.join(", ");
    if (!l.address && l.parcel_id) {
      t = `${T("Bán ngắn", "Short sale")} ${l.parcel_id}` + (l.city ? `, ${l.city}` : (l.county ? `, ${l.county} County` : ""));
    }
    if (!t) t = l.parcel_id ? `${T("Thửa", "Parcel")} ${l.parcel_id}` : T("Địa chỉ chưa có", "Address not available");
    return /\bFL\b/i.test(t) ? t : t + ", FL" + (l.zip ? " " + l.zip : "");
  }
  function ssCardHTML(l) {
    const url = ssUrl(l.listing_url);
    const ext = url ? ` href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer nofollow"` : "";
    const tag = url ? "a" : "div";
    const extNote = url ? ` <span class="ss-ext" aria-hidden="true">↗</span>` : "";
    const img = ssParcelImage(l);
    const photo = img
      ? photoHTML(Object.assign({}, l, { image: img, image_type: null, image_source: null }), { overlay: true }) +
        (l.image_type === "aerial" ? `<span class="ss-pin" aria-hidden="true"></span>` : "") +
        `<span class="ss-credit">${escapeHtml(ssCredit(l))}</span>`
      : placeholderHTML(l, false);
    const price = ssNum(l.list_price);
    const facts = [];
    facts.push(ssPos(l.beds) != null ? `${ssPos(l.beds)} ${T("PN", "Beds")}` : `${T("PN", "Beds")} ${SS_NA()}`);
    facts.push(ssPos(l.baths) != null ? `${ssPos(l.baths)} ${T("WC", "Baths")}` : `${T("WC", "Baths")} ${SS_NA()}`);
    facts.push(ssPos(l.sqft) != null ? `${ssPos(l.sqft).toLocaleString("en-US")} sqft` : `sqft ${SS_NA()}`);
    const stats = [];
    if (ssNum(l.dom) != null) stats.push(`<span><strong>${ssNum(l.dom)}</strong> ${T("ngày trên thị trường", "days on market")}</span>`);
    if (ssNum(l.price_cuts) != null) stats.push(`<span><strong>${ssNum(l.price_cuts)}</strong> ${T("lần giảm giá", ssNum(l.price_cuts) === 1 ? "price cut" : "price cuts")}</span>`);
    const d = ssDiscount(l);
    let bar = "";
    if (!d && ssPos(l.list_price) != null) {
      // county just value missing: say so instead of hiding the comparison or showing $0
      bar = `<div class="sold-equity ss-equity-na">
        <span class="se-icon" aria-hidden="true">$</span>
        <span class="se-text"><span class="se-label">${T("Giá niêm yết so với giá trị quận", "List price vs. county just value")}</span>
        <span class="se-sub">${T("Giá trị thẩm định (just value) của quận: không có", "County just (market) value: n/a")}</span></span>
        <span class="se-amt se-pct-big"><span class="se-pct-num">${SS_NA()}</span></span>
      </div>`;
    }
    const paCheck = !!l.pa_check;
    if (d) {
      const pos = d.usd >= 0;
      const pct = `${Math.abs(d.pct).toFixed(1).replace(/\.0$/, "")}%`;
      bar = `<${tag} class="sold-equity ${paCheck ? "ss-equity-check" : (pos ? "pos" : "neg")}"${ext} tabindex="-1">
        <span class="se-icon" aria-hidden="true">$</span>
        <span class="se-text"><span class="se-label">${T("Giá niêm yết so với giá trị quận", "List price vs. county just value")}</span>
        <span class="se-sub">${T("Giá trị thẩm định (just value) của quận ", "County just (market) value ")}${fmtUSD0(d.jv)}${T(" − giá rao ", " − list price ")}${fmtUSD0(d.lp)}</span></span>
        <span class="se-amt se-pct-big"><span class="se-pct-num">${pct}</span><span class="se-pct-word">${pos ? T("thấp hơn giá trị quận", "below county value") : T("cao hơn giá trị quận", "above county value")}</span>${paCheck ? `<span class="ss-check-tag" title="${T("Giá trị quận có thể thuộc thửa đất khác; cần kiểm tra với Sở thẩm định.", "The county value may belong to a different parcel; check with the Property Appraiser.")}">⚠ ${T("cần kiểm tra", "needs check")}</span>` : ""}</span>
      </${tag}>`;
    }
    const attrib = (l.listing_agent || l.brokerage)
      ? `<div class="ss-attrib">${T("Tin đăng: ", "Listing: ")}${escapeHtml([l.listing_agent, l.brokerage].filter(Boolean).join(" · "))}</div>`
      : "";
    const loc = [l.county ? l.county : null].filter(Boolean).join("");
    return `<div class="sold-card ss-card">
      <${tag} class="sold-photo prop-photo"${ext} aria-label="${escapeHtml(ssTitle(l))}${url ? T(" (mở trang tin đăng ở tab mới)", " (opens the listing page in a new tab)") : ""}">
        ${photo}
        <span class="sold-badge">${ssPos(price) != null ? T("Giá rao ", "List ") + fmtUSD0(price) : T("Giá rao: không có", "List price n/a")}</span>
        <span class="ss-labels"><span class="sold-date ss-label">${T("Bán ngắn (Short Sale)", "Short Sale")}</span>${ssStatus(l) !== "active" ? `<span class="ss-status ss-status-${ssStatus(l)}">${SS_STATUS_LABEL[ssStatus(l)]()}</span>` : ""}</span>
      </${tag}>
      <div class="sold-body ss-body">
        <div class="sold-main">
          <${tag} class="sold-addr ss-addr-link"${ext}>${escapeHtml(ssTitle(l))}${extNote}</${tag}>
          ${loc ? `<span class="sold-loc">${escapeHtml(loc)}</span>` : ""}
          ${facts.length ? `<span class="sold-facts">${escapeHtml(facts.join(" · "))}</span>` : ""}
          ${stats.length ? `<span class="ss-stats">${stats.join(" · ")}</span>` : ""}
        </div>
      </div>
      ${attrib}
      ${bar}
    </div>`;
  }

  async function initShortSales() {
    const root = $("#short-root");
    if (!root) return;
    let doc = null;
    try { doc = await fetchJson("data/short_sales.json"); } catch (_) { doc = null; }
    const all = doc && Array.isArray(doc.listings) ? doc.listings : [];
    if (!all.length) {
      root.innerHTML = `<div class="empty ss-soon">
        <p class="ss-soon-title">${T("Đang cập nhật", "Coming soon")}</p>
        <p>${T("Danh sách bán ngắn tại Florida đang được chuẩn bị. Vui lòng quay lại sau.", "Florida short sale listings are being prepared. Please check back soon.")}</p>
        <p><a class="btn btn-outline" href="tai-san.html?status=upcoming">${T("Xem tài sản đấu giá đang mở", "Browse open auction properties")}</a></p>
      </div>`;
      return;
    }
    root.innerHTML = `
      <form id="ss-filters" class="filters filters-simple ss-filters">
        <div><label for="ss-county">${T("Khu vực", "Area")}</label><select id="ss-county" name="county"></select></div>
        <div><label for="ss-min">${T("Giá rao tối thiểu ($)", "Min list price ($)")}</label><input id="ss-min" name="min" type="number" min="0" step="1000" inputmode="numeric"></div>
        <div><label for="ss-max">${T("Giá rao tối đa ($)", "Max list price ($)")}</label><input id="ss-max" name="max" type="number" min="0" step="1000" inputmode="numeric"></div>
        <div><label for="ss-beds">${T("Phòng ngủ", "Beds")}</label><select id="ss-beds" name="beds">
          <option value="">${T("Bất kỳ", "Any")}</option><option value="1">1+</option><option value="2">2+</option><option value="3">3+</option><option value="4">4+</option><option value="5">5+</option>
        </select></div>
        <div><label for="ss-status">${T("Trạng thái", "Status")}</label><select id="ss-status" name="status"></select></div>
        <div><label for="ss-sort">${T("Sắp xếp", "Sort")}</label><select id="ss-sort" name="sort">
          <option value="new">${T("Mới nhất", "Newest")}</option>
          <option value="price">${T("Giá thấp nhất", "Lowest price")}</option>
          <option value="discount">${T("Rẻ nhất so với giá trị quận", "Lowest vs. county value")}</option>
        </select></div>
      </form>
      <div class="toolbar"><div><strong id="ss-count"></strong></div></div>
      <div id="ss-list"></div>
      <p class="muted ss-note">${T("Giá niêm yết so với giá trị quận không có nghĩa là một món hời được bảo đảm. Giá bán ngắn cần được ngân hàng (bên cho vay) chấp thuận. Tin đăng thay đổi nhanh; hãy kiểm tra trên trang tin đăng.", "List price vs. county just value is not a guaranteed deal. Short-sale prices need lender approval. Listings change fast; verify on the listing page.")}</p>`;
    const form = $("#ss-filters", root);
    // Fully data-driven: every county present in the data, A-Z, with counts.
    const cc = {};
    for (const l of all) {
      if (!l.county_slug) continue;
      const e = (cc[l.county_slug] ||= { value: l.county_slug, name: l.county || l.county_slug, n: 0 });
      e.n += 1;
    }
    // plus every other Florida county with 0, so choosing it shows "No short sales found right now"
    for (const c of state.counties || []) {
      if (c.slug && !cc[c.slug]) cc[c.slug] = { value: c.slug, name: countyDisplayName(c), n: 0 };
    }
    const opts = Object.values(cc).sort((a, b) => a.name.localeCompare(b.name))
      .map((e) => ({ value: e.value, label: `${e.name} (${e.n.toLocaleString(LOCALE)})` }));
    fillSelect(form.elements.county, opts, T(`Tất cả khu vực (${all.length.toLocaleString(LOCALE)})`, `All areas (${all.length.toLocaleString(LOCALE)})`));
    const params = new URLSearchParams(location.search);
    if (params.get("county") && form.elements.county) {
      const want = params.get("county").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-");
      if (![...form.elements.county.options].some((o) => o.value === want)) {
        form.elements.county.add(new Option(`${params.get("county")} (0)`, want));
      }
      form.elements.county.value = want;
    }
    const statusSel = form.elements.status;
    const fillStatus = () => {
      const c = form.elements.county.value;
      const pool = all.filter((l) => !c || l.county_slug === c);
      const n = (st) => pool.filter((l) => ssStatus(l) === st).length;
      const cur = statusSel.value || params.get("status") || "default";
      statusSel.innerHTML = [
        ["default", T(`Đang bán + Đang chờ (${n("active") + n("pending")})`, `Active + Pending (${n("active") + n("pending")})`)],
        ["all", T(`Tất cả (${pool.length})`, `All (${pool.length})`)],
        ["active", T(`Đang bán (${n("active")})`, `Active (${n("active")})`)],
        ["pending", T(`Đang chờ (${n("pending")})`, `Pending (${n("pending")})`)],
        ["unverified", T(`Chưa xác minh (${n("unverified")})`, `Unverified (${n("unverified")})`)],
      ].map(([v, t]) => `<option value="${v}">${escapeHtml(t)}</option>`).join("");
      statusSel.value = [...statusSel.options].some((o) => o.value === cur) ? cur : "default";
    };
    fillStatus();
    let page = 1;
    const SS_PAGE = 24;
    const render = () => {
      const c = form.elements.county.value;
      const min = form.elements.min.value === "" ? null : Number(form.elements.min.value);
      const max = form.elements.max.value === "" ? null : Number(form.elements.max.value);
      const beds = form.elements.beds.value === "" ? null : Number(form.elements.beds.value);
      const sort = form.elements.sort.value;
      const statusF = statusSel.value || "default";
      const list = all.filter((l) => {
        if (c && l.county_slug !== c) return false;
        const p = ssNum(l.list_price);
        if (min != null && (p == null || p < min)) return false;
        if (max != null && (p == null || p > max)) return false;
        if (beds != null && (ssNum(l.beds) == null || ssNum(l.beds) < beds)) return false;
        const st = ssStatus(l);
        if (statusF === "default" && st === "unverified") return false;
        if ((statusF === "active" || statusF === "pending" || statusF === "unverified") && st !== statusF) return false;
        return true;
      });
      const big = Infinity;
      list.sort((a, b) => {
        if (sort === "price") {
          const d = (ssNum(a.list_price) ?? big) - (ssNum(b.list_price) ?? big); if (d) return d;
        } else if (sort === "discount") {
          // lowest list price relative to county just value first (below value before above value);
          // listings without a county value go last
          const da = ssDiscount(a), db = ssDiscount(b);
          // confident comparisons first (largest discount first); "Check PA match" listings after them; no county value last
          const ga = da ? (a.pa_check ? 1 : 0) : 2, gb = db ? (b.pa_check ? 1 : 0) : 2;
          if (ga !== gb) return ga - gb;
          const d = (db ? db.pct : -big) - (da ? da.pct : -big); if (d) return d;
        } else {
          // newest: fewer days on market first; if DOM unknown, later date_checked first
          const d = (ssNum(a.dom) ?? big) - (ssNum(b.dom) ?? big); if (d) return d;
          const ca = a.date_checked || "", cb = b.date_checked || "";
          if (ca !== cb) return ca < cb ? 1 : -1;
        }
        return String(a.id || "").localeCompare(String(b.id || ""));
      });
      const pages = Math.max(1, Math.ceil(list.length / SS_PAGE));
      if (page > pages) page = pages;
      const slice = list.slice((page - 1) * SS_PAGE, page * SS_PAGE);
      const pairs = list.map((l) => [l, ssDiscount(l)]).filter((x) => x[1]);
      const ds = pairs.map((x) => x[1]);
      const below = pairs.filter(([l, d]) => d.usd > 0 && !l.pa_check).length;
      const unsure = pairs.filter(([l]) => l.pa_check).length;
      const cnt = (st) => list.filter((l) => ssStatus(l) === st).length;
      $("#ss-count").innerHTML = list.length
        ? `${escapeHtml(T(`${list.length} tin bán ngắn`, `${list.length} short sale ${list.length === 1 ? "listing" : "listings"}`))}` +
          `<span class="ss-count-sub">${escapeHtml(T(`Đang bán ${cnt("active")} · Đang chờ ${cnt("pending")} · Chưa xác minh ${cnt("unverified")}`, `Active ${cnt("active")} · Pending ${cnt("pending")} · Unverified ${cnt("unverified")}`))}</span>` +
          `<span class="ss-count-sub">${escapeHtml(T(`${ds.length} có so sánh với giá trị quận · ${below} thấp hơn giá trị quận`, `${ds.length} compared with county value · ${below} below county value`))}${unsure ? escapeHtml(T(` · ${unsure} cần kiểm tra (không tính vào số thấp hơn)`, ` · ${unsure} need${unsure === 1 ? "s" : ""} check (not counted as below)`)) : ""}</span>`
        : "";  // no results: the message below says so (hide the "0 tin" line)
      const out = $("#ss-list");
      if (!list.length) {
        const countyEmpty = c && !all.some((l) => l.county_slug === c);
        out.innerHTML = countyEmpty
          ? `<div class="empty ss-none">${T("Hiện chưa có bán ngắn", "No short sales found right now")}${(() => { const o = [...form.elements.county.options].find((x) => x.value === c); return o ? ` — ${escapeHtml(o.textContent.replace(/ \(\d[\d.,]*\)$/, ""))}` : ""; })()}.</div>`
          : `<div class="empty">${T("Không có tin bán ngắn phù hợp bộ lọc.", "No short sale listings match these filters.")}</div>`;
        return;
      }
      out.innerHTML = `<div class="sold-grid">${slice.map(ssCardHTML).join("")}</div>` + pagerHTML(page, pages, list.length);
      bindPager(out, (n) => { page = n; out.scrollIntoView({ block: "start" }); render(); });
    };
    form.addEventListener("input", () => { page = 1; render(); });
    form.addEventListener("change", (e) => { page = 1; if (e.target === form.elements.county) fillStatus(); render(); });
    form.addEventListener("submit", (e) => e.preventDefault());
    render();
  }

  function escapeHtml(s) {
    return String(s == null ? "" : s)
      .replace(/not found/ig, T("chưa có", "n/a"))
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function watchList() {
    try { return JSON.parse(localStorage.getItem(STORAGE_WATCH) || "[]"); }
    catch { return []; }
  }
  function toggleWatch(id) {
    const cur = watchList();
    const i = cur.indexOf(id);
    if (i >= 0) cur.splice(i, 1); else cur.push(id);
    localStorage.setItem(STORAGE_WATCH, JSON.stringify(cur));
    return cur.includes(id);
  }

  function applyFilters(list, f) {
    return list.filter((l) => {
      if (f.q) {
        const blob = [l.address, l.city, l.parcel_id, l.county, l.case_no, l.certificate_no, l.case_or_certificate_no].join(" ").toLowerCase();
        if (!blob.includes(f.q.toLowerCase())) return false;
      }
      if (f.county && l.county_slug !== f.county && l.county !== f.county) return false;
      if (f.city && prettyCity(l.city || "") !== prettyCity(f.city) && (l.city || "") !== f.city) return false;
      if (f.auction_type && l.auction_type !== f.auction_type) return false;
      if (f.property_type && l.property_type !== f.property_type) return false;
      if (f.status) {
        if (f.status === "upcoming" || f.status === "active") {
          if (l.status !== "upcoming" && l.status !== "active") return false;
        } else if (l.status !== f.status) return false;
      }
      if (f.date_from && (!l.sale_date || l.sale_date < f.date_from)) return false;
      if (f.date_to && (!l.sale_date || l.sale_date > f.date_to)) return false;
      const bid = l.opening_bid;
      if (f.bid_min != null && f.bid_min !== "" && (bid == null || bid < Number(f.bid_min))) return false;
      if (f.bid_max != null && f.bid_max !== "" && (bid == null || bid > Number(f.bid_max))) return false;
      return true;
    });
  }

  function sortListings(list, sort) {
    const arr = list.slice();
    const [key, dir] = (sort || "date-asc").split("-");
    const mul = dir === "desc" ? -1 : 1;
    arr.sort((a, b) => {
      let av, bv;
      if (key === "bid") { av = a.opening_bid; bv = b.opening_bid; }
      else if (key === "value") { av = a.assessed_value; bv = b.assessed_value; }
      else if (key === "county") { av = a.county; bv = b.county; }
      else { av = a.sale_date || "9999"; bv = b.sale_date || "9999"; }
      if (av == null) return 1;
      if (bv == null) return -1;
      if (av < bv) return -1 * mul;
      if (av > bv) return 1 * mul;
      return (a.parcel_id || "").localeCompare(b.parcel_id || "");
    });
    return arr;
  }

  function fillSelect(sel, values, placeholder) {
    if (!sel) return;
    const current = sel.value;
    sel.innerHTML = `<option value="">${placeholder}</option>` +
      values.map((v) => {
        const val = v.value != null ? v.value : v;
        const label = v.label != null ? v.label : v;
        return `<option value="${escapeHtml(val)}">${escapeHtml(label)}</option>`;
      }).join("");
    if (current) sel.value = current;
  }


  function areaLabel(slugOrCounty) {
    const key = String(slugOrCounty || "").trim().toLowerCase();
    if (AREA_BY_SLUG[key]) return AREA_BY_SLUG[key].label;
    const byName = LOCAL_AREAS.find((a) => a.label.toLowerCase() === key || a.slug === key);
    if (byName) return byName.label;
    const c = (state.counties || []).find((x) => x.slug === key || (x.name || "").toLowerCase() === key);
    return c ? (AREA_BY_SLUG[c.slug] ? AREA_BY_SLUG[c.slug].label : c.name) : (slugOrCounty || "");
  }
  // County filter options: every county that has rows in `rows` (default: all listings), A–Z, with counts.
  function areaOptions(rows) {
    const counts = {};
    for (const l of rows || state.listings) if (l.county_slug) counts[l.county_slug] = (counts[l.county_slug] || 0) + 1;
    return Object.keys(counts)
      .map((slug) => ({ value: slug, name: areaLabel(slug), n: counts[slug] }))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((o) => ({ value: o.value, label: `${o.name} (${o.n.toLocaleString(LOCALE)})` }));
  }
  function countyDisplayName(c) {
    return AREA_BY_SLUG[c.slug] ? AREA_BY_SLUG[c.slug].label : c.name;
  }
  function prettyCity(s) {
    if (isMissing(s)) return s;
    return String(s).toLowerCase().replace(/\b([a-z])/g, (m, ch) => ch.toUpperCase());
  }
  function countiesWithData() {
    return unique(state.listings.map((l) => l.county_slug))
      .map((slug) => state.counties.find((c) => c.slug === slug) || { slug, name: slug })
      .sort((a, b) => a.name.localeCompare(b.name));
  }
  function citiesFor(countySlug) {
    const cities = unique(
      state.listings
        .filter((l) => !countySlug || l.county_slug === countySlug)
        .map((l) => l.city)
        .filter((c) => !isMissing(c))
    ).sort((a, b) => prettyCity(a).localeCompare(prettyCity(b), EN ? "en" : "vi"));
    if (countySlug === "hernando") {
      const preferred = cities.filter((c) => prettyCity(c) === "Spring Hill");
      const rest = cities.filter((c) => prettyCity(c) !== "Spring Hill");
      return preferred.concat(rest);
    }
    return cities;
  }


  function pagerHTML(page, pages, total) {
    if (pages <= 1) return "";
    const btn = (p, label, disabled) =>
      `<button type="button" class="pager-btn" data-page="${p}" ${disabled ? "disabled" : ""}>${label}</button>`;
    let nums = [];
    const window = 2;
    const start = Math.max(1, page - window);
    const end = Math.min(pages, page + window);
    if (start > 1) nums.push(1);
    if (start > 2) nums.push("…");
    for (let i = start; i <= end; i++) nums.push(i);
    if (end < pages - 1) nums.push("…");
    if (end < pages) nums.push(pages);
    const mid = nums.map((n) => n === "…"
      ? `<span class="pager-ellipsis">…</span>`
      : `<button type="button" class="pager-btn${n === page ? " is-current" : ""}" data-page="${n}" ${n === page ? "aria-current='page'" : ""}>${n}</button>`
    ).join("");
    return `<nav class="pager" aria-label="${T("Phân trang", "Pagination")}">${btn(page - 1, T("Trước", "Previous"), page <= 1)}<span class="pager-pages">${mid}</span>${btn(page + 1, T("Sau", "Next"), page >= pages)}</nav>`;
  }
  function bindPager(root, onPage) {
    $$(".pager [data-page]", root).forEach((b) => {
      if (b.disabled) return;
      b.addEventListener("click", () => onPage(Number(b.dataset.page)));
    });
  }

  /* ---------- pages ---------- */
  function areaNextSale(slug) {
    const c = state.counties.find((x) => x.slug === slug);
    const upcoming = sortListings(
      state.listings.filter((l) => l.county_slug === slug && isUpcoming(l) && l.sale_date && l.sale_date >= todayISO()),
      "date-asc"
    );
    const ev = (c && c.upcoming_sales_90d || []).find((e) => e.date && e.date >= todayISO());
    const date = (c && c.next_sale_date && c.next_sale_date >= todayISO() && c.next_sale_date) || (ev && ev.date) || (upcoming[0] && upcoming[0].sale_date) || null;
    const time = (ev && ev.time) || (c && c.next_sale_time) || (upcoming[0] && upcoming[0].sale_time) || null;
    const assumed = (ev && ev.time_is_assumed) || (upcoming[0] && upcoming[0].time_is_assumed);
    return { date, time, assumed, upcoming, total: state.listings.filter((l) => l.county_slug === slug).length };
  }

  function initHome() {
    const grid = $("#area-grid");
    if (grid) {
      grid.innerHTML = LOCAL_AREAS.map((area) => {
        const s = areaNextSale(area.slug);
        const href = s.upcoming.length
          ? ("tai-san.html?county=" + encodeURIComponent(area.slug) + "&status=upcoming")
          : ("ket-qua.html?county=" + encodeURIComponent(area.slug));
        const count = s.upcoming.length
          ? (s.upcoming.length.toLocaleString(LOCALE) + T(" tài sản đang mở", " open properties"))
          : T("Chưa có phiên sắp tới", "No upcoming sales");
        const next = s.date ? (T("Phiên tới: ", "Next sale: ") + fmtDateTime(s.date, s.time, s.assumed)) : T("Chỉ có kết quả đã qua", "Past results only");
        const hint = area.slug === "hernando"
          ? `<p class="area-hint">${T("Hiện toàn bộ danh sách quận Hernando. Có thể lọc thành phố Spring Hill.", "Shows all of Hernando County. You can filter to the city of Spring Hill.")}</p>`
          : "";
        return `<a class="area-card" href="${href}">
          <h2>${escapeHtml(area.label)}</h2>
          <p class="area-count">${escapeHtml(count)}</p>
          <p class="area-next">${escapeHtml(next)}</p>
          ${hint}
        </a>`;
      }).join("") + (() => {
        const withData = new Set(state.listings.map((l) => l.county_slug)).size;
        const total = (state.counties || []).length || 67;
        return `<a class="area-card area-card-all" href="cac-quan.html">
          <h2>${T(`Tất cả ${total} quận Florida →`, `All ${total} Florida counties →`)}</h2>
          <p class="area-count">${T(`${withData} quận có danh sách tài sản`, `${withData} counties with property listings`)}</p>
          <p class="area-next">${T("Mỗi quận: nền tảng đấu giá, Clerk, Tax Collector, sở thẩm định", "Each county: auction platform, Clerk, Tax Collector, Property Appraiser")}</p>
        </a>`;
      })();
    }

    const upcoming = sortListings(
      state.listings.filter((l) => isUpcoming(l) && l.sale_date && l.sale_date >= todayISO()),
      "date-asc"
    );
    const listEl = $("#upcoming-list");
    if (listEl) {
      const show = upcoming.slice(0, 8);
      listEl.innerHTML = show.length ? show.map((l) => {
        return `<li>
          <a href="chi-tiet.html?id=${encodeURIComponent(l.listing_id)}">${escapeHtml(displayAddress(l, { short: true }))}</a>
          <span>${escapeHtml(areaLabel(l.county_slug))} · ${escapeHtml(fmtDateTime(l.sale_date, l.sale_time, l.time_is_assumed))} · ${fmtMoney(l.opening_bid)}</span>
        </li>`;
      }).join("") : `<li>${T("Hiện chưa có phiên đấu giá đang mở trong các khu vực này.", "There are no open auctions in these areas right now.")}</li>`;
    }
  }

  function readFilterForm(form) {
    const g = (name) => (form.elements[name] && form.elements[name].value) || "";
    return {
      q: g("q"),
      county: g("county"),
      city: g("city"),
      auction_type: g("auction_type"),
      property_type: g("property_type"),
      status: g("status"),
      date_from: g("date_from"),
      date_to: g("date_to"),
      bid_min: g("bid_min"),
      bid_max: g("bid_max"),
      sort: g("sort") || "date-asc",
    };
  }

  function initListingPage(opts) {
    opts = opts || {};
    const form = $("#filter-form");
    const resultEl = $("#listing-results");
    const countEl = $("#result-count");
    const params = new URLSearchParams(location.search);
    if (form) {
      for (const [k, v] of params.entries()) {
        if (form.elements[k]) form.elements[k].value = v;
      }
      if (opts.forceStatus && !params.get("status") && form.elements.status) {
        form.elements.status.value = opts.forceStatus;
      }
    }
    fillSelect(form && form.elements.county, areaOptions(opts.onlyResults ? state.listings.filter((l) => !isUpcoming(l)) : null), T("Tất cả khu vực", "All areas"));
    if (form && params.get("county") && form.elements.county) {
      const want = params.get("county");
      if (![...form.elements.county.options].some((o) => o.value === want) && state.counties.some((c) => c.slug === want)) {
        // county with no rows on this page: keep it selectable so the filter shows "no results" instead of silently resetting
        const c = state.counties.find((x) => x.slug === want);
        form.elements.county.add(new Option(`${countyDisplayName(c)} (0)`, want));
      }
      form.elements.county.value = want;
    }
    const refreshCities = () => {
      const slug = form && form.elements.county ? form.elements.county.value : "";
      fillSelect(form && form.elements.city, citiesFor(slug).map((c) => ({ value: c, label: prettyCity(c) })), T("Tất cả thành phố", "All cities"));
      if (params.get("city") && form.elements.city && !form.elements.city.value) form.elements.city.value = params.get("city");
    };
    refreshCities();

    let view = params.get("view") || "cards";
    let page = Math.max(1, parseInt(params.get("page") || "1", 10) || 1);
    const render = () => {
      const f = readFilterForm(form);
      let list = state.listings.slice();
      if (opts.onlyResults) list = list.filter(isPastResult);
      else if (opts.onlyUpcoming) list = list.filter((l) => isUpcoming(l) && l.sale_date && l.sale_date >= todayISO());
      list = sortListings(applyFilters(list, f), f.sort);
      const pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
      if (page > pages) page = pages;
      const start = (page - 1) * PAGE_SIZE;
      const slice = list.slice(start, start + PAGE_SIZE);
      if (countEl) {
        countEl.textContent = list.length
          ? T(`${list.length.toLocaleString(LOCALE)} tài sản · trang ${page}/${pages}`, `${list.length.toLocaleString(LOCALE)} ${list.length === 1 ? "property" : "properties"} · page ${page} of ${pages}`)
          : T("0 tài sản", "0 properties");
      }
      if (!resultEl) return;
      if (!list.length) {
        resultEl.innerHTML = `<div class="empty">${T("Không tìm thấy tài sản phù hợp bộ lọc. Thử xóa bớt điều kiện.", "No properties match these filters. Try removing some of them.")}</div>`;
        return;
      }
      let body;
      if (view === "table") {
        const H = {
          addr: T("Địa chỉ", "Address"), county: T("Quận", "County"), type: T("Loại", "Type"), date: T("Ngày", "Date"),
          bid: T("Giá mở", "Opening bid"), assessed: T("Giá thẩm định", "Assessed value"), status: T("Trạng thái", "Status"),
        };
        body = `<div class="table-wrap"><table class="data stack">
          <thead><tr>
            <th>${H.addr}</th><th>${H.county}</th><th>${H.type}</th><th>${H.date}</th>
            <th>${H.bid}</th><th>${H.assessed}</th><th>${H.status}</th>
          </tr></thead>
          <tbody>${slice.map((l) => `<tr>
            <td data-label="${H.addr}"><div class="addr-cell"><span class="thumb">${photoHTML(l, { small: true })}</span><div><a href="chi-tiet.html?id=${encodeURIComponent(l.listing_id)}">${escapeHtml(displayAddress(l, { short: true }))}</a><div class="muted">${escapeHtml(textOrDash(l.parcel_id) === "—" ? "" : l.parcel_id)}</div>${landUseWarningTag(l)}</div></div></td>
            <td data-label="${H.county}">${escapeHtml(textOrDash(l.county))}<div class="muted">${escapeHtml(displayCity(l))}</div></td>
            <td data-label="${H.type}">${escapeHtml(PROP_TYPE_LABEL[l.property_type] || (isMissing(l.property_type) ? "—" : l.property_type))}<div class="muted">${escapeHtml(TYPE_LABEL[l.auction_type] || "")}</div></td>
            <td data-label="${H.date}">${fmtDateTime(l.sale_date, l.sale_time, l.time_is_assumed)}</td>
            <td class="nowrap" data-label="${H.bid}">${fmtMoney(l.opening_bid)}</td>
            <td class="nowrap" data-label="${H.assessed}">${fmtMoney(l.assessed_value)}</td>
            <td data-label="${H.status}"><span class="badge ${statusClass(l.status)}">${escapeHtml(STATUS_LABEL[l.status] || textOrDash(l.status))}</span>
              ${l.status === "sold" && l.winning_bid != null ? "<div class='muted'>" + T("Bán: ", "Sold: ") + fmtMoney(l.winning_bid) + "</div>" : ""}</td>
          </tr>`).join("")}</tbody></table></div>`;
      } else {
        body = `<div class="card-grid">${slice.map(cardHTML).join("")}</div>`;
      }
      resultEl.innerHTML = body + pagerHTML(page, pages, list.length);
      bindPager(resultEl, (next) => { page = next; resultEl.scrollIntoView({ block: "start" }); render(); });
    };

    $$(".view-toggle button").forEach((b) => {
      b.setAttribute("aria-pressed", b.dataset.view === view ? "true" : "false");
      b.addEventListener("click", () => {
        view = b.dataset.view;
        $$(".view-toggle button").forEach((x) => x.setAttribute("aria-pressed", x === b ? "true" : "false"));
        render();
      });
    });
    form && form.addEventListener("input", () => {
      if (form.elements.county === document.activeElement) refreshCities();
    });
    form && form.addEventListener("change", () => { page = 1; render(); });
    form && form.addEventListener("submit", (e) => { e.preventDefault(); page = 1; render(); });
    $("#reset-filters") && $("#reset-filters").addEventListener("click", () => {
      form.reset();
      refreshCities();
      page = 1;
      render();
    });
    render();
  }

  function initCalendar() {
    const startParam = param("date");
    let year, month;
    if (startParam && /^\d{4}-\d{2}/.test(startParam)) {
      year = Number(startParam.slice(0, 4));
      month = Number(startParam.slice(5, 7)) - 1;
    } else {
      const t = todayISO().split("-");
      year = Number(t[0]); month = Number(t[1]) - 1;
    }
    let selected = startParam && /^\d{4}-\d{2}-\d{2}$/.test(startParam) ? startParam : null;

    const byDate = {};
    for (const l of state.listings) {
      if (!l.sale_date) continue;
      (byDate[l.sale_date] ||= []).push(l);
    }
    const eventsByDate = {};
    for (const c of state.counties) {
      for (const ev of c.upcoming_sales_90d || []) {
        if (!ev.date) continue;
        (eventsByDate[ev.date] ||= []).push(Object.assign({}, ev, { county: c.name, slug: c.slug }));
      }
    }
    const officialSummaryHTML = (iso) => {
      const evs = eventsByDate[iso] || [];
      if (!evs.length) return "";
      return `<div class="sale-day-events">
        <h3>${T("Lịch chính thức", "Official schedule")}</h3>
        <ul>${evs.map((ev) => {
          const time = formatSaleTime(ev.time, ev.time_is_assumed);
          const src = saleSourceLabel(ev.source);
          const counts = [
            ev.active_count != null && !Number.isNaN(ev.active_count) ? ev.active_count + T(" đang mở", " open") : null,
            ev.listed_count != null && !Number.isNaN(ev.listed_count) ? ev.listed_count + T(" mục đã liệt kê", " listed items") : null,
          ].filter(Boolean).join(" · ");
          return `<li>
            <a href="quan.html?slug=${encodeURIComponent(ev.slug)}"><strong>${escapeHtml(areaLabel(ev.slug || ev.county))}</strong></a>
            ${time ? " · " + escapeHtml(time) : ""}
            ${counts ? `<div>${escapeHtml(counts)}</div>` : ""}
            ${src ? `<div class="muted">${escapeHtml(src)}</div>` : ""}
          </li>`;
        }).join("")}</ul>
      </div>`;
    };

    const title = $("#cal-title");
    const grid = $("#calendar");
    const listEl = $("#cal-listings");

    const monthName = (y, m) => {
      if (EN) {
        const full = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
        return `${full[m]} ${y}`;
      }
      const names = ["Tháng 1", "Tháng 2", "Tháng 3", "Tháng 4", "Tháng 5", "Tháng 6",
        "Tháng 7", "Tháng 8", "Tháng 9", "Tháng 10", "Tháng 11", "Tháng 12"];
      return `${names[m]} ${y}`;
    };

    let dayPage = 1;
    const renderList = (iso) => {
      if (!listEl) return;
      if (!iso) {
        listEl.innerHTML = `<p class="muted">${T("Chọn một ngày trên lịch để xem tài sản.", "Pick a day on the calendar to see its properties.")}</p>`;
        return;
      }
      const rows = sortListings(byDate[iso] || [], "county-asc");
      const evs = eventsByDate[iso] || [];
      const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
      if (dayPage > pages) dayPage = pages;
      const slice = rows.slice((dayPage - 1) * PAGE_SIZE, dayPage * PAGE_SIZE);
      const titleBits = rows.length
        ? T(`${rows.length.toLocaleString(LOCALE)} tài sản trong dữ liệu`, `${rows.length.toLocaleString(LOCALE)} ${rows.length === 1 ? "property" : "properties"} in the data`)
        : (evs.length ? T("theo lịch quận", "per county schedule") : "");
      const head = `<h2>${fmtDate(iso)}${titleBits ? " · " + titleBits : ""}</h2>` + officialSummaryHTML(iso);
      if (!rows.length) {
        listEl.innerHTML = head + (evs.length
          ? `<div class="empty">${T("Chưa có chi tiết từng tài sản cho ngày này. Xem lịch chính thức ở trên hoặc trang quận.", "No property details for this day yet. See the official schedule above or the county page.")}</div>`
          : `<div class="empty">${T("Không có tài sản trong dữ liệu cho ngày này.", "No properties in the data for this day.")}</div>`);
        return;
      }
      listEl.innerHTML = head + `<div class="card-grid">${slice.map(cardHTML).join("")}</div>` + pagerHTML(dayPage, pages, rows.length);
      bindPager(listEl, (next) => { dayPage = next; renderList(iso); });
    };

    const render = () => {
      title && (title.textContent = monthName(year, month));
      const first = new Date(year, month, 1);
      const startDow = first.getDay(); // 0 Sun
      const days = new Date(year, month + 1, 0).getDate();
      const dow = EN ? ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] : ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
      let html = dow.map((d) => `<div class="cal-dow">${d}</div>`).join("");
      for (let i = 0; i < startDow; i++) html += `<div class="cal-day empty"></div>`;
      for (let d = 1; d <= days; d++) {
        const iso = `${year}-${String(month + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
        const n = (byDate[iso] || []).length;
        const activeN = (byDate[iso] || []).filter(isUpcoming).length;
        const evs = eventsByDate[iso] || [];
        const offActive = evs.reduce((s, ev) => s + (Number(ev.active_count) || 0), 0);
        const offListed = evs.reduce((s, ev) => s + (Number(ev.listed_count) || 0), 0);
        const today = iso === todayISO();
        const sel = iso === selected;
        let countLabel = "";
        let badgeN = 0;
        if (evs.length) {
          const q = evs.length > 1 ? evs.length + T(" quận · ", " counties · ") : "";
          const bits = [];
          if (offActive) bits.push(offActive + T(" đang mở", " open"));
          if (offListed) bits.push(offListed + T(" mục", " items"));
          countLabel = q + (bits.join(" · ") || (evs.length + T(" phiên", evs.length === 1 ? " sale" : " sales")));
          badgeN = offActive || offListed || n || evs.length;
        } else if (n) {
          countLabel = (activeN ? activeN + T(" đang mở · ", " open · ") : "") + n + T(" mục", " items");
          badgeN = n;
        }
        html += `<button type="button" aria-label="${escapeHtml(fmtDate(iso) + (countLabel ? " — " + countLabel : ""))}" class="cal-day${today ? " today" : ""}${sel ? " selected" : ""}${evs.length && !n ? " official-only" : ""}" data-date="${iso}">
          <span class="cal-num">${d}</span>
          ${countLabel ? `<span class="cal-count${iso < todayISO() ? " past" : ""}">${countLabel}</span><span class="cal-badge${iso < todayISO() ? " past" : ""}" aria-hidden="true">${badgeN}</span>` : ""}
        </button>`;
      }
      grid.innerHTML = html;
      $$(".cal-day[data-date]", grid).forEach((btn) => {
        btn.addEventListener("click", () => {
          selected = btn.dataset.date;
          dayPage = 1;
          render();
          renderList(selected);
          if (listEl && window.matchMedia("(max-width: 700px)").matches) {
            listEl.scrollIntoView({ behavior: "smooth", block: "start" });
          }
        });
      });
    };

    $("#cal-prev") && $("#cal-prev").addEventListener("click", () => {
      month -= 1; if (month < 0) { month = 11; year -= 1; } render();
    });
    $("#cal-next") && $("#cal-next").addEventListener("click", () => {
      month += 1; if (month > 11) { month = 0; year += 1; } render();
    });
    render();
    renderList(selected);
  }

  async function initDetail() {
    const id = param("id") || param("listing_id") || param("parcel");
    let l = state.listings.find((x) => x.listing_id === id)
      || state.listings.find((x) => x.parcel_id === id);
    const root = $("#detail-root");
    if (!root) return;
    if (!l) {
      root.innerHTML = `<div class="empty">${T("Không tìm thấy tài sản.", "Property not found.")} <a href="tai-san.html">${T("Quay lại danh sách", "Back to the list")}</a>.</div>`;
      return;
    }
    l = await loadFullListing(l);
    document.title = `${displayAddress(l)} — ${SITE_NAME}`;
    const county = state.counties.find((x) => x.slug === l.county_slug || x.name === l.county) || null;
    root.innerHTML = `
      <div class="page-head">
        ${badgeRow(l)}
        <h1>${escapeHtml(displayAddress(l))}</h1>
        <p>${escapeHtml(displayCity(l) === "—" ? areaLabel(l.county_slug || l.county) : displayCity(l) + " · " + areaLabel(l.county_slug || l.county))} · ${T("Thửa", "Parcel")} ${escapeHtml(textOrDash(l.parcel_id))}</p>
      </div>
      <div class="detail-hero">${photoHTML(l, { wide: true, eager: true })}</div>
      <div class="detail-grid">
        <div>
          <h2>${T("Thông tin tài sản", "Property details")}</h2>${landUseWarningHTML(l)}
          <table class="kv">
            <tr><th>${T("Mã thửa (Parcel ID)", "Parcel ID")}</th><td>${escapeHtml(l.parcel_id || "—")}</td></tr>
            <tr><th>${T("Địa chỉ", "Address")}</th><td>${escapeHtml(displayAddress(l))}</td></tr>
            <tr><th>${T("Thành phố", "City")}</th><td>${escapeHtml(displayCity(l))}${l.zip ? " · " + escapeHtml(l.zip) : ""}</td></tr>
            <tr><th>${T("Quận (County)", "County")}</th><td><a href="quan.html?slug=${encodeURIComponent(l.county_slug)}">${escapeHtml(l.county || "")}</a></td></tr>
            <tr><th>${T("Loại đấu giá", "Auction type")}</th><td>${escapeHtml(TYPE_LABEL[l.auction_type] || l.auction_type)}</td></tr>
            <tr><th>${T("Loại tài sản", "Property type")}</th><td>${escapeHtml(PROP_TYPE_LABEL[l.property_type] || textOrDash(l.property_type))}</td></tr>
            <tr><th>${T("Mục đích sử dụng (Land use)", "Land use")}</th><td>${escapeHtml(textOrDash(l.land_use))}${l.dor_code ? " · DOR " + escapeHtml(l.dor_code) : ""}</td></tr>
            <tr><th>${T("Diện tích (Acres)", "Acres")}</th><td>${l.acres != null ? escapeHtml(String(l.acres)) : "—"}</td></tr>
            <tr><th>${T("Phòng ngủ / phòng tắm", "Beds / baths")}</th><td>${l.beds != null || l.baths != null ? `${escapeHtml(l.beds ?? "—")} / ${escapeHtml(l.baths ?? "—")}` : "—"}</td></tr>
            <tr><th>${T("Diện tích sàn (Sq ft)", "Square feet")}</th><td>${l.sqft != null ? Number(l.sqft).toLocaleString("en-US") : "—"}</td></tr>
            <tr><th>${T("Miễn thuế nhà ở (Homestead)", "Homestead")}</th><td>${escapeHtml(textOrDash(l.homestead))}</td></tr>
            <tr><th>${T("Số hồ sơ (Case)", "Case number")}</th><td>${escapeHtml(textOrDash(l.case_no))}</td></tr>
            <tr><th>${T("Số chứng nhận thuế (Certificate)", "Tax certificate number")}</th><td>${escapeHtml(textOrDash(l.certificate_no))}</td></tr>
            ${l.lat != null && l.lon != null ? `<tr><th>${T("Tọa độ", "Coordinates")}</th><td>${escapeHtml(l.lat)}, ${escapeHtml(l.lon)}</td></tr>` : ""}
            ${l.buyer_type ? `<tr><th>${T("Người mua", "Buyer")}</th><td>${escapeHtml(l.buyer_type)}</td></tr>` : ""}

          </table>
          ${coverageHTML(l.coverage_codes || l.coverage_note_code, { title: T("Ghi chú dữ liệu", "Data notes") })}
          <p class="disclaimer">${T("Số liệu được tổng hợp từ nền tảng đấu giá và văn phòng thẩm định. Luôn đối chiếu lại trên trang chính thức trước khi hành động. Đây không phải lời khuyên pháp lý.", "Figures are compiled from the auction platform and the property appraiser. Always verify them on the official site before acting. This is not legal advice.")}</p>
        </div>
        <aside class="side-card">
          <h3>${l.status === "sold" && l.winning_bid != null ? T("Giá bán", "Sold price") : T("Giá mở (Opening bid)", "Opening bid")}</h3>
          <p class="big-bid">${fmtMoney(l.status === "sold" && l.winning_bid != null ? l.winning_bid : l.opening_bid)}</p>
          ${l.status === "sold" && l.winning_bid != null ? `<p class="muted">${T("Giá mở:", "Opening bid:")} ${fmtMoney(l.opening_bid)}</p>` : ""}
          <table class="kv">
            <tr><th>${T("Giá thẩm định (Assessed)", "Assessed value")}</th><td>${fmtMoney(l.assessed_value)}</td></tr>
            <tr><th>${T("Giá thị trường ước tính (Just value)", "Just (market) value")}</th><td>${fmtMoney(l.just_value)}</td></tr>
            <tr><th>${T("Ngày đấu giá", "Auction date")}</th><td>${fmtDateTime(l.sale_date, l.sale_time, l.time_is_assumed)}</td></tr>
            <tr><th>${T("Trạng thái", "Status")}</th><td><span class="badge ${statusClass(l.status)}">${escapeHtml(STATUS_LABEL[l.status] || l.status || "")}</span></td></tr>
            <tr><th>${T("Nền tảng", "Platform")}</th><td>${escapeHtml(l.auction_platform || "—")}</td></tr>
            <tr><th>${T("Kiểm tra lần cuối", "Last checked")}</th><td>${escapeHtml(fmtChecked(l.last_checked))}</td></tr>
          </table>
          <p class="verify-note"><a href="disclaimer.html">${T("Hãy xác minh với quận trước khi trả giá", "Verify with the county before bidding")}</a></p>
          <div class="actions">
            ${l.auction_link ? `<a class="btn btn-gold" href="${escapeHtml(l.auction_link)}" rel="noopener" target="_blank">${T("Trang đấu giá của quận", "County auction page")}</a>` : ""}
            ${l.appraiser_url ? `<a class="btn btn-outline" href="${escapeHtml(l.appraiser_url)}" rel="noopener" target="_blank">Property Appraiser</a>` : ""}
            ${safeMapUrl(l.google_maps_url) ? `<a class="btn btn-outline" href="${escapeHtml(safeMapUrl(l.google_maps_url))}" rel="noopener" target="_blank">${T("Xem bản đồ", "View on map")}</a>` : ""}
            <button type="button" class="btn btn-navy save-btn" data-save-id="${escapeHtml(l.listing_id)}" aria-pressed="false"><span class="save-btn-icon" aria-hidden="true">♡</span> <span class="save-btn-label">${T("Lưu tài sản này", "Save this property")}</span></button>
            <a class="btn btn-outline" href="thong-bao.html?county=${encodeURIComponent(l.county_slug)}">${T("Nhận thông báo quận này", "Get alerts for this county")}</a>
          </div>
          <p class="muted" style="margin-top:10px">${T("Đăng nhập để lưu tài sản vào tài khoản và xem lại trên mọi thiết bị.", "Sign in to save properties to your account and see them on any device.")}</p>
        </aside>
      </div>
      <div class="section rules-block">
        <div class="section-head"><h2>${T("Quy định đặt cọc &amp; thanh toán", "Deposit &amp; payment rules")} — ${escapeHtml(areaLabel(l.county_slug || l.county))}</h2></div>
        ${rulesHTML(county)}
        <p class="muted">${T("Luôn đối chiếu với trang đấu giá chính thức của quận trước khi đặt cọc hoặc thanh toán. Đây không phải lời khuyên pháp lý.", "Always check the county's official auction site before placing a deposit or paying. This is not legal advice.")}</p>
      </div>`;
  }

  function initCountiesIndex() {
    const grid = $("#county-grid");
    if (!grid) return;
    const q = $("#county-search");
    const counties = (state.counties || []).slice().sort((a, b) => countyDisplayName(a).localeCompare(countyDisplayName(b)));
    const total = state.listings.reduce((m, l) => { m[l.county_slug] = (m[l.county_slug] || 0) + 1; return m; }, {});
    const withData = counties.filter((c) => total[c.slug]).length;
    const summary = $("#county-summary");
    if (summary) summary.textContent = T(`${counties.length} quận · ${withData} quận có danh sách tài sản · ${counties.length - withData} quận chỉ có thông tin và liên kết chính thức.`, `${counties.length} counties · ${withData} with property listings · ${counties.length - withData} with info and official links only.`);
    const cards = counties.map((c) => {
      const s = areaNextSale(c.slug);
      const n = total[c.slug] || 0;
      const line = s.upcoming.length
        ? (s.upcoming.length.toLocaleString(LOCALE) + T(" đang mở · Phiên tới: ", " open · Next sale: ") + fmtDate(s.date))
        : (n ? T(`${n.toLocaleString(LOCALE)} tài sản (đã qua) · chưa có phiên sắp tới`, `${n.toLocaleString(LOCALE)} past properties · no upcoming sale`)
          : (c.next_sale_date && c.next_sale_date >= todayISO() ? T("Phiên tới: ", "Next sale: ") + fmtDate(c.next_sale_date) + T(" · chưa có danh sách", " · no list yet") : T("Chưa có danh sách · xem liên kết chính thức", "No list yet · see official links")));
      const name = countyDisplayName(c);
      return `<a class="area-card${n ? "" : " area-card-info"}" href="quan.html?slug=${encodeURIComponent(c.slug)}" data-name="${escapeHtml((name + " " + c.slug).toLowerCase())}">
        <h2>${escapeHtml(name)}</h2>
        <p class="area-count">${escapeHtml(line)}</p>
        ${c.auction_platform ? `<p class="area-next">${escapeHtml(c.auction_platform)}</p>` : ""}
      </a>`;
    });
    grid.innerHTML = cards.join("");
    if (q) {
      const wrap = q.closest("p"); if (wrap) wrap.style.display = "";
      q.addEventListener("input", () => {
        const v = q.value.trim().toLowerCase();
        $$(".area-card", grid).forEach((a) => { a.hidden = !!v && !a.dataset.name.includes(v); });
      });
    }
  }

  // County page: short sales in this county (link to ban-ngan filtered), or the "none right now" message.
  async function countyShortSalesHTML(slug, name) {
    let doc = null;
    try { doc = await fetchJson("data/short_sales.json"); } catch (_) { doc = null; }
    const rows = doc && Array.isArray(doc.listings) ? doc.listings.filter((l) => l.county_slug === slug) : null;
    const head = `<div class="section" id="county-short-sales"><div class="section-head"><h2>${T("Bán ngắn (Short sales)", "Short sales")} — ${escapeHtml(name)}</h2></div>`;
    if (!rows) return "";
    if (!rows.length) return `${head}<div class="empty ss-none">${T("Hiện chưa có bán ngắn", "No short sales found right now")}.</div></div>`;
    const n = (st) => rows.filter((l) => ssStatus(l) === st).length;
    return `${head}<p>${escapeHtml(T(`${rows.length} tin bán ngắn · Đang bán ${n("active")} · Đang chờ ${n("pending")} · Chưa xác minh ${n("unverified")}`, `${rows.length} short sale ${rows.length === 1 ? "listing" : "listings"} · Active ${n("active")} · Pending ${n("pending")} · Unverified ${n("unverified")}`))}</p>
      <p><a class="btn btn-outline" href="ban-ngan.html?county=${encodeURIComponent(slug)}">${T("Xem tin bán ngắn của quận này →", "See this county's short sales →")}</a></p></div>`;
  }

  async function initCountyPage() {
    const slug = param("slug") || param("county");
    const c = state.counties.find((x) => x.slug === slug || x.name.toLowerCase() === String(slug || "").toLowerCase());
    const root = $("#county-root");
    if (!root) return;
    if (!c) {
      root.innerHTML = `<div class="empty">${T("Không tìm thấy khu vực.", "Area not found.")} <a href="index.html">${T("Về trang chủ", "Back to home")}</a>.</div>`;
      return;
    }
    document.title = `${areaLabel(c.slug || c.name)} — ${SITE_NAME}`;
    const list = sortListings(state.listings.filter((l) => l.county_slug === c.slug), "date-asc");
    const upcoming = list.filter((l) => isUpcoming(l) && l.sale_date && l.sale_date >= todayISO());
    const calendarOnly = c.coverage_tier === "calendar_only";
    const tier = c.coverage_tier || (list.length ? "partial" : "calendar_only");
    const urlBlock = c.auction_url
      ? `${maybeLink(c.auction_url)}
         <p class="muted">${T("Nguồn URL: dữ liệu Researcher (counties.json).", "URL source: Researcher data (counties.json).")}</p>`
      : `<p class="pill-wait">${T("Trang đấu giá đang cập nhật — chưa gắn URL vì chưa xác minh được.", "Auction page is being updated — no URL listed because it has not been verified.")}</p>`;
    const nextEv = (c.upcoming_sales_90d || []).find((ev) => ev.date === c.next_sale_date) || null;
    const nextSale = c.next_sale_date
      ? escapeHtml(fmtDateTime(c.next_sale_date, (nextEv && nextEv.time) || c.next_sale_time, nextEv && nextEv.time_is_assumed))
      : "—";
    const coverageNote = (!c.next_sale_date || c.next_sale_date < todayISO()) && !upcoming.length
      ? `<div class="disclaimer" style="margin:12px 0 20px">${T(`Hiện chưa có phiên sắp tới tại ${escapeHtml(areaLabel(c.slug))}. Bên dưới là quy định và kết quả đã qua (nếu có).`, `There are no upcoming sales in ${escapeHtml(areaLabel(c.slug))} right now. Below are the rules and past results (if any).`)}</div>`
      : (c.slug === "hernando"
        ? `<div class="disclaimer" style="margin:12px 0 20px">${T("Khu vực <strong>Spring Hill (Hernando)</strong> hiện toàn bộ danh sách đấu giá của quận Hernando. Dùng bộ lọc thành phố nếu chỉ muốn xem Spring Hill.", "The <strong>Spring Hill (Hernando)</strong> area shows all auction listings for Hernando County. Use the city filter if you only want Spring Hill.")}</div>`
        : "");
    const listingSection = calendarOnly
      ? `<div class="empty">${T(`Chưa có chi tiết từng tài sản cho quận ${escapeHtml(c.name)}. Hãy theo dõi trang đấu giá chính thức và lịch bên trên.`, `No property-level details for ${escapeHtml(c.name)} County yet. Follow the official auction site and the schedule above.`)}</div>`
      : (upcoming.length
        ? `<div class="card-grid">${upcoming.slice(0, 24).map(cardHTML).join("")}</div>`
          + (upcoming.length > 24 ? `<p><a href="tai-san.html?county=${encodeURIComponent(c.slug)}&status=upcoming">${T(`Xem tất cả ${upcoming.length} tài sản đang mở →`, `See all ${upcoming.length} open properties →`)}</a></p>` : "")
        : `<div class="empty">${T("Chưa có tài sản đang mở trong dữ liệu hiện tại.", "No open properties in the current data.")}</div>`);
    root.innerHTML = `
      <div class="page-head">
        <p class="muted"><a href="cac-quan.html">${T("← Tất cả quận", "← All counties")}</a></p>
        <h1>${escapeHtml(areaLabel(c.slug || c.name))}</h1>
        <p>${T(`${list.length} tài sản trong dữ liệu hiện tại`, `${list.length} ${list.length === 1 ? "property" : "properties"} in the current data`)}${c.slug === "hernando" ? T(" · gồm toàn bộ quận Hernando", " · includes all of Hernando County") : ""}</p>
      </div>
      ${coverageNote}
      <div class="detail-grid">
        <div>
          <h2>${T("Nền tảng và lịch", "Platform and schedule")}</h2>
          <table class="kv">
            <tr><th>${T("Nền tảng đấu giá", "Auction platform")}</th><td>${escapeHtml(textOrDash(c.auction_platform))}</td></tr>
            <tr><th>${T("Hình thức", "Format")}</th><td>${escapeHtml(c.auction_method === "in_person" ? T("Trực tiếp (in person)", "In person") : (c.auction_method === "online" ? T("Trực tuyến (online)", "Online") : textOrDash(c.auction_method)))}</td></tr>
            <tr><th>${T("Trang đấu giá", "Auction page")}</th><td>${urlBlock}</td></tr>
            <tr><th>${T("Trang Clerk (chứng thư thuế)", "Clerk tax deed page")}</th><td>${maybeLink(c.clerk_tax_deed_page)}</td></tr>
            <tr><th>${T("Sở thẩm định (Property Appraiser)", "Property Appraiser")}</th><td>${maybeLink(c.appraiser_site)}${list.length ? `<div class="muted">${T("Mỗi tài sản có nút mở thẳng hồ sơ thửa đất.", "Each property has a button that opens its parcel record.")}</div>` : ""}</td></tr>
            <tr><th>${T("Tax Collector (thuế & chứng chỉ thuế)", "Tax Collector (taxes & tax certificates)")}</th><td>${maybeLink(c.tax_collector_site)}<div><a href="chung-chi-thue.html#tc-all">${T("Lịch bán chứng chỉ thuế theo quận →", "Tax certificate sales by county →")}</a></div></td></tr>
            <tr><th>${T("Phiên sắp tới", "Next sale")}</th><td>${nextSale}</td></tr>
            <tr><th>${T("Kiểm tra lần cuối", "Last checked")}</th><td>${escapeHtml(fmtChecked(c.last_checked))}</td></tr>
          </table>
          <h2>${T("Phiên gần đây", "Recent sales")}</h2>
          ${recentPastSalesHTML(c)}
          <h2>${T("Lịch 90 ngày tới", "Next 90 days")}</h2>
          ${upcomingSalesHTML(c)}
          <h2>${T("Quy định đặt cọc &amp; thanh toán", "Deposit &amp; payment rules")}</h2>
          ${rulesHTML(c)}
          ${coverageHTML(c.coverage_codes || c.coverage_note_code, { title: T("Ghi chú độ phủ dữ liệu", "Data coverage notes") })}
        </div>
        <aside class="side-card">
          <h3>${calendarOnly ? T("Chưa có danh sách chi tiết", "No detailed list yet") : T("Tài sản trong dữ liệu", "Properties in the data")}</h3>
          ${calendarOnly
            ? `<p>${T("Hãy dùng trang đấu giá của quận để xem từng thửa khi được đăng.", "Use the county's auction page to see individual parcels once they are posted.")}</p>`
            : `<p>${T(`${upcoming.length} đang mở · ${list.length} tổng số (gồm đã chuộc / đã bán / đã hủy).`, `${upcoming.length} open · ${list.length} total (including redeemed / sold / cancelled).`)}</p>`}
          <div class="actions">
            ${calendarOnly ? "" : `<a class="btn btn-gold" href="tai-san.html?county=${encodeURIComponent(c.slug)}">${T("Xem danh sách", "View listings")}</a>`}
            <a class="btn btn-outline" href="lich.html">${T("Mở lịch", "Open calendar")}</a>
            <a class="btn btn-navy" href="thong-bao.html?county=${encodeURIComponent(c.slug)}">${T("Nhận thông báo", "Get alerts")}</a>
          </div>
        </aside>
      </div>
      <div class="section">
        <div class="section-head"><h2>${calendarOnly ? T("Chi tiết tài sản", "Property details") : T("Phiên đang mở", "Open sales")}</h2></div>
        ${listingSection}
      </div>
      ${await countyShortSalesHTML(c.slug, areaLabel(c.slug || c.name))}`;
  }

  function initAlerts() {
    const form = $("#alert-form");
    const listEl = $("#saved-alerts");
    const load = () => {
      try { return JSON.parse(localStorage.getItem(STORAGE_ALERTS) || "[]"); }
      catch { return []; }
    };
    const save = (rows) => localStorage.setItem(STORAGE_ALERTS, JSON.stringify(rows));
    const FREQ = {
      daily: T("hàng ngày", "daily"),
      new: T("khi có tài sản mới", "when new properties are listed"),
      "24h": T("trước phiên 24 giờ", "24 hours before the sale"),
      "hàng ngày": T("hàng ngày", "daily"),
      "khi có tài sản mới": T("khi có tài sản mới", "when new properties are listed"),
      "trước phiên 24 giờ": T("trước phiên 24 giờ", "24 hours before the sale"),
    };
    const freqLabel = (f) => FREQ[f] || FREQ.daily;
    const render = () => {
      const rows = load();
      if (!listEl) return;
      if (!rows.length) {
        listEl.innerHTML = `<p class="muted">${T("Chưa có thông báo nào được lưu trên trình duyệt này.", "No alerts are saved in this browser yet.")}</p>`;
        return;
      }
      listEl.innerHTML = `<ul>${rows.map((r, i) => `<li>
        <strong>${escapeHtml(r.email)}</strong> — ${escapeHtml(r.county ? areaLabel(r.county) : T("Mọi quận", "All areas"))},
        ${escapeHtml(TYPE_LABEL[r.auction_type] || T("mọi loại", "all types"))},
        ${r.bid_max ? T("giá mở ≤ ", "opening bid ≤ ") + fmtMoney(r.bid_max) : T("không giới hạn giá", "no price limit")},
        ${escapeHtml(freqLabel(r.frequency))}
        <button type="button" class="btn btn-outline btn-sm" data-i="${i}">${T("Xóa", "Delete")}</button>
      </li>`).join("")}</ul>`;
      $$("button[data-i]", listEl).forEach((b) => b.addEventListener("click", () => {
        const rows2 = load(); rows2.splice(Number(b.dataset.i), 1); save(rows2); render();
      }));
    };
    fillSelect(form && form.elements.county, state.counties.map((c) => ({ value: c.slug, label: countyDisplayName(c) })).sort((a, b) => a.label.localeCompare(b.label)), T("Tất cả khu vực", "All areas"));
    const preset = param("county");
    if (preset && form && form.elements.county) form.elements.county.value = preset;
    form && form.addEventListener("submit", (e) => {
      e.preventDefault();
      const rows = load();
      rows.push({
        email: form.elements.email.value.trim(),
        county: form.elements.county.value,
        auction_type: form.elements.auction_type.value,
        bid_max: form.elements.bid_max.value,
        frequency: form.elements.frequency.value,
        created_at: new Date().toISOString(),
      });
      save(rows);
      form.reset();
      if (preset && form.elements.county) form.elements.county.value = preset;
      render();
      const ok = $("#alert-ok");
      if (ok) { ok.hidden = false; }
    });
    render();
  }

  function initLogin() {
    const form = $("#waitlist-form");
    form && form.addEventListener("submit", (e) => {
      e.preventDefault();
      const email = form.elements.email.value.trim();
      if (!email) return;
      const rows = (() => { try { return JSON.parse(localStorage.getItem(STORAGE_WAITLIST) || "[]"); } catch { return []; } })();
      rows.push({ email, at: new Date().toISOString() });
      localStorage.setItem(STORAGE_WAITLIST, JSON.stringify(rows));
      $("#waitlist-ok") && ($("#waitlist-ok").hidden = false);
      form.reset();
    });
  }

  function mountShell() {
    const header = $(".site-header");
    const footer = $(".site-footer");
    if (header && !header.dataset.ready) {
      header.innerHTML = headerHTML(pageName());
      header.dataset.ready = "1";
    }
    if (footer && !footer.dataset.ready) {
      footer.innerHTML = footerHTML();
      footer.dataset.ready = "1";
    }
    bindNav();
  }

  /* Translate the static Vietnamese HTML (titles, headings, labels, options, placeholders) into English. */
  function translateStatic() {
    const root = document.documentElement;
    try {
      const D = window.VN_EN || {};
      if (!EN) return;
      // New pages carry their English inline: data-en (plain text), data-en-html (our own markup),
      // data-en-placeholder / data-en-aria, and <meta name="bds:title-en"> / <meta name="bds:description-en">.
      const tEn = $('meta[name="bds:title-en"]'), dEn = $('meta[name="bds:description-en"]');
      if (tEn) {
        document.title = tEn.content;
        $$('meta[property="og:title"], meta[name="twitter:title"]').forEach((m) => m.setAttribute("content", tEn.content));
      }
      if (dEn) $$('meta[name="description"], meta[property="og:description"], meta[name="twitter:description"]').forEach((m) => m.setAttribute("content", dEn.content));
      $$("[data-en]").forEach((el) => { el.textContent = el.getAttribute("data-en"); });
      $$("[data-en-html]").forEach((el) => { el.innerHTML = el.getAttribute("data-en-html"); });
      $$("[data-en-placeholder]").forEach((el) => el.setAttribute("placeholder", el.getAttribute("data-en-placeholder")));
      $$("[data-en-aria]").forEach((el) => el.setAttribute("aria-label", el.getAttribute("data-en-aria")));
      const norm = (x) => String(x).replace(/\s+/g, " ").trim();
      const look = (el, key) => {
        const tagged = el && el.tagName ? D[el.tagName + "|" + key] : undefined;
        return tagged !== undefined ? tagged : D[key];
      };
      const trPart = (str) => str.split(" — ").map((p) => (p === SITE_NAME ? p : (D[norm(p)] || p))).join(" — ");
      if (!tEn) document.title = trPart(document.title);
      $$('meta[name="description"], meta[property="og:description"], meta[name="twitter:description"], meta[property="og:title"], meta[name="twitter:title"]').forEach((m) => {
        if ((tEn && /title/.test(m.getAttribute("name") || m.getAttribute("property"))) || (dEn && /description/.test(m.getAttribute("name") || m.getAttribute("property")))) return;
        m.setAttribute("content", trPart(m.getAttribute("content") || ""));
      });
      const loc = $('meta[property="og:locale"]');
      if (loc) loc.setAttribute("content", "en_US");
      const skip = /^(SCRIPT|STYLE|NOSCRIPT|CODE|TEXTAREA)$/;
      $$("body *").forEach((el) => {
        if (skip.test(el.tagName) || !el.isConnected || el.closest("[data-en], [data-en-html]")) return;
        for (const attr of ["placeholder", "aria-label", "title", "alt"]) {
          const v = el.getAttribute(attr);
          if (v && look(el, norm(v)) !== undefined) el.setAttribute(attr, look(el, norm(v)));
        }
        const kids = Array.from(el.childNodes);
        const hasEl = kids.some((n) => n.nodeType === 1);
        const hasText = kids.some((n) => n.nodeType === 3 && n.nodeValue.trim());
        if (hasEl && hasText) {
          const whole = look(el, norm(el.innerHTML));
          if (whole !== undefined) { el.innerHTML = whole; return; }
        }
        for (const n of kids) {
          if (n.nodeType !== 3 || !n.nodeValue.trim()) continue;
          const hit = look(el, norm(n.nodeValue));
          if (hit !== undefined) {
            const lead = n.nodeValue.match(/^\s*/)[0];
            const trail = n.nodeValue.match(/\s*$/)[0];
            n.nodeValue = lead + hit + trail;
          }
        }
      });
    } finally {
      root.classList.remove("lang-en-pending");
    }
  }

  async function boot() {
    translateStatic();
    mountShell();
    const page0 = pageName();
    const session = await getSession();
    if (!session && !isPublicPage()) { loginRedirect(); return; }
    document.documentElement.classList.toggle("is-member", !!session);
    if (!session) {
      // Public pages show no listing data to signed-out visitors.
      if (page0 === "login") initLogin();
      return;
    }
    if (STATIC_PUBLIC[page0]) {
      if (page0 === "login") initLogin();
      return;
    }
    if (page0 === "home") { const mh = $("#member-home"); if (mh) mh.hidden = false; }
    try {
      await loadData();
    } catch (err) {
      const main = $("#main");
      if (main) {
        const box = document.createElement("div");
        box.className = "wrap section";
        box.innerHTML = `<div class="empty">${T("Không tải được dữ liệu (cần chạy trang qua HTTP, ví dụ <code>python3 -m http.server</code>). Chi tiết:", "Could not load the data (the page must be served over HTTP, for example with <code>python3 -m http.server</code>). Details:")} ${escapeHtml(err.message || err)}</div>`;
        main.prepend(box);
      }
      return;
    }
    setCoverage();
    const page = pageName();
    if (page === "home") initHome();
    else if (page === "listings") initListingPage({});
    else if (page === "results") initListingPage({ onlyResults: true });
    else if (page === "calendar") initCalendar();
    else if (page === "detail") initDetail();
    else if (page === "counties") initCountiesIndex();
    else if (page === "county") initCountyPage();
    else if (page === "alerts") initAlerts();
    else if (page === "login") initLogin();
    else if (page === "sold") initSold();
    else if (page === "short-sales") initShortSales();
    if (page === "home") initHomeSold();
  }

  window.BDS = { state, loadData, cardHTML, soldCardHTML, escapeHtml, areaLabel, fmtMoney, T, EN, pagerHTML, bindPager, fillSelect, fetchJson, getSession, isPublicPage };
  document.addEventListener("DOMContentLoaded", boot);
})();
