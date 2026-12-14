/* Bất Động Sản USA — private admin dashboard (quan-tri.html).
   The browser asks the server for ONE JSON document (RPC admin_dashboard). The server checks auth.uid() against the
   admin_users table and raises for everyone else; this script then sends non-admins to the home page. Nothing here
   decides who is an admin. Only the public publishable key is used. All server data is HTML-escaped before display. */
(function () {
  "use strict";
  const SUPABASE_URL = "https://fqquopmqgwndnnfzhiwb.supabase.co";
  const SUPABASE_KEY = "sb_publishable_7sOgVrGXMLEhXJ1W3HXw3Q_RZ9rHAut";
  const LANG_KEY = "vnTaxdeeds.lang";
  let EN = false;
  try { const q = new URLSearchParams(location.search).get("lang"); EN = (q || localStorage.getItem(LANG_KEY)) === "en"; } catch (_) {}
  const T = (vi, en) => (EN ? en : vi);
  const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const nf = (n) => Number(n || 0).toLocaleString(EN ? "en-US" : "vi-VN");
  const $ = (s, r) => (r || document).querySelector(s);
  const root = $("#adm-root"), msg = $("#adm-msg");
  const NEWSRC = { home: T("Trang chủ", "Home page"), footer: T("Chân trang", "Footer"), form: T("Biểu mẫu", "Form"), signup: T("Khi đăng ký", "At sign-up") };
  let range = 30, data = null, sb = null, busy = false;
  let tab = "overview", mem = null, memBusy = false, memErr = false, sub = "members", q = "", sortDir = "desc";

  const away = () => { try { location.replace("index.html"); } catch (_) { location.href = "index.html"; } };
  const LOGIN = "dang-nhap.html?next=quan-tri.html";
  // Signed out: no silent bounce. Offer a sign-in link (the page itself holds no data).
  function needSignIn() {
    root.hidden = true; msg.hidden = false; msg.textContent = "";
    const p = document.createElement("span");
    p.textContent = T("Vui lòng đăng nhập bằng tài khoản quản trị để xem trang này.", "Please sign in with the admin account to view this page.") + " ";
    const a = document.createElement("a"); a.href = LOGIN; a.className = "adm-login"; a.textContent = T("Đăng nhập", "Sign in");
    msg.append(p, a);
  }
  function say(text) { msg.textContent = text; msg.hidden = !text; }

  // ---------- tiny SVG charts ----------
  function fmtD(s, mode) {
    const [y, m, d] = String(s).slice(0, 10).split("-").map(Number);
    if (mode === "month") return (EN ? ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"][m - 1] + " " + y : m + "/" + y);
    return EN ? ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"][m - 1] + " " + d : d + "/" + m;
  }
  function bars(points, mode) {
    const W = 640, H = 170, L = 34, B = 22, T0 = 8, n = points.length;
    const max = Math.max(1, ...points.map((p) => p.n));
    const bw = (W - L - 6) / Math.max(1, n), gap = Math.min(4, bw * 0.2);
    let g = `<line class="axis" x1="${L}" y1="${H - B}" x2="${W}" y2="${H - B}"/><text x="${L - 4}" y="${T0 + 8}" text-anchor="end">${nf(max)}</text><text x="${L - 4}" y="${H - B}" text-anchor="end">0</text>`;
    points.forEach((p, i) => {
      const h = Math.round(((H - B - T0) * p.n) / max), x = L + i * bw + gap / 2;
      g += `<rect class="bar" x="${x.toFixed(1)}" y="${H - B - h}" width="${Math.max(1, bw - gap).toFixed(1)}" height="${h}"><title>${esc(fmtD(p.d, mode))}: ${nf(p.n)}</title></rect>`;
    });
    if (n) g += `<text x="${L}" y="${H - 6}">${esc(fmtD(points[0].d, mode))}</text><text x="${W}" y="${H - 6}" text-anchor="end">${esc(fmtD(points[n - 1].d, mode))}</text>`;
    return `<svg class="adm-chart" viewBox="0 0 ${W} ${H}" role="img">${g}</svg>`;
  }
  function lines(pts) {
    const W = 640, H = 190, L = 34, B = 22, T0 = 8, n = pts.length;
    const max = Math.max(1, ...pts.map((p) => Math.max(p.views, p.visitors)));
    const X = (i) => (L + (n <= 1 ? 0 : (i * (W - L - 6)) / (n - 1))).toFixed(1), Y = (v) => (H - B - ((H - B - T0) * v) / max).toFixed(1);
    const path = (k) => pts.map((p, i) => (i ? "L" : "M") + X(i) + " " + Y(p[k])).join(" ");
    let g = `<line class="axis" x1="${L}" y1="${H - B}" x2="${W}" y2="${H - B}"/><text x="${L - 4}" y="${T0 + 8}" text-anchor="end">${nf(max)}</text><text x="${L - 4}" y="${H - B}" text-anchor="end">0</text>`;
    g += `<path class="l-views" d="${path("views")}"/><path class="l-visit" d="${path("visitors")}"/>`;
    pts.forEach((p, i) => { g += `<circle cx="${X(i)}" cy="${Y(p.views)}" r="3" fill="#0a2342"><title>${esc(fmtD(p.d))}: ${nf(p.views)} / ${nf(p.visitors)}</title></circle>`; });
    if (n) g += `<text x="${L}" y="${H - 6}">${esc(fmtD(pts[0].d))}</text><text x="${W}" y="${H - 6}" text-anchor="end">${esc(fmtD(pts[n - 1].d))}</text>`;
    return `<svg class="adm-chart" viewBox="0 0 ${W} ${H}" role="img">${g}</svg>`;
  }
  const empty = () => `<p class="adm-empty">${T("Chưa có dữ liệu", "No data yet")}</p>`;
  const kpi = (v, vi, en) => `<div class="adm-kpi"><b>${nf(v)}</b><span>${T(vi, en)}</span></div>`;
  function table(cols, rows) {
    if (!rows.length) return empty();
    return `<table class="adm-table"><thead><tr>${cols.map((c) => `<th${c.n ? ' class="n"' : ""}>${c.h}</th>`).join("")}</tr></thead><tbody>` +
      rows.map((r) => `<tr>${cols.map((c, i) => `<td${c.n ? ' class="n"' : ""}>${c.f(r)}</td>`).join("")}</tr>`).join("") + `</tbody></table>`;
  }
  const county = (p) => esc(String(p).replace(/^\/khu-vuc\//, "").replace(/\.html$/, "").replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()));
  const sec = (vi, en, sub, body) => `<section class="adm-sec"><h2>${T(vi, en)}</h2>${sub ? `<p class="adm-sub">${sub}</p>` : ""}${body}</section>`;
  const anyData = (a) => a.some((p) => p.n > 0);

  function rangeLabel(d) {
    return d.range.days === 0 ? T("Toàn bộ thời gian", "All time") : T(`${d.range.days} ngày gần nhất`, `Last ${d.range.days} days`);
  }

  function render() {
    const d = data, m = d.members, nl = d.newsletter, tr = d.traffic, dc = d.disclaimer;
    document.documentElement.lang = EN ? "en" : "vi";
    document.title = T("Quản trị", "Admin") + " — Bất Động Sản USA";
    const seg = [7, 30, 90, 0].map((n) => `<button type="button" data-r="${n}" aria-pressed="${range === n}">${n ? n + T(" ngày", " days") : T("Tất cả", "All time")}</button>`).join("");
    let h = `<div class="adm-bar"><div class="wrap"><h1>${T("Quản trị", "Admin")} · Bất Động Sản USA</h1>
      <div class="adm-tools">${tab === "overview" ? `<div class="adm-seg" role="group" aria-label="${T("Khoảng thời gian", "Date range")}">${seg}</div>` : ""}
      <div class="adm-seg" role="group" aria-label="Language"><button type="button" data-l="vi" aria-pressed="${!EN}">VI</button><button type="button" data-l="en" aria-pressed="${EN}">EN</button></div>
      <a href="index.html">${T("Trang chủ", "Home")}</a></div></div></div><main class="adm-main"><div class="wrap">`;
    h += tabsHtml();
    if (tab === "members") { root.innerHTML = h + membersHtml() + `</div></main>`; root.hidden = false; say(""); wireChrome(); wireMembers(); return; }
    h += `<p class="adm-sub">${esc(rangeLabel(d))} · ${T("múi giờ miền Đông (America/New_York)", "Eastern Time (America/New_York)")}</p>`;

    h += `<div class="adm-kpis">${kpi(m.total, "Tổng thành viên", "Total members")}${kpi(m.new_in_range, "Đăng ký mới (trong khoảng)", "New sign-ups (range)")}${kpi(nl.active, "Người nhận bản tin", "Newsletter subscribers")}${kpi(tr.views, "Lượt xem trang", "Page views")}${kpi(tr.visitors, "Khách truy cập", "Visitors")}${kpi(dc.agreements_in_range, "Đồng ý điều khoản", "Disclaimer agreements")}</div>`;

    h += sec("Thành viên", "Members", T("Đăng ký mới theo ngày, tuần và tháng. Nguồn: tài khoản đã tạo.", "New sign-ups per day, week and month. Source: accounts created."),
      `<div class="adm-kpis">${kpi(m.total, "Tổng thành viên", "Total members")}${kpi(m.confirmed, "Đã xác nhận email", "Email confirmed")}${kpi(m.new_in_range, "Mới trong khoảng", "New in range")}</div>` +
      `<h3>${T("Theo ngày", "Per day")}</h3>${anyData(m.daily) ? bars(m.daily) : empty()}` +
      `<div class="adm-grid"><div><h3>${T("Theo tuần (bắt đầu thứ Hai)", "Per week (Monday start)")}</h3>${anyData(m.weekly) ? bars(m.weekly) : empty()}</div>` +
      `<div><h3>${T("Theo tháng", "Per month")}</h3>${anyData(m.monthly) ? bars(m.monthly, "month") : empty()}</div></div>`);

    h += sec("Bản tin email", "Email newsletter", T("Chỉ hiển thị số lượng, không hiển thị email.", "Counts only; no email addresses are shown."),
      `<div class="adm-kpis">${kpi(nl.active, "Đang đăng ký", "Active subscribers")}${kpi(nl.total, "Tổng cộng (kể cả đã hủy)", "Total (incl. unsubscribed)")}${kpi(nl.new_in_range, "Mới trong khoảng", "New in range")}${kpi(nl.unsubscribed_in_range, "Hủy trong khoảng", "Unsubscribed in range")}</div>` +
      `<h3>${T("Đăng ký mới theo nơi", "New by source")}</h3>` + table([{ h: T("Nơi đăng ký", "Where"), f: (r) => esc(NEWSRC[r.source] || r.source) }, { h: T("Số lượng", "Count"), n: 1, f: (r) => nf(r.n) }], nl.by_source));

    h += sec("Lượt truy cập", "Traffic", T("Không dùng cookie. “Khách truy cập” = số thẻ trình duyệt khác nhau (mã ngẫu nhiên theo thẻ), nên một người dùng nhiều thiết bị được đếm nhiều lần.", "Cookieless. “Visitors” = distinct browser tabs (a random per-tab id), so one person on several devices counts more than once.") +
      (d.range.days === 0 || d.range.days > 90 ? "" : ""),
      `<div class="adm-kpis">${kpi(tr.views, "Lượt xem trang", "Page views")}${kpi(tr.visitors, "Khách truy cập", "Visitors")}${kpi(tr.direct_sessions, "Truy cập trực tiếp", "Direct visits")}</div>` +
      (tr.daily.some((p) => p.views > 0) ? lines(tr.daily) + `<p class="adm-legend"><i style="background:#0a2342"></i>${T("Lượt xem", "Views")}<i style="background:#c9a227"></i>${T("Khách truy cập", "Visitors")}</p>` : empty()));

    const pages = [{ h: T("Trang", "Page"), f: (r) => esc(r.path) }, { h: T("Lượt xem", "Views"), n: 1, f: (r) => nf(r.views) }, { h: T("Khách", "Visitors"), n: 1, f: (r) => nf(r.visitors) }];
    h += `<div class="adm-grid">` + sec("Trang xem nhiều nhất", "Top pages", "", table(pages, tr.top_pages)) +
      sec("Trang quận xem nhiều nhất", "Top county pages", T("Các trang công khai trong khu-vuc/.", "The public pages under khu-vuc/."),
        table([{ h: T("Quận", "County"), f: (r) => county(r.path) }, pages[1], pages[2]], tr.top_counties)) + `</div>`;

    h += `<div class="adm-grid">` + sec("Nguồn truy cập", "Traffic sources", T("Trang giới thiệu (referrer). Chỉ ghi tên miền và đường dẫn, không có chuỗi truy vấn.", "Referring sites. Only the address (no query string) is stored."),
        table([{ h: T("Trang giới thiệu", "Referrer"), f: (r) => esc(r.host || "?") }, { h: T("Khách", "Visitors"), n: 1, f: (r) => nf(r.sessions) }], tr.referrers)) +
      sec("Thẻ chiến dịch (UTM)", "Campaign tags (UTM)", "",
        table([{ h: "utm_source", f: (r) => esc(r.source) }, { h: "medium", f: (r) => esc(r.medium) }, { h: "campaign", f: (r) => esc(r.campaign) }, { h: T("Khách", "Visitors"), n: 1, f: (r) => nf(r.sessions) }, { h: T("Đăng ký", "Sign-ups"), n: 1, f: (r) => nf(r.signups) }], tr.utm)) + `</div>`;

    const KIND = { utm: "UTM", referrer: T("Trang giới thiệu", "Referrer"), direct: T("Trực tiếp / không rõ", "Direct / unknown") };
    const ev = tr.events || {};
    h += sec("Đăng ký theo nguồn", "Sign-ups by source", T("Lấy từ thông tin lưu khi đăng ký (user_metadata): thẻ UTM hoặc trang giới thiệu của lần truy cập đầu tiên.", "From the details saved at sign-up (user_metadata): UTM tag or the referrer of the first visit."),
      table([{ h: T("Loại", "Type"), f: (r) => esc(KIND[r.kind] || r.kind) }, { h: T("Nguồn", "Source"), f: (r) => esc(r.source || "—") }, { h: T("Đăng ký", "Sign-ups"), n: 1, f: (r) => nf(r.signups) }, { h: T("Đã xác nhận", "Confirmed"), n: 1, f: (r) => nf(r.confirmed) }], d.signup_sources) +
      `<h3>${T("Phễu đăng ký (sự kiện)", "Sign-up funnel (events)")}</h3><div class="adm-kpis">${kpi(ev.signup_started, "Bắt đầu đăng ký", "Sign-up started")}${kpi(ev.signup_completed, "Hoàn tất đăng ký", "Sign-up completed")}${kpi(ev.email_confirmed, "Xác nhận email", "Email confirmed")}${kpi(ev.property_saved, "Lưu tài sản", "Properties saved")}</div>`);

    h += sec("Đồng ý Miễn trừ trách nhiệm", "Disclaimer agreements", `<span class="adm-badge adm-badge-live">${T("Đang áp dụng trên trang thật (phiên bản 1.0, từ 13/12/2026)", "Live (version 1.0, since Dec 13, 2026)")}</span> ` + T("Mỗi dòng là một lần thành viên bấm đồng ý (khi đăng ký hoặc khi được hỏi lại).", "Each row is one member agreement (at sign-up or when asked again)."),
      dc.exists ? `<div class="adm-kpis">${kpi(dc.agreements_in_range, "Lượt đồng ý (trong khoảng)", "Agreements (range)")}${kpi(dc.members_agreed, "Thành viên đã đồng ý", "Members who agreed")}</div>` + (dc.versions.length ? table([{ h: T("Phiên bản", "Version"), f: (r) => esc(r.version) }, { h: T("Số lượng", "Count"), n: 1, f: (r) => nf(r.n) }], dc.versions) : empty()) : `<p class="adm-empty">${T("Bảng chưa tồn tại", "Table doesn't exist yet")}</p>`);

    h += sec("Tin nhắn liên hệ", "Contact messages", "", `<div class="adm-kpis">${kpi(d.contact.new_in_range, "Mới trong khoảng", "New in range")}</div>`);
    h += `</div><p class="adm-foot">${T("Cập nhật", "Updated")}: ${esc(new Date(d.range.generated_at).toLocaleString(EN ? "en-US" : "vi-VN", { timeZone: "America/New_York" }))} ET</p></main>`;
    root.innerHTML = h;
    root.hidden = false; say("");
    wireChrome();
  }
  function wireChrome() {
    root.querySelectorAll("[data-r]").forEach((b) => b.addEventListener("click", () => { if (tab !== "overview") { tab = "overview"; } load(Number(b.dataset.r)); }));
    root.querySelectorAll("[data-l]").forEach((b) => b.addEventListener("click", () => { EN = b.dataset.l === "en"; try { localStorage.setItem(LANG_KEY, EN ? "en" : "vi"); } catch (_) {} render(); }));
    root.querySelectorAll("[data-tab]").forEach((b) => b.addEventListener("click", () => setTab(b.dataset.tab)));
  }

  // ---------- Members tab (RPC admin_members; admin-only on the server) ----------
  const tabsHtml = () => `<div class="adm-tabs" role="tablist">` +
    [["overview", T("Tổng quan", "Overview")], ["members", T("Thành viên và email đăng ký", "Members & sign-up emails")]].map(([k, l]) => `<button type="button" role="tab" data-tab="${k}" aria-selected="${tab === k}">${l}</button>`).join("") + `</div>`;
  function setTab(t) {
    tab = t; try { history.replaceState(null, "", t === "members" ? "#members" : location.pathname + location.search); } catch (_) {}
    if (t === "members" && !mem) return loadMembers();
    render();
  }
  async function loadMembers() {
    if (memBusy) return;
    memBusy = true; memErr = false;
    try {
      const { data: d, error } = await sb.rpc("admin_members");
      if (error) {
        const code = String(error.code || ""), st = Number(error.status || 0);
        if (code === "PGRST301" || st === 401) return needSignIn();
        if (code === "42501" || code === "PGRST202" || st === 403 || st === 404) return away();
        memErr = true;
      } else { mem = d; }
    } catch (_) { memErr = true; }
    finally { memBusy = false; }
    render();
  }
  const ET = "America/New_York";
  const fmtDT = (v) => (v ? new Date(v).toLocaleString(EN ? "en-US" : "vi-VN", { timeZone: ET, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }) : "");
  const fmtDay = (v) => (v ? new Date(v).toLocaleDateString(EN ? "en-US" : "vi-VN", { timeZone: ET, year: "numeric", month: "2-digit", day: "2-digit" }) : "");
  function srcText(r) {
    const s = r.source;
    if (!s) return T("Không rõ", "Unknown");
    if (s.utm_source) return [s.utm_source, s.utm_medium, s.utm_campaign].filter(Boolean).join(" / ");
    if (s.referrer) { const h = String(s.referrer).replace(/^[a-z]+:\/\//i, "").split(/[/?#]/)[0]; return T("Giới thiệu: ", "Referral: ") + h; }
    return T("Trực tiếp (không có UTM/giới thiệu)", "Direct (no UTM/referrer)");
  }
  const NEWS_L = () => ({ subscribed: T("Đang nhận", "Subscribed"), unsubscribed: T("Đã hủy", "Unsubscribed"), none: T("Không", "No") });
  function memRows() {
    const needle = q.trim().toLowerCase(), dir = sortDir === "asc" ? 1 : -1;
    const list = sub === "members" ? mem.members : mem.newsletter_only;
    return list.filter((r) => !needle || String(r.email).toLowerCase().includes(needle))
      .sort((a, b) => dir * (new Date(a.created_at) - new Date(b.created_at)));
  }
  function memTable(rows) {
    if (!rows.length) return `<p class="adm-empty">${q.trim() ? T("Không có kết quả phù hợp", "No matches") : T("Chưa có dữ liệu", "No data yet")}</p>`;
    const nl = NEWS_L();
    if (sub === "members") {
      return `<div class="adm-scroll"><table class="adm-table adm-mem"><thead><tr><th>Email</th><th>${T("Ngày đăng ký", "Signed up")}</th><th>${T("Xác nhận email", "Email confirmed")}</th><th>${T("Đăng nhập gần nhất", "Last sign-in")}</th><th>${T("Nguồn", "Source")}</th><th>${T("Đồng ý điều khoản", "Disclaimer")}</th><th>${T("Bản tin", "Newsletter")}</th></tr></thead><tbody>` +
        rows.map((r) => `<tr><td class="em">${esc(r.email)}</td><td data-l="${T("Ngày đăng ký", "Signed up")}">${esc(fmtDay(r.created_at))}</td><td data-l="${T("Xác nhận email", "Email confirmed")}">${r.email_confirmed_at ? T("Có", "Yes") : T("Chưa", "No")}</td><td data-l="${T("Đăng nhập gần nhất", "Last sign-in")}">${r.last_sign_in_at ? esc(fmtDay(r.last_sign_in_at)) : "—"}</td><td class="src" data-l="${T("Nguồn", "Source")}">${esc(srcText(r))}</td><td data-l="${T("Đồng ý điều khoản", "Disclaimer")}">${r.disclaimer ? esc("v" + r.disclaimer.version + " · " + fmtDay(r.disclaimer.agreed_at)) : T("Chưa", "Not yet")}</td><td data-l="${T("Bản tin", "Newsletter")}">${esc(nl[r.newsletter] || r.newsletter)}</td></tr>`).join("") + `</tbody></table></div>`;
    }
    return `<div class="adm-scroll"><table class="adm-table adm-mem"><thead><tr><th>Email</th><th>${T("Ngày đăng ký bản tin", "Subscribed on")}</th><th>${T("Nơi đăng ký", "Where")}</th><th>${T("Ngôn ngữ", "Language")}</th><th>${T("Trạng thái", "Status")}</th></tr></thead><tbody>` +
      rows.map((r) => `<tr><td class="em">${esc(r.email)}</td><td data-l="${T("Ngày đăng ký bản tin", "Subscribed on")}">${esc(fmtDay(r.created_at))}</td><td data-l="${T("Nơi đăng ký", "Where")}">${esc(NEWSRC[r.source] || r.source)}</td><td data-l="${T("Ngôn ngữ", "Language")}">${esc((r.lang || "—").toUpperCase())}</td><td data-l="${T("Trạng thái", "Status")}">${r.status === "subscribed" ? T("Đang nhận", "Subscribed") : T("Đã hủy", "Unsubscribed") + " " + esc(fmtDay(r.unsubscribed_at))}</td></tr>`).join("") + `</tbody></table></div>`;
  }
  function membersHtml() {
    if (!mem && !memErr) return `<p class="adm-msg">${T("Đang tải…", "Loading…")}</p>`;
    if (memErr || !mem) return `<p class="adm-msg">${T("Không tải được danh sách. Vui lòng thử lại.", "Couldn't load the list. Please try again.")} <button type="button" class="adm-btn" id="mem-retry">${T("Thử lại", "Retry")}</button></p>`;
    const c = mem.counts, rows = memRows();
    return `<p class="adm-sub">${T("Danh sách riêng tư, chỉ quản trị viên xem được. Giờ miền Đông (America/New_York). Không lưu nhật ký email.", "Private list, visible to admins only. Eastern Time (America/New_York). Emails are never logged.")}</p>` +
      `<div class="adm-kpis">${kpi(c.members, "Thành viên", "Members")}${kpi(c.confirmed, "Đã xác nhận email", "Email confirmed")}${kpi(c.members_agreed, "Đã đồng ý điều khoản", "Agreed to disclaimer")}${kpi(c.members_newsletter, "Thành viên nhận bản tin", "Members on newsletter")}${kpi(c.newsletter_only, "Chỉ nhận bản tin (chưa có tài khoản)", "Newsletter-only (no account)")}</div>` +
      `<div class="adm-seg adm-subtabs" role="group">` + [["members", T("Thành viên", "Members"), c.members], ["news", T("Chỉ nhận bản tin", "Newsletter-only"), c.newsletter_only]].map(([k, l, n]) => `<button type="button" data-sub="${k === "news" ? "news" : "members"}" aria-pressed="${(sub === "members") === (k === "members")}">${l} (${nf(n)})</button>`).join("") + `</div>` +
      `<div class="adm-mtools"><input type="search" id="mem-q" class="adm-input" autocomplete="off" spellcheck="false" placeholder="${T("Tìm theo email…", "Search by email…")}" aria-label="${T("Tìm theo email", "Search by email")}" value="${esc(q)}">` +
      `<label class="adm-sortl">${T("Sắp xếp", "Sort")} <select id="mem-sort" class="adm-input"><option value="desc"${sortDir === "desc" ? " selected" : ""}>${T("Đăng ký mới nhất trước", "Sign-up date: newest first")}</option><option value="asc"${sortDir === "asc" ? " selected" : ""}>${T("Đăng ký cũ nhất trước", "Sign-up date: oldest first")}</option></select></label>` +
      `<button type="button" class="adm-btn" id="mem-csv">${T("Tải CSV", "Download CSV")}</button><button type="button" class="adm-btn adm-btn-quiet" id="mem-refresh">${T("Làm mới", "Refresh")}</button></div>` +
      `<p class="adm-sub" id="mem-count" aria-live="polite">${memCount(rows)}</p><div id="mem-table">${memTable(rows)}</div>` +
      `<p class="adm-foot">${T("Cập nhật", "Updated")}: ${esc(fmtDT(mem.generated_at))} ET</p>`;
  }
  const memCount = (rows) => T(`Hiển thị ${nf(rows.length)} / ${nf((sub === "members" ? mem.members : mem.newsletter_only).length)}`, `Showing ${nf(rows.length)} of ${nf((sub === "members" ? mem.members : mem.newsletter_only).length)}`);
  function refreshMem() { const rows = memRows(); $("#mem-table").innerHTML = memTable(rows); $("#mem-count").textContent = memCount(rows); }
  // CSV is built in the browser from the already-loaded rows (what the filter/sort currently shows); nothing is sent anywhere.
  const csvCell = (v) => { let t = v == null ? "" : String(v); if (/^[=+\-@\t\r]/.test(t)) t = "'" + t; return /[",\r\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
  function downloadCsv() {
    const rows = memRows(), iso = (v) => (v ? new Date(v).toISOString() : "");
    let head, body;
    if (sub === "members") {
      head = ["email", "signed_up_at_utc", "email_confirmed", "email_confirmed_at_utc", "last_sign_in_utc", "source", "utm_source", "utm_medium", "utm_campaign", "referrer", "landing_page", "language", "disclaimer_version", "disclaimer_agreed_at_utc", "newsletter", "newsletter_since_utc"];
      body = rows.map((r) => { const s = r.source || {}, d = r.disclaimer || {}; return [r.email, iso(r.created_at), r.email_confirmed_at ? "yes" : "no", iso(r.email_confirmed_at), iso(r.last_sign_in_at), r.source ? (s.utm_source ? "utm" : s.referrer ? "referrer" : "direct") : "unknown", s.utm_source, s.utm_medium, s.utm_campaign, s.referrer, s.landing_page, r.lang, d.version, iso(d.agreed_at), r.newsletter, iso(r.newsletter_since)]; });
    } else {
      head = ["email", "subscribed_at_utc", "source", "language", "status", "unsubscribed_at_utc"];
      body = rows.map((r) => [r.email, iso(r.created_at), r.source, r.lang, r.status, iso(r.unsubscribed_at)]);
    }
    const text = "\ufeff" + [head].concat(body).map((a) => a.map(csvCell).join(",")).join("\r\n") + "\r\n";
    const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a"); a.href = url; a.download = (sub === "members" ? "members-" : "newsletter-only-") + new Date().toLocaleDateString("en-CA", { timeZone: ET }) + ".csv";
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
  function wireMembers() {
    const retry = $("#mem-retry"); if (retry) retry.addEventListener("click", () => { mem = null; loadMembers(); });
    if (!mem) return;
    $("#mem-q").addEventListener("input", (e) => { q = e.target.value; refreshMem(); });
    $("#mem-sort").addEventListener("change", (e) => { sortDir = e.target.value === "asc" ? "asc" : "desc"; refreshMem(); });
    $("#mem-csv").addEventListener("click", downloadCsv);
    $("#mem-refresh").addEventListener("click", () => { mem = null; loadMembers(); });
    root.querySelectorAll("[data-sub]").forEach((b) => b.addEventListener("click", () => { sub = b.dataset.sub === "news" ? "news" : "members"; render(); }));
  }

  async function load(r) {
    if (busy) return;
    busy = true;
    try {
      const { data: d, error } = await sb.rpc("admin_dashboard", { p_days: r });
      if (error) {
        const code = String(error.code || ""), st = Number(error.status || 0);
        if (code === "PGRST301" || st === 401) return needSignIn();
        // Signed in but not an admin (server said "not found"): send to the home page, as before.
        if (code === "42501" || code === "PGRST202" || st === 403 || st === 404) return away();
        root.hidden = true; return say(T("Không tải được dữ liệu. Vui lòng thử lại.", "Couldn't load the data. Please try again."));
      }
      range = r; data = d; render();
    } catch (_) { root.hidden = true; say(T("Không tải được dữ liệu. Vui lòng thử lại.", "Couldn't load the data. Please try again.")); }
    finally { busy = false; }
  }

  async function start() {
    if (!window.supabase || !window.supabase.createClient) { say(T("Không tải được trang. Vui lòng tải lại.", "The page didn't load. Please reload.")); return; }
    // Same storage key as the main site client, so Erik's normal sign-in on this site is picked up.
    sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } });
    let session = null;
    try { session = (await sb.auth.getSession()).data.session; } catch (_) {}
    if (!session) return needSignIn();
    say(T("Đang tải…", "Loading…"));
    // The members list (sign-up emails) is the default view; "#overview" opens the charts.
    await load(30);
    if (data && location.hash !== "#overview" && tab !== "members") return setTab("members");
    if (tab === "members" && data && !mem) loadMembers();
  }
  window.addEventListener("hashchange", () => { if (!data) return; const t = location.hash === "#overview" ? "overview" : "members"; if (t !== tab) setTab(t); });
  if (document.readyState === "complete") start(); else window.addEventListener("load", start);
})();
