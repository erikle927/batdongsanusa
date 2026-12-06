/* Bất Động Sản USA — shared front-end */
(function () {
  "use strict";

  const AS_OF_FALLBACK = "2026-11-24";
  const TZ_LABEL = "giờ miền Đông (America/New_York)";
  const STORAGE_ALERTS = "vnTaxdeeds.alerts.v1";
  const STORAGE_WATCH = "vnTaxdeeds.watch.v1";
  const STORAGE_WAITLIST = "vnTaxdeeds.waitlist.v1";

  const STATUS_LABEL = {
    upcoming: "Đang mở",
    active: "Đang mở",
    sold: "Đã bán",
    redeemed: "Đã chuộc (Redeemed)",
    cancelled: "Đã hủy",
    lands_available: "Đất còn lại (Lands Available)",
    unknown: "Không rõ",
  };
  const TYPE_LABEL = {
    tax_deed: "Chứng thư thuế (Tax Deed)",
    foreclosure: "Phát mãi (Foreclosure)",
  };
  const PROP_TYPE_LABEL = {
    single_family: "Nhà riêng (Single family)",
    vacant_land: "Đất trống",
    vacant_residential: "Đất trống thổ cư",
    condo: "Căn hộ (Condo)",
    mobile_home: "Nhà di động (Mobile home)",
    multi_family: "Nhà nhiều hộ",
    multifamily: "Nhà nhiều hộ",
    vacant_commercial: "Đất thương mại trống",
    commercial: "Thương mại",
    industrial: "Công nghiệp",
    agricultural: "Nông nghiệp",
    institutional: "Tổ chức / công trình công",
    government: "Nhà nước",
    other: "Khác",
  };
  const SITE_NAME = "Bất Động Sản USA";
  const SITE_HOST = "batdongsanusa.com";
  const SITE_ORIGIN = "https://batdongsanusa.com";
  const LOCAL_AREAS = [
    { slug: "pinellas", label: "Pinellas" },
    { slug: "hillsborough", label: "Hillsborough" },
    { slug: "pasco", label: "Pasco" },
    { slug: "sarasota", label: "Sarasota" },
    { slug: "hernando", label: "Spring Hill (Hernando)", highlightCity: "Spring Hill" },
  ];
  const AREA_BY_SLUG = Object.fromEntries(LOCAL_AREAS.map((a) => [a.slug, a]));

  const TIER_LABEL = {
    full: "Đầy đủ",
    partial: "Một phần",
    calendar_only: "Chỉ lịch",
  };
  const COVERAGE_CODE_VI = {
    OK: "Dữ liệu đầy đủ, không có cảnh báo.",
    APPRAISER_NOT_MATCHED: "Không khớp được với dữ liệu thẩm định (Property Appraiser / DOR).",
    APPRAISER_RECORD_NOT_FOUND: "Không tìm thấy hồ sơ thẩm định cho thửa này.",
    CERT_NOT_ON_PLATFORM: "Nền tảng đấu giá không ghi số chứng nhận thuế (certificate).",
    CLERK_SITE_NO_RESPONSE: "Trang Clerk không phản hồi khi thu thập dữ liệu.",
    FROM_PUBLISHED_NOTICE: "Mô tả pháp lý hoặc giờ lấy từ thông báo đăng công của Clerk.",
    IN_PERSON_NO_LIST: "Phiên trực tiếp tại Clerk; chưa thu được danh sách từng tài sản.",
    LISTINGS_FROM_PUBLISHED_NOTICE: "Danh sách lấy từ thông báo đăng công, không phải từ nền tảng đấu giá.",
    LISTINGS_JS_NOT_CAPTURED: "Danh sách tài sản trên trang (JavaScript) chưa thu thập được.",
    MATCHED_VIA_ALT_KEY_CROSSWALK: "Khớp thửa qua mã định danh phụ (alternate key).",
    NO_COORDINATES: "Chưa có tọa độ (lat/lon).",
    NO_LAND_AREA: "Chưa có diện tích đất.",
    NO_LAND_AREA_CONDO: "Không có diện tích đất (thường gặp với căn hộ/condo).",
    NO_SALES_SCHEDULED: "Trang Clerk ghi rõ hiện không có phiên hoặc tài sản chứng thư thuế được liệt kê.",
    NO_SALES_SCHEDULED_ON_PLATFORM: "Lịch nền tảng đấu giá không có ngày bán chứng thư thuế nào (cả quá khứ lẫn tương lai) trong các tháng đã kiểm tra.",
    NO_SITE_ADDRESS: "Nguồn không cung cấp địa chỉ thửa.",
    ONLY_PAST_SALE_POSTED: "Nguồn chính thức chỉ có ngày bán đã qua, chưa có phiên từ hôm nay trở đi.",
    OPENING_BID_NOT_FOUND: "Nguồn không công bố giá mở (opening bid).",
    RULES_MAY_BE_FORECLOSURE: "Quy tắc trên trang có thể dành cho phát mãi (foreclosure); cần đối chiếu với chứng thư thuế.",
    SITE_403: "Trang nguồn trả lỗi 403 / tường Cloudflare; không vượt qua, nên chưa đọc được danh sách.",
    SITE_HTTP_500: "Trang nguồn trả lỗi 500 khi thu thập.",
    TAX_DEED_PAGE_NOT_FOUND: "Không tìm thấy trang chứng thư thuế của Clerk.",
    TIME_ASSUMED: "Giờ bán được suy ra từ giờ chuẩn của quận (không do nguồn đăng).",
    TIME_NOT_POSTED: "Nguồn chưa đăng giờ bắt đầu phiên.",
    UNVERIFIED_THIRD_PARTY_DATES_NOT_USED: "Có ngày từ nguồn thứ ba chưa xác minh — không dùng.",
    CITY_FROM_CITY_LIMITS: "Thành phố suy ra từ ranh giới đô thị chính thức (khi địa chỉ không ghi thành phố).",
    UNINCORPORATED_BY_CITY_LIMITS: "Thửa nằm ngoài ranh giới đô thị (xác định bằng tọa độ và bản đồ ranh giới 2021).",
    CASE_CERT_NOT_ON_PLATFORM: "Nền tảng đấu giá không hiện số hồ sơ (case) hay số chứng nhận thuế (certificate).",
    MATCHED_VIA_COUNTY_GIS: "Thông tin thửa lấy từ lớp GIS của quận (không có trong dữ liệu DOR tiểu bang).",
    LISTINGS_FROM_CLERK_LIST_AND_PUBLISHED_NOTICE: "Danh sách lấy từ bảng Active Tax Deed của Clerk và thông báo đăng công (Notice of Application).",
    LISTINGS_FROM_PUBLIC_XHR: "Danh sách lấy từ phản hồi tìm kiếm công khai của nền tảng (không cần đăng nhập).",
  };

  const SALE_SOURCE_VI = {
    "auction platform calendar": "Lịch nền tảng đấu giá",
    "official Clerk/auction list": "Danh sách chính thức của Clerk / sàn đấu giá",
    "Pinellas Clerk realTDM list (not yet on the RealAuction calendar)": "Danh sách Clerk realTDM (Pinellas), chưa có trên lịch RealAuction",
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
    if (!iso) return "Chưa lên lịch";
    const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return iso;
    return `${m[3]}/${m[2]}/${m[1]}`;
  }
  function isAssumedTime(v) {
    return v === true || v === "yes" || v === "true";
  }
  function formatSaleTime(time, assumed) {
    if (isAssumedTime(assumed)) {
      if (isMissing(time)) return "giờ dự kiến";
      const t = String(time).replace(/\s*\(giờ dự kiến\)\s*/g, "").trim();
      return t + " (giờ dự kiến)";
    }
    if (isMissing(time)) return null;
    return String(time).trim();
  }
  function fmtDateTime(iso, time, assumed) {
    const d = fmtDate(iso);
    const t = formatSaleTime(time, assumed);
    if (d === "Chưa lên lịch") return t || d;
    return t ? `${d} · ${t}` : d;
  }
  function zoneLabel(iso) {
    const s = String(iso || "");
    if (/-06:00$/.test(s)) return "giờ miền Trung (CT)";
    if (/-04:00$/.test(s) || /-05:00$/.test(s)) return "giờ miền Đông (America/New_York)";
    return TZ_LABEL;
  }
  function fmtChecked(s) {
    if (isMissing(s)) return "—";
    const m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/);
    if (!m) return String(s).replace("T", " ");
    return `${m[3]}/${m[2]}/${m[1]} ${m[4]}:${m[5]} (${zoneLabel(s)})`;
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
  function statusClass(s) { return "badge-" + (s || "unknown"); }
  function typeClass(t) { return t === "foreclosure" ? "badge-fc" : "badge-td"; }
  function displayAddress(l, opts) {
    opts = opts || {};
    if (isMissing(l.address) || /^(unknown|confidential|not found)$/i.test(String(l.address).trim())) {
      return isUnincorporated(l) ? "Không có địa chỉ đường · ngoài thành phố (unincorporated)" : "Địa chỉ không công bố";
    }
    let addr = String(l.address).trim();
    const legal = addr.match(/Legal:\s*([\s\S]+)/i);
    if (/^No site address/i.test(addr) && legal) {
      addr = "Mô tả pháp lý: " + legal[1].trim();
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
      return city ? (city + " · ngoài thành phố (unincorporated)") : "ngoài thành phố (unincorporated)";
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
    return COVERAGE_CODE_VI[code] || "Cảnh báo về độ phủ dữ liệu (chưa có diễn giải chi tiết).";
  }
  function coverageHTML(raw, opts) {
    opts = opts || {};
    let items = parseCoverageCodes(raw);
    if (!items.length) return "";
    const onlyOk = items.length === 1 && items[0].code === "OK";
    if (!onlyOk) items = items.filter((it) => it.code !== "OK");
    const lis = items.map((it) => {
      const count = it.count ? ` (${it.count} tài sản)` : "";
      return `<li>${escapeHtml(coverageExplain(it.code))}${escapeHtml(count)}</li>`;
    }).join("");
    const title = opts.title || "Ghi chú dữ liệu";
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
      return "Thư mục công Laserfiche của Clerk" + (url ? " — " + maybeLink(url) : "");
    }
    return maybeLink(src);
  }
  function countCell(v, loadedNo) {
    if (loadedNo) return "—";
    return v == null || Number.isNaN(v) ? "—" : String(v);
  }
  function recentPastSalesHTML(c) {
    const rows = parseRecentPastSales(c.recent_past_sales && c.recent_past_sales.length ? c.recent_past_sales : c.recent_past_sale_dates);
    if (!rows.length) return `<p class="muted">Chưa có phiên gần đây trong dữ liệu.</p>`;
    const body = rows.map((ev) => {
      const unloaded = isNo(ev.list_loaded);
      const time = formatSaleTime(ev.time, ev.time_is_assumed) || "—";
      const note = unloaded
        ? `<span class="note-unloaded">Chưa tải danh sách từng tài sản.</span>`
        : (ev.still_active_count ? (ev.still_active_count + " vẫn đang mở") : "");
      return `<tr>
        <td>${escapeHtml(fmtDate(ev.date))}</td>
        <td>${escapeHtml(time)}</td>
        <td>${countCell(ev.listed_count, unloaded)}</td>
        <td>${countCell(ev.sold_count, unloaded)}</td>
        <td>${countCell(ev.redeemed_count, unloaded)}</td>
        <td>${countCell(ev.cancelled_count, unloaded)}</td>
        <td>${note}${ev.source ? `<div class="muted">${pastSaleSourceHTML(ev.source)}</div>` : ""}</td>
      </tr>`;
    }).join("");
    return `<div class="table-wrap"><table class="sale-schedule past-sales">
      <thead><tr><th>Ngày</th><th>Giờ</th><th>Đã liệt kê</th><th>Đã bán</th><th>Đã chuộc</th><th>Đã hủy</th><th>Ghi chú</th></tr></thead>
      <tbody>${body}</tbody>
    </table></div>`;
  }

  const DEPOSIT_TIMING_VI = {
    before_sale: "Trước phiên (trước khi trả giá)",
    at_sale: "Tại phiên (khi thắng giá)",
    before_sale_and_at_sale_text: "Văn bản nêu cả trước phiên và tại phiên",
  };
  const PAYMENT_DAY_VI = {
    next_business_day: "Ngày làm việc tiếp theo",
    same_day: "Trong cùng ngày",
  };
  const PAYMENT_METHOD_VI = {
    cash: "Tiền mặt (cash)",
    "cashier's check": "Séc thủ quỹ (cashier's check)",
    "cashiers check": "Séc thủ quỹ (cashier's check)",
    "certified check": "Séc được chứng nhận (certified check)",
    "money order": "Money order",
    "wire transfer": "Chuyển khoản (wire transfer)",
    ACH: "ACH",
    ach: "ACH",
    "no personal checks": "Không nhận séc cá nhân",
  };
  const RULE_NOTE_FIXED = [
    ["deposit text mentions both a pre-sale deposit and a deposit on the winning bid", "Văn bản quy định đề cập cả đặt cọc trước phiên và đặt cọc khi thắng giá."],
    ["payment text gives both an hours limit and a clock/day deadline", "Văn bản thanh toán nêu cả hạn theo số giờ và hạn theo đồng hồ hoặc ngày."],
    ["payment text mentions both a same-day and a next-business-day deadline", "Văn bản thanh toán nêu cả hạn trong cùng ngày và hạn vào ngày làm việc tiếp theo."],
    ["rules text is from a combined foreclosure/tax deed site and may describe foreclosure sales", "Văn bản quy định lấy từ trang kết hợp phát mãi (foreclosure) và chứng thư thuế; có thể mô tả phiên phát mãi."],
    ["rules text is from a combined foreclosure/tax deed site", "Văn bản quy định lấy từ trang kết hợp phát mãi (foreclosure) và chứng thư thuế; có thể mô tả phiên phát mãi."],
    ["no rules text", "Chưa có văn bản quy định."],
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
        out.push("Văn bản thanh toán có nhiều giờ hết hạn (" + clock[1] + "); dùng giá trị đầu tiên.");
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
    const num = Number.isFinite(n) ? n.toLocaleString("vi-VN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : String(v);
    return num + " USD / 100 USD giá thắng";
  }
  function rulesHTML(c) {
    if (!c) return `<p class="pill-wait">Quy định đặt cọc đang cập nhật. Kiểm tra FAQ trên trang đấu giá chính thức.</p>`;
    const timing = isMissing(c.deposit_timing) ? "—" : (DEPOSIT_TIMING_VI[c.deposit_timing] || c.deposit_timing);
    const refund = isNo(c.deposit_refundable) ? "Không hoàn lại" : "—";
    const day = isMissing(c.payment_deadline_day) ? "—" : (PAYMENT_DAY_VI[c.payment_deadline_day] || c.payment_deadline_day);
    const hours = isMissing(c.payment_deadline_hours) ? "—" : (String(c.payment_deadline_hours).replace(/\.0$/, "") + " giờ");
    const excludes = isYes(c.payment_excludes_weekends_holidays) ? "Có — không tính cuối tuần và ngày lễ" : "—";
    const note = translateRuleNote(c.rules_structured_note);
    const rows = [
      ["Tỷ lệ đặt cọc", fmtPct(c.deposit_pct)],
      ["Số tiền tối thiểu", fmtUsdAmount(c.deposit_min_usd)],
      ["Số tiền cố định", fmtUsdAmount(c.deposit_flat_usd)],
      ["Thời điểm đặt cọc", timing],
      ["Hoàn lại đặt cọc", refund],
      ["Thời hạn thanh toán", hours],
      ["Giờ hết hạn thanh toán", textOrDash(c.payment_deadline_time)],
      ["Ngày hết hạn", day],
      ["Không tính cuối tuần / ngày lễ", excludes],
      ["Hình thức thanh toán", fmtPaymentMethods(c.payment_methods)],
      ["Thuế tem (documentary stamps)", fmtDocStamps(c.doc_stamps_per_100_usd)],
    ];
    const table = `<div class="table-wrap"><table class="kv rules-table">
      ${rows.map(([k, v]) => `<tr><th>${escapeHtml(k)}</th><td>${v === "—" ? "—" : (k === "Hình thức thanh toán" || k === "Thuế tem (documentary stamps)" || k === "Thời điểm đặt cọc" || k === "Hoàn lại đặt cọc" || k === "Ngày hết hạn" || k === "Không tính cuối tuần / ngày lễ" || k === "Thời hạn thanh toán" ? escapeHtml(v) : v)}</td></tr>`).join("")}
      ${note ? `<tr><th>Ghi chú</th><td>${escapeHtml(note)}</td></tr>` : ""}
    </table></div>`;
    // Amounts from fmtUsdAmount are already safe ($ and digits). Timing/methods need escape — handled above.
    const enParts = [];
    if (!isMissing(c.deposit_rules)) enParts.push(`<p>${escapeHtml(c.deposit_rules)}</p>`);
    if (!isMissing(c.payment_deadline)) enParts.push(`<p><strong>Hạn thanh toán:</strong> ${escapeHtml(c.payment_deadline)}</p>`);
    if (c.rules_source) enParts.push(`<p class="muted">Nguồn quy tắc: ${maybeLink(c.rules_source)}</p>`);
    const collapse = enParts.length
      ? `<details class="rules-source"><summary>Văn bản gốc (tiếng Anh)</summary><div class="rules-en">${enParts.join("")}</div></details>`
      : "";
    const hasAny = rows.some(([, v]) => v && v !== "—") || note || enParts.length;
    if (!hasAny) {
      return `<p class="pill-wait">Quy định đặt cọc đang cập nhật cho quận này. Kiểm tra FAQ trên trang đấu giá chính thức.</p>`;
    }
    return table + collapse;
  }

  function upcomingSalesHTML(c) {
    const sales = c.upcoming_sales_90d || [];
    const days = c.upcoming_sale_days_90d != null ? c.upcoming_sale_days_90d : sales.length;
    const active = c.upcoming_active_listings_90d;
    const listed = c.upcoming_listed_90d;
    if (!sales.length && !days) {
      return `<p class="muted">Chưa có phiên trong 90 ngày tới.</p>`;
    }
    const totals = [];
    if (days) totals.push(`<strong>${days}</strong> ngày bán`);
    if (active != null) totals.push(`<strong>${active}</strong> tài sản đang mở`);
    if (listed != null) totals.push(`<strong>${listed}</strong> mục đã liệt kê`);
    const rows = sales.map((ev) => {
      const time = formatSaleTime(ev.time, ev.time_is_assumed) || "—";
      const src = saleSourceLabel(ev.source);
      return `<tr>
        <td><a href="lich.html?date=${encodeURIComponent(ev.date)}">${escapeHtml(fmtDate(ev.date))}</a></td>
        <td>${escapeHtml(time)}</td>
        <td>${ev.active_count == null || Number.isNaN(ev.active_count) ? "—" : ev.active_count}</td>
        <td>${ev.listed_count == null || Number.isNaN(ev.listed_count) ? "—" : ev.listed_count}</td>
        <td>${src ? escapeHtml(src) : "—"}</td>
      </tr>`;
    }).join("");
    return `
      ${totals.length ? `<p class="sale-totals">${totals.join(" · ")} trong 90 ngày tới.</p>` : ""}
      ${sales.length ? `<div class="table-wrap"><table class="sale-schedule">
        <thead><tr><th>Ngày</th><th>Giờ</th><th>Đang mở</th><th>Đã liệt kê</th><th>Nguồn</th></tr></thead>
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
    };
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

  async function fetchJson(url) {
    const res = await fetch(url, { cache: "no-cache" });
    if (!res.ok) throw new Error(url + " " + res.status);
    return res.json();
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
      <a class="skip" href="#main">Bỏ qua điều hướng</a>
      <div class="wrap header-inner">
        <a class="brand" href="index.html">
          <span class="brand-mark">BĐS</span>
          <span><span class="brand-name">${SITE_NAME}</span>
          <span class="brand-sub">${SITE_HOST}</span></span>
        </a>
        <button class="nav-toggle" type="button" aria-expanded="false" aria-label="Mở menu">☰</button>
        <nav class="main-nav">
          ${link("index.html", "home", "Trang chủ")}
          ${link("tai-san.html", "listings", "Tài sản")}
          ${link("lich.html", "calendar", "Lịch")}
          ${link("ket-qua.html", "results", "Kết quả")}
          ${link("giao-duc.html", "education", "Hướng dẫn")}
        </nav>
      </div>
      <div class="coverage-bar"><div class="wrap" id="coverage-text"></div></div>`;
  }

  function footerHTML() {
    return `
      <div class="wrap footer-grid">
        <div>
          <h3>${SITE_NAME}</h3>
          <p class="site-domain"><a href="${SITE_ORIGIN}">${SITE_HOST}</a></p>
          <p>Danh sách chứng thư thuế (tax deed) tại Pinellas, Hillsborough, Pasco, Sarasota và Spring Hill (Hernando), bằng tiếng Việt.</p>
        </div>
        <div>
          <h3>Khám phá</h3>
          <ul>
            <li><a href="tai-san.html">Danh sách tài sản</a></li>
            <li><a href="lich.html">Lịch đấu giá</a></li>
            <li><a href="ket-qua.html">Kết quả đấu giá</a></li>
            <li><a href="giao-duc.html">Hướng dẫn ngắn</a></li>
          </ul>
        </div>
        <div>
          <h3>Khu vực</h3>
          <ul>
            <li><a href="tai-san.html?county=pinellas">Pinellas</a></li>
            <li><a href="tai-san.html?county=hillsborough">Hillsborough</a></li>
            <li><a href="tai-san.html?county=pasco">Pasco</a></li>
            <li><a href="ket-qua.html?county=sarasota">Sarasota</a></li>
            <li><a href="tai-san.html?county=hernando">Spring Hill (Hernando)</a></li>
          </ul>
        </div>
        <div>
          <h3>Nguồn</h3>
          <ul>
            <li>Dữ liệu: Florida Tax Deeds Researcher</li>
            <li>Nền tảng đấu giá của từng quận</li>
            <li>Văn phòng thẩm định tài sản (Property Appraiser)</li>
          </ul>
        </div>
      </div>
      <div class="wrap legal">
        Thông tin trên trang chỉ mang tính tham khảo, có thể thay đổi bất kỳ lúc nào, và <strong>không phải lời khuyên pháp lý, thuế, hay đầu tư</strong>.
        Hãy tự kiểm tra trên trang đấu giá chính thức của quận và hồ sơ công trước khi đặt cọc hoặc trả giá.
        Một số quyền thế chấp, thuế liên bang, hoặc nghĩa vụ khác có thể vẫn còn sau khi mua chứng thư thuế.
      </div>`;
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
      el.innerHTML = `<span><strong>Dữ liệu mẫu</strong> — chỉ dùng để xem giao diện, chưa phải danh sách thật.</span><span>${lastUpdatedLabel()}</span>`;
      return;
    }
    const n = (state.auctions && state.auctions.listing_count) || state.listings.length;
    const upcomingN = state.listings.filter((l) => isUpcoming(l) && l.sale_date && l.sale_date >= todayISO()).length;
    el.innerHTML = `<span>${n.toLocaleString("vi-VN")} tài sản tại Pinellas, Hillsborough, Pasco, Sarasota và Spring Hill (Hernando) · ${upcomingN.toLocaleString("vi-VN")} đang mở.</span><span>Cập nhật ${lastUpdatedLabel()}</span>`;
  }

  function bindNav() {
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
      <span class="badge ${typeClass(l.auction_type)}">${TYPE_LABEL[l.auction_type] || l.auction_type}</span>
      <span class="badge ${statusClass(l.status)}">${STATUS_LABEL[l.status] || l.status}</span>
    </div>`;
  }

  function cardHTML(l) {
    const img = l.image
      ? `<img src="${l.image}" alt="Ảnh trên không thửa ${l.parcel_id || ""}">`
      : `<div class="ph-label">${areaLabel(l.county_slug || l.county)} · ${PROP_TYPE_LABEL[l.property_type] || "Tài sản"}</div>`;
    const loc = [isUnincorporated(l) || l.city ? displayCity(l) : null, areaLabel(l.county_slug || l.county)].filter((x) => x && x !== "—").join(" · ");
    return `<a class="prop-card" href="chi-tiet.html?id=${encodeURIComponent(l.listing_id)}">
      <div class="prop-photo">${img}</div>
      <div class="prop-body">
        ${badgeRow(l)}
        <div class="prop-addr">${escapeHtml(displayAddress(l, { short: true }))}</div>
        <div class="prop-meta">${escapeHtml(loc)} · ${fmtDateTime(l.sale_date, l.sale_time, l.time_is_assumed)}</div>
        <div class="prop-meta">Thửa (Parcel): ${escapeHtml(l.parcel_id || "—")}</div>
        <div class="prop-bid">
          <div><div class="label">${l.winning_bid != null && l.status === "sold" ? "Giá bán" : "Giá mở (Opening bid)"}</div>
          <div class="amt">${fmtMoney(l.status === "sold" && l.winning_bid != null ? l.winning_bid : l.opening_bid)}</div></div>
        </div>
      </div>
    </a>`;
  }

  function escapeHtml(s) {
    return String(s == null ? "" : s)
      .replace(/not found/ig, "chưa có")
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
  function areaOptions() {
    return LOCAL_AREAS.map((a) => ({ value: a.slug, label: a.label }));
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
    ).sort((a, b) => prettyCity(a).localeCompare(prettyCity(b), "vi"));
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
    return `<nav class="pager" aria-label="Phân trang">${btn(page - 1, "Trước", page <= 1)}<span class="pager-pages">${mid}</span>${btn(page + 1, "Sau", page >= pages)}</nav>`;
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
          ? (s.upcoming.length.toLocaleString("vi-VN") + " tài sản đang mở")
          : "Chưa có phiên sắp tới";
        const next = s.date ? ("Phiên tới: " + fmtDateTime(s.date, s.time, s.assumed)) : "Chỉ có kết quả đã qua";
        const hint = area.slug === "hernando"
          ? `<p class="area-hint">Hiện toàn bộ danh sách quận Hernando. Có thể lọc thành phố Spring Hill.</p>`
          : "";
        return `<a class="area-card" href="${href}">
          <h2>${escapeHtml(area.label)}</h2>
          <p class="area-count">${escapeHtml(count)}</p>
          <p class="area-next">${escapeHtml(next)}</p>
          ${hint}
        </a>`;
      }).join("");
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
      }).join("") : `<li>Hiện chưa có phiên đấu giá đang mở trong các khu vực này.</li>`;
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
    fillSelect(form && form.elements.county, areaOptions(), "Tất cả khu vực");
    if (form && params.get("county") && form.elements.county) form.elements.county.value = params.get("county");
    const refreshCities = () => {
      const slug = form && form.elements.county ? form.elements.county.value : "";
      fillSelect(form && form.elements.city, citiesFor(slug).map((c) => ({ value: c, label: prettyCity(c) })), "Tất cả thành phố");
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
          ? `${list.length.toLocaleString("vi-VN")} tài sản · trang ${page}/${pages}`
          : "0 tài sản";
      }
      if (!resultEl) return;
      if (!list.length) {
        resultEl.innerHTML = `<div class="empty">Không tìm thấy tài sản phù hợp bộ lọc. Thử xóa bớt điều kiện.</div>`;
        return;
      }
      let body;
      if (view === "table") {
        body = `<div class="table-wrap"><table class="data">
          <thead><tr>
            <th>Địa chỉ</th><th>Quận</th><th>Loại</th><th>Ngày</th>
            <th>Giá mở</th><th>Giá thẩm định</th><th>Trạng thái</th>
          </tr></thead>
          <tbody>${slice.map((l) => `<tr>
            <td><a href="chi-tiet.html?id=${encodeURIComponent(l.listing_id)}">${escapeHtml(displayAddress(l, { short: true }))}</a><div class="muted">${escapeHtml(textOrDash(l.parcel_id) === "—" ? "" : l.parcel_id)}</div></td>
            <td>${escapeHtml(textOrDash(l.county))}<div class="muted">${escapeHtml(displayCity(l))}</div></td>
            <td>${escapeHtml(PROP_TYPE_LABEL[l.property_type] || (isMissing(l.property_type) ? "—" : l.property_type))}<div class="muted">${escapeHtml(TYPE_LABEL[l.auction_type] || "")}</div></td>
            <td>${fmtDateTime(l.sale_date, l.sale_time, l.time_is_assumed)}</td>
            <td>${fmtMoney(l.opening_bid)}</td>
            <td>${fmtMoney(l.assessed_value)}</td>
            <td><span class="badge ${statusClass(l.status)}">${STATUS_LABEL[l.status] || textOrDash(l.status)}</span>
              ${l.status === "sold" && l.winning_bid != null ? "<div class='muted'>Bán: " + fmtMoney(l.winning_bid) + "</div>" : ""}</td>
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
        <h3>Lịch chính thức</h3>
        <ul>${evs.map((ev) => {
          const time = formatSaleTime(ev.time, ev.time_is_assumed);
          const src = saleSourceLabel(ev.source);
          const counts = [
            ev.active_count != null && !Number.isNaN(ev.active_count) ? ev.active_count + " đang mở" : null,
            ev.listed_count != null && !Number.isNaN(ev.listed_count) ? ev.listed_count + " mục đã liệt kê" : null,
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
      const names = ["Tháng 1", "Tháng 2", "Tháng 3", "Tháng 4", "Tháng 5", "Tháng 6",
        "Tháng 7", "Tháng 8", "Tháng 9", "Tháng 10", "Tháng 11", "Tháng 12"];
      return `${names[m]} ${y}`;
    };

    let dayPage = 1;
    const renderList = (iso) => {
      if (!listEl) return;
      if (!iso) {
        listEl.innerHTML = `<p class="muted">Chọn một ngày trên lịch để xem tài sản.</p>`;
        return;
      }
      const rows = sortListings(byDate[iso] || [], "county-asc");
      const evs = eventsByDate[iso] || [];
      const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
      if (dayPage > pages) dayPage = pages;
      const slice = rows.slice((dayPage - 1) * PAGE_SIZE, dayPage * PAGE_SIZE);
      const titleBits = rows.length
        ? `${rows.length.toLocaleString("vi-VN")} tài sản trong dữ liệu`
        : (evs.length ? "theo lịch quận" : "");
      const head = `<h2>${fmtDate(iso)}${titleBits ? " · " + titleBits : ""}</h2>` + officialSummaryHTML(iso);
      if (!rows.length) {
        listEl.innerHTML = head + (evs.length
          ? `<div class="empty">Chưa có chi tiết từng tài sản cho ngày này. Xem lịch chính thức ở trên hoặc trang quận.</div>`
          : `<div class="empty">Không có tài sản trong dữ liệu cho ngày này.</div>`);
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
      const dow = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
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
        if (evs.length) {
          const q = evs.length > 1 ? evs.length + " quận · " : "";
          const bits = [];
          if (offActive) bits.push(offActive + " đang mở");
          if (offListed) bits.push(offListed + " mục");
          countLabel = q + (bits.join(" · ") || (evs.length + " phiên"));
        } else if (n) {
          countLabel = (activeN ? activeN + " đang mở · " : "") + n + " mục";
        }
        html += `<button type="button" class="cal-day${today ? " today" : ""}${sel ? " selected" : ""}${evs.length && !n ? " official-only" : ""}" data-date="${iso}">
          <span class="cal-num">${d}</span>
          ${countLabel ? `<span class="cal-count${iso < todayISO() ? " past" : ""}">${countLabel}</span>` : ""}
        </button>`;
      }
      grid.innerHTML = html;
      $$(".cal-day[data-date]", grid).forEach((btn) => {
        btn.addEventListener("click", () => {
          selected = btn.dataset.date;
          dayPage = 1;
          render();
          renderList(selected);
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
      root.innerHTML = `<div class="empty">Không tìm thấy tài sản. <a href="tai-san.html">Quay lại danh sách</a>.</div>`;
      return;
    }
    l = await loadFullListing(l);
    document.title = `${displayAddress(l)} — ${SITE_NAME}`;
    const county = state.counties.find((x) => x.slug === l.county_slug || x.name === l.county) || null;
    const img = l.image_wide || l.image;
    const watching = watchList().includes(l.listing_id);
    root.innerHTML = `
      <div class="page-head">
        ${badgeRow(l)}
        <h1>${escapeHtml(displayAddress(l))}</h1>
        <p>${escapeHtml(displayCity(l) === "—" ? areaLabel(l.county_slug || l.county) : displayCity(l) + " · " + areaLabel(l.county_slug || l.county))} · Thửa ${escapeHtml(textOrDash(l.parcel_id))}</p>
      </div>
      <div class="detail-grid">
        <div>
          <div class="detail-hero">${img ? `<img src="${img}" alt="Ảnh trên không">` : `<div class="ph">Chưa có ảnh trên không cho thửa này</div>`}</div>
          <h2>Thông tin tài sản</h2>
          <table class="kv">
            <tr><th>Mã thửa (Parcel ID)</th><td>${escapeHtml(l.parcel_id || "—")}</td></tr>
            <tr><th>Địa chỉ</th><td>${escapeHtml(displayAddress(l))}</td></tr>
            <tr><th>Thành phố</th><td>${escapeHtml(displayCity(l))}${l.zip ? " · " + escapeHtml(l.zip) : ""}</td></tr>
            <tr><th>Quận (County)</th><td><a href="quan.html?slug=${encodeURIComponent(l.county_slug)}">${escapeHtml(l.county || "")}</a></td></tr>
            <tr><th>Loại đấu giá</th><td>${escapeHtml(TYPE_LABEL[l.auction_type] || l.auction_type)}</td></tr>
            <tr><th>Loại tài sản</th><td>${escapeHtml(PROP_TYPE_LABEL[l.property_type] || textOrDash(l.property_type))}</td></tr>
            <tr><th>Mục đích sử dụng (Land use)</th><td>${escapeHtml(textOrDash(l.land_use))}${l.dor_code ? " · DOR " + escapeHtml(l.dor_code) : ""}</td></tr>
            <tr><th>Diện tích (Acres)</th><td>${l.acres != null ? escapeHtml(String(l.acres)) : "—"}</td></tr>
            <tr><th>Phòng ngủ / phòng tắm</th><td>${l.beds != null || l.baths != null ? `${l.beds ?? "—"} / ${l.baths ?? "—"}` : "—"}</td></tr>
            <tr><th>Diện tích sàn (Sq ft)</th><td>${l.sqft != null ? Number(l.sqft).toLocaleString("en-US") : "—"}</td></tr>
            <tr><th>Miễn thuế nhà ở (Homestead)</th><td>${escapeHtml(textOrDash(l.homestead))}</td></tr>
            <tr><th>Số hồ sơ (Case)</th><td>${escapeHtml(textOrDash(l.case_no))}</td></tr>
            <tr><th>Số chứng nhận thuế (Certificate)</th><td>${escapeHtml(textOrDash(l.certificate_no))}</td></tr>
            ${l.lat != null && l.lon != null ? `<tr><th>Tọa độ</th><td>${l.lat}, ${l.lon}</td></tr>` : ""}
            ${l.buyer_type ? `<tr><th>Người mua</th><td>${escapeHtml(l.buyer_type)}</td></tr>` : ""}

          </table>
          ${coverageHTML(l.coverage_codes || l.coverage_note_code, { title: "Ghi chú dữ liệu" })}
          <p class="disclaimer">Số liệu được tổng hợp từ nền tảng đấu giá và văn phòng thẩm định. Luôn đối chiếu lại trên trang chính thức trước khi hành động. Đây không phải lời khuyên pháp lý.</p>
        </div>
        <aside class="side-card">
          <h3>${l.status === "sold" && l.winning_bid != null ? "Giá bán" : "Giá mở (Opening bid)"}</h3>
          <p class="big-bid">${fmtMoney(l.status === "sold" && l.winning_bid != null ? l.winning_bid : l.opening_bid)}</p>
          ${l.status === "sold" && l.winning_bid != null ? `<p class="muted">Giá mở: ${fmtMoney(l.opening_bid)}</p>` : ""}
          <table class="kv">
            <tr><th>Giá thẩm định (Assessed)</th><td>${fmtMoney(l.assessed_value)}</td></tr>
            <tr><th>Giá thị trường ước tính (Just value)</th><td>${fmtMoney(l.just_value)}</td></tr>
            <tr><th>Ngày đấu giá</th><td>${fmtDateTime(l.sale_date, l.sale_time, l.time_is_assumed)}</td></tr>
            <tr><th>Trạng thái</th><td><span class="badge ${statusClass(l.status)}">${STATUS_LABEL[l.status] || l.status}</span></td></tr>
            <tr><th>Nền tảng</th><td>${escapeHtml(l.auction_platform || "—")}</td></tr>
            <tr><th>Kiểm tra lần cuối</th><td>${escapeHtml(fmtChecked(l.last_checked))}</td></tr>
          </table>
          <div class="actions">
            ${l.auction_link ? `<a class="btn btn-gold" href="${escapeHtml(l.auction_link)}" rel="noopener" target="_blank">Trang đấu giá của quận</a>` : ""}
            ${l.appraiser_url ? `<a class="btn btn-outline" href="${escapeHtml(l.appraiser_url)}" rel="noopener" target="_blank">Property Appraiser</a>` : ""}
            <button type="button" class="btn btn-navy" id="watch-btn">${watching ? "Đang theo dõi — bỏ theo dõi" : "Theo dõi tài sản này"}</button>
            <a class="btn btn-outline" href="thong-bao.html?county=${encodeURIComponent(l.county_slug)}">Nhận thông báo quận này</a>
          </div>
          <p class="muted" style="margin-top:10px">Tính năng theo dõi lưu trên trình duyệt (localStorage). Email thông báo thật sẽ được kết nối sau.</p>
        </aside>
      </div>
      <div class="section rules-block">
        <div class="section-head"><h2>Quy định đặt cọc &amp; thanh toán — ${escapeHtml(areaLabel(l.county_slug || l.county))}</h2></div>
        ${rulesHTML(county)}
        <p class="muted">Luôn đối chiếu với trang đấu giá chính thức của quận trước khi đặt cọc hoặc thanh toán. Đây không phải lời khuyên pháp lý.</p>
      </div>`;
    const btn = $("#watch-btn");
    btn && btn.addEventListener("click", () => {
      const on = toggleWatch(l.listing_id);
      btn.textContent = on ? "Đang theo dõi — bỏ theo dõi" : "Theo dõi tài sản này";
    });
  }

  function initCountiesIndex() {
    const grid = $("#county-grid");
    if (!grid) return;
    const q = $("#county-search");
    if (q) q.closest("p") && (q.closest("p").style.display = "none");
    grid.innerHTML = LOCAL_AREAS.map((area) => {
      const s = areaNextSale(area.slug);
      const line = s.upcoming.length
        ? (s.upcoming.length + " đang mở · Phiên tới: " + fmtDate(s.date))
        : "Chưa có phiên sắp tới";
      return `<a class="area-card" href="${s.upcoming.length ? "tai-san.html?county="+encodeURIComponent(area.slug)+"&status=upcoming" : "ket-qua.html?county="+encodeURIComponent(area.slug)}">
        <h2>${escapeHtml(area.label)}</h2>
        <p class="area-count">${escapeHtml(line)}</p>
      </a>`;
    }).join("");
  }

  function initCountyPage() {
    const slug = param("slug") || param("county");
    const c = state.counties.find((x) => x.slug === slug || x.name.toLowerCase() === String(slug || "").toLowerCase());
    const root = $("#county-root");
    if (!root) return;
    if (!c) {
      root.innerHTML = `<div class="empty">Không tìm thấy khu vực. <a href="index.html">Về trang chủ</a>.</div>`;
      return;
    }
    document.title = `${areaLabel(c.slug || c.name)} — ${SITE_NAME}`;
    const list = sortListings(state.listings.filter((l) => l.county_slug === c.slug), "date-asc");
    const upcoming = list.filter((l) => isUpcoming(l) && l.sale_date && l.sale_date >= todayISO());
    const calendarOnly = c.coverage_tier === "calendar_only";
    const tier = c.coverage_tier || (list.length ? "partial" : "calendar_only");
    const urlBlock = c.auction_url
      ? `${maybeLink(c.auction_url)}
         <p class="muted">Nguồn URL: dữ liệu Researcher (counties.json).</p>`
      : `<p class="pill-wait">Trang đấu giá đang cập nhật — chưa gắn URL vì chưa xác minh được.</p>`;
    const nextEv = (c.upcoming_sales_90d || []).find((ev) => ev.date === c.next_sale_date) || null;
    const nextSale = c.next_sale_date
      ? escapeHtml(fmtDateTime(c.next_sale_date, (nextEv && nextEv.time) || c.next_sale_time, nextEv && nextEv.time_is_assumed))
      : "—";
    const coverageNote = (!c.next_sale_date || c.next_sale_date < todayISO()) && !upcoming.length
      ? `<div class="disclaimer" style="margin:12px 0 20px">Hiện chưa có phiên sắp tới tại ${escapeHtml(areaLabel(c.slug))}. Bên dưới là quy định và kết quả đã qua (nếu có).</div>`
      : (c.slug === "hernando"
        ? `<div class="disclaimer" style="margin:12px 0 20px">Khu vực <strong>Spring Hill (Hernando)</strong> hiện toàn bộ danh sách đấu giá của quận Hernando. Dùng bộ lọc thành phố nếu chỉ muốn xem Spring Hill.</div>`
        : "");
    const listingSection = calendarOnly
      ? `<div class="empty">Chưa có chi tiết từng tài sản cho quận ${escapeHtml(c.name)}. Hãy theo dõi trang đấu giá chính thức và lịch bên trên.</div>`
      : (upcoming.length
        ? `<div class="card-grid">${upcoming.slice(0, 24).map(cardHTML).join("")}</div>`
          + (upcoming.length > 24 ? `<p><a href="tai-san.html?county=${encodeURIComponent(c.slug)}&status=upcoming">Xem tất cả ${upcoming.length} tài sản đang mở →</a></p>` : "")
        : `<div class="empty">Chưa có tài sản đang mở trong dữ liệu hiện tại.</div>`);
    root.innerHTML = `
      <div class="page-head">
        <p class="muted"><a href="index.html">← Về trang chủ</a></p>
        <h1>${escapeHtml(areaLabel(c.slug || c.name))}</h1>
        <p>${list.length} tài sản trong dữ liệu hiện tại${c.slug === "hernando" ? " · gồm toàn bộ quận Hernando" : ""}</p>
      </div>
      ${coverageNote}
      <div class="detail-grid">
        <div>
          <h2>Nền tảng và lịch</h2>
          <table class="kv">
            <tr><th>Nền tảng đấu giá</th><td>${escapeHtml(textOrDash(c.auction_platform))}</td></tr>
            <tr><th>Hình thức</th><td>${escapeHtml(c.auction_method === "in_person" ? "Trực tiếp (in person)" : (c.auction_method === "online" ? "Trực tuyến (online)" : textOrDash(c.auction_method)))}</td></tr>
            <tr><th>Trang đấu giá</th><td>${urlBlock}</td></tr>
            <tr><th>Trang Clerk (chứng thư thuế)</th><td>${maybeLink(c.clerk_tax_deed_page)}</td></tr>
            <tr><th>Phiên sắp tới</th><td>${nextSale}</td></tr>
            <tr><th>Kiểm tra lần cuối</th><td>${escapeHtml(fmtChecked(c.last_checked))}</td></tr>
          </table>
          <h2>Phiên gần đây</h2>
          ${recentPastSalesHTML(c)}
          <h2>Lịch 90 ngày tới</h2>
          ${upcomingSalesHTML(c)}
          <h2>Quy định đặt cọc &amp; thanh toán</h2>
          ${rulesHTML(c)}
          ${coverageHTML(c.coverage_codes || c.coverage_note_code, { title: "Ghi chú độ phủ dữ liệu" })}
        </div>
        <aside class="side-card">
          <h3>${calendarOnly ? "Chưa có danh sách chi tiết" : "Tài sản trong dữ liệu"}</h3>
          ${calendarOnly
            ? `<p>Hãy dùng trang đấu giá của quận để xem từng thửa khi được đăng.</p>`
            : `<p>${upcoming.length} đang mở · ${list.length} tổng số (gồm đã chuộc / đã bán / đã hủy).</p>`}
          <div class="actions">
            ${calendarOnly ? "" : `<a class="btn btn-gold" href="tai-san.html?county=${encodeURIComponent(c.slug)}">Xem danh sách</a>`}
            <a class="btn btn-outline" href="lich.html">Mở lịch</a>
            <a class="btn btn-navy" href="thong-bao.html?county=${encodeURIComponent(c.slug)}">Nhận thông báo</a>
          </div>
        </aside>
      </div>
      <div class="section">
        <div class="section-head"><h2>${calendarOnly ? "Chi tiết tài sản" : "Phiên đang mở"}</h2></div>
        ${listingSection}
      </div>`;
  }

  function initAlerts() {
    const form = $("#alert-form");
    const listEl = $("#saved-alerts");
    const load = () => {
      try { return JSON.parse(localStorage.getItem(STORAGE_ALERTS) || "[]"); }
      catch { return []; }
    };
    const save = (rows) => localStorage.setItem(STORAGE_ALERTS, JSON.stringify(rows));
    const render = () => {
      const rows = load();
      if (!listEl) return;
      if (!rows.length) {
        listEl.innerHTML = `<p class="muted">Chưa có thông báo nào được lưu trên trình duyệt này.</p>`;
        return;
      }
      listEl.innerHTML = `<ul>${rows.map((r, i) => `<li>
        <strong>${escapeHtml(r.email)}</strong> — ${escapeHtml(r.county || "Mọi quận")},
        ${escapeHtml(TYPE_LABEL[r.auction_type] || "mọi loại")},
        ${r.bid_max ? "giá mở ≤ " + fmtMoney(r.bid_max) : "không giới hạn giá"},
        ${escapeHtml(r.frequency || "hàng ngày")}
        <button type="button" class="btn btn-outline btn-sm" data-i="${i}">Xóa</button>
      </li>`).join("")}</ul>`;
      $$("button[data-i]", listEl).forEach((b) => b.addEventListener("click", () => {
        const rows2 = load(); rows2.splice(Number(b.dataset.i), 1); save(rows2); render();
      }));
    };
    fillSelect(form && form.elements.county, areaOptions(), "Tất cả khu vực");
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

  async function boot() {
    mountShell();
    try {
      await loadData();
    } catch (err) {
      const main = $("#main");
      if (main) {
        const box = document.createElement("div");
        box.className = "wrap section";
        box.innerHTML = `<div class="empty">Không tải được dữ liệu (cần chạy trang qua HTTP, ví dụ <code>python3 -m http.server</code>). Chi tiết: ${escapeHtml(err.message || err)}</div>`;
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
  }

  document.addEventListener("DOMContentLoaded", boot);
})();
