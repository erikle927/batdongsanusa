/* Bất Động Sản USA — accounts (Supabase Auth), saved listings, alert preferences.
   Only the PUBLIC publishable key belongs here. Never put a service_role / secret key in this file. */
(function () {
  "use strict";

  const SUPABASE_URL = "https://fqquopmqgwndnnfzhiwb.supabase.co";
  const SUPABASE_KEY = "sb_publishable_7sOgVrGXMLEhXJ1W3HXw3Q_RZ9rHAut"; // public publishable key (safe to ship)
  const PROD_ORIGIN = "https://batdongsanusa.com";

  /* Optional Cloudflare Turnstile bot check on the sign-in, sign-up and forgot-password forms.
     Empty = OFF: no widget, no Turnstile script, behaviour unchanged. To turn it on, see DEPLOY.md
     ("Cloudflare Turnstile"). Only the PUBLIC site key goes here; the secret key goes in Supabase. */
  const TURNSTILE_SITE_KEY = "";
  const PASSWORD_MIN = 8; // must match password_min_length in the Supabase auth config

  const EN = (document.documentElement.lang || "vi").toLowerCase().startsWith("en");
  const T = (vi, en) => (EN ? en : vi);
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

  // Redirects in auth emails go to the live site (or to this origin when testing on localhost).
  const ORIGIN = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? location.origin : PROD_ORIGIN;

  // Landing from the sign-up confirmation link? (read before supabase-js consumes and clears the #hash)
  const CONFIRM_LANDING = /[?&]confirmed=1\b/.test(location.search) && /type=(signup|email|magiclink)/.test(location.hash || "");
  // Disclaimer & Terms of Use version: defined once in js/app.js (DISCLAIMER_VERSION), read here at use time.
  const discVersion = () => String(window.BDS_DISCLAIMER_VERSION || "");
  const track = (ev, o) => { try { window.BDS_track && window.BDS_track(ev, o); } catch (_) {} };

  let sb = null;
  try {
    if (window.supabase && window.supabase.createClient) {
      sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "implicit" },
      });
    }
  } catch (e) { sb = null; }
  // One shared client: app.js uses it to download members-only data from the private Storage bucket.
  window.BDS_SB = sb;

  // Pages anyone can open. Everything else needs a signed-in session (see the head gate script + app.js boot).
  const PUBLIC_PAGES = { home: 1, login: 1, privacy: 1, disclaimer: 1, education: 1, about: 1, contact: 1, preview: 1, unsubscribe: 1, terms: 1, "public-county": 1, "public-counties": 1 };
  const isPublicPage = () => !!PUBLIC_PAGES[(document.body && document.body.dataset.page) || ""];
  function clearDataCache() {
    try { Object.keys(sessionStorage).forEach((k) => { if (k.indexOf("bds.data.") === 0) sessionStorage.removeItem(k); }); } catch (_) {}
  }

  const auth = { user: null, ready: false, recovery: false };
  const saved = new Set();
  let savedLoaded = false;

  /* ---------- friendly bilingual errors ---------- */
  function friendlyError(err) {
    const code = (err && (err.code || err.error_code)) || "";
    const msg = String((err && err.message) || "").toLowerCase();
    const status = err && err.status;
    const M = {
      invalid_credentials: T("Email hoặc mật khẩu không đúng.", "Email or password is incorrect."),
      email_not_confirmed: T("Email chưa được xác nhận. Hãy mở thư xác nhận chúng tôi đã gửi (kiểm tra cả mục Spam).", "Your email isn't confirmed yet. Open the confirmation email we sent (check Spam too)."),
      user_already_exists: T("Nếu email này chưa đăng ký, hãy kiểm tra hộp thư để xác nhận. Nếu bạn đã có tài khoản, hãy đăng nhập hoặc đặt lại mật khẩu.", "If this email is new, check your inbox to confirm. If you already have an account, sign in or reset your password."),
      email_exists: T("Nếu email này chưa đăng ký, hãy kiểm tra hộp thư để xác nhận. Nếu bạn đã có tài khoản, hãy đăng nhập hoặc đặt lại mật khẩu.", "If this email is new, check your inbox to confirm. If you already have an account, sign in or reset your password."),
      weak_password: T("Mật khẩu quá yếu. Dùng ít nhất 8 ký tự, có chữ và số.", "Password is too weak. Use at least 8 characters with letters and numbers."),
      same_password: T("Mật khẩu mới phải khác mật khẩu cũ.", "Your new password must be different from the old one."),
      over_email_send_rate_limit: T("Đã gửi quá nhiều email. Vui lòng đợi một lúc rồi thử lại.", "Too many emails were sent. Please wait a while and try again."),
      over_request_rate_limit: T("Bạn thử quá nhiều lần. Vui lòng đợi vài phút.", "Too many attempts. Please wait a few minutes."),
      email_address_not_authorized: T("Hiện chưa gửi được email đến địa chỉ này. Chúng tôi đang hoàn tất hệ thống email — vui lòng thử lại sau.", "We can't send email to this address yet. We're finishing our email setup — please try again later."),
      email_address_invalid: T("Địa chỉ email không hợp lệ.", "That email address isn't valid."),
      signup_disabled: T("Tạm thời chưa mở đăng ký.", "Sign-ups are temporarily closed."),
      session_not_found: T("Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.", "Your session expired. Please sign in again."),
      otp_expired: T("Liên kết đã hết hạn hoặc đã được dùng. Hãy yêu cầu liên kết mới.", "This link has expired or was already used. Request a new one."),
    };
    M.unexpected_failure = M.email_send_failed = T("Chưa gửi được email lúc này. Vui lòng thử lại sau vài phút.", "We couldn't send the email right now. Please try again in a few minutes.");
    if (M[code]) return M[code];
    if (/error sending|sending (confirmation|recovery)|unexpected_failure/.test(msg) || status === 500) return M.email_send_failed;
    if (/invalid login/.test(msg)) return M.invalid_credentials;
    if (/not confirmed/.test(msg)) return M.email_not_confirmed;
    if (/already registered|already exists/.test(msg)) return M.user_already_exists;
    if (/password should|weak/.test(msg)) return M.weak_password;
    const wait = /after (\d+) seconds?/.exec(msg);
    if (wait) return T(`Vui lòng đợi ${wait[1]} giây rồi yêu cầu lại (mỗi email chỉ gửi được một lần mỗi phút).`, `Please wait ${wait[1]} seconds before asking again (one email per minute per address).`);
    if (/rate limit/.test(msg) || status === 429) return M.over_request_rate_limit;
    if (/failed to fetch|network|load failed|timeout|timed out/.test(msg)) return T("Không kết nối được máy chủ. Kiểm tra mạng và thử lại.", "Couldn't reach the server. Check your connection and try again.");
    return T("Có lỗi xảy ra. Vui lòng thử lại.", "Something went wrong. Please try again.");
  }

  function nextUrl() {
    let n = new URLSearchParams(location.search).get("next") || "";
    if (n.startsWith("/") && !n.startsWith("//")) n = n.slice(1); // accept "/quan-tri.html" as well as "quan-tri.html"
    // only same-site relative paths
    return /^[a-z0-9\-]+\.html(\?[^#]*)?$/i.test(n) ? n : "";
  }
  function here() {
    const p = location.pathname.split("/").pop() || "index.html";
    return p + location.search;
  }
  function loginHref(mode) {
    const qs = new URLSearchParams();
    if (mode) qs.set("mode", mode);
    const cur = here();
    if (!/^dang-nhap\.html/.test(cur)) qs.set("next", cur);
    const s = qs.toString();
    return "dang-nhap.html" + (s ? "?" + s : "");
  }

  /* ---------- header account slot ---------- */
  const ICON_USER = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zm0 2c-4.4 0-8 2.3-8 5.2V21h16v-1.8c0-2.9-3.6-5.2-8-5.2z"/></svg>';
  function renderHeader() {
    const slot = $("#account-slot");
    if (!slot) return;
    if (!auth.user) {
      slot.innerHTML = `<a class="acct-signin" href="${esc(loginHref())}" aria-label="${T("Đăng nhập", "Sign in")}">${ICON_USER}<span class="acct-signin-label">${T("Đăng nhập", "Sign in")}</span></a>`;
      return;
    }
    const email = auth.user.email || "";
    const initial = (email.trim()[0] || "?").toUpperCase();
    slot.innerHTML = `
      <button type="button" class="acct-btn" aria-haspopup="true" aria-expanded="false" aria-label="${T("Tài khoản", "Account")}: ${esc(email)}">
        <span class="acct-avatar" aria-hidden="true">${esc(initial)}</span>
      </button>
      <div class="acct-menu" role="menu" hidden>
        <div class="acct-email" title="${esc(email)}">${esc(email)}</div>
        <a role="menuitem" href="saved.html">♥ ${T("Tài sản đã lưu", "My saved listings")}</a>
        <a role="menuitem" href="thong-bao.html">${T("Thông báo của tôi", "My alerts")}</a>
        <button role="menuitem" type="button" class="acct-signout">${T("Đăng xuất", "Sign out")}</button>
      </div>`;
    const btn = $(".acct-btn", slot), menu = $(".acct-menu", slot);
    const close = () => { menu.hidden = true; btn.setAttribute("aria-expanded", "false"); };
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const open = menu.hidden;
      menu.hidden = !open;
      btn.setAttribute("aria-expanded", String(open));
    });
    document.addEventListener("click", (e) => { if (!slot.contains(e.target)) close(); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
    $(".acct-signout", slot).addEventListener("click", signOut);
  }

  let signingOut = false;
  async function signOut() {
    if (!sb) return;
    signingOut = true;
    try { await sb.auth.signOut(); } catch (_) {}
    saved.clear();
    clearDataCache();
    if (!isPublicPage()) location.href = "index.html";
    else location.reload();
  }

  /* ---------- home call-to-action ---------- */
  function renderHomeCta() {
    const box = $("#account-cta");
    if (!box) return;
    if (auth.user) {
      box.innerHTML = `<div class="cta-card cta-in">
        <div class="cta-text">
          <h2>${T("Chào mừng trở lại", "Welcome back")}</h2>
          <p>${T("Bạn đang đăng nhập với", "You're signed in as")} <strong>${esc(auth.user.email || "")}</strong>.</p>
        </div>
        <div class="cta-actions">
          <a class="btn btn-gold" href="saved.html">♥ ${T("Tài sản đã lưu", "My saved listings")}</a>
          <a class="btn btn-outline" href="thong-bao.html">${T("Cài đặt thông báo", "Alert settings")}</a>
        </div>
      </div>`;
    } else {
      box.innerHTML = `<div class="cta-card">
        <div class="cta-text">
          <h2>${T("Tạo tài khoản miễn phí", "Create a free account")}</h2>
          <ul class="cta-benefits">
            <li>♥ ${T("Lưu tài sản bạn quan tâm và xem lại trên mọi thiết bị", "Save properties you like and see them on any device")}</li>
            <li>🔔 ${T("Chọn quận và mức giá để nhận thông báo khi có tài sản mới", "Pick areas and a price limit to get alerts about new properties")}</li>
          </ul>
        </div>
        <div class="cta-actions">
          <a class="btn btn-gold" href="dang-nhap.html?mode=signup">${T("Đăng ký", "Sign up")}</a>
          <a class="btn btn-outline" href="dang-nhap.html">${T("Đăng nhập", "Sign in")}</a>
        </div>
      </div>`;
    }
  }

  /* ---------- save hearts ---------- */
  function paintHearts(root) {
    $$("[data-save-id]", root).forEach((el) => {
      const on = saved.has(el.getAttribute("data-save-id"));
      el.setAttribute("aria-pressed", on ? "true" : "false");
      if (el.classList.contains("save-heart")) {
        const label = on ? T("Bỏ lưu", "Unsave") : T("Lưu tài sản", "Save property");
        if (el.getAttribute("aria-label") !== label) { el.setAttribute("aria-label", label); el.title = label; }
      } else {
        const ic = $(".save-btn-icon", el), lb = $(".save-btn-label", el);
        const icon = on ? "♥" : "♡";
        const text = on ? T("Đã lưu — bấm để bỏ lưu", "Saved — tap to unsave") : T("Lưu tài sản này", "Save this property");
        if (ic && ic.textContent !== icon) ic.textContent = icon;
        if (lb && lb.textContent !== text) lb.textContent = text;
      }
    });
  }

  async function loadSaved() {
    saved.clear(); savedLoaded = false;
    if (!sb || !auth.user) { paintHearts(); return; }
    const { data, error } = await sb.from("saved_listings").select("listing_id, created_at").order("created_at", { ascending: false });
    if (!error && data) data.forEach((r) => saved.add(r.listing_id));
    savedLoaded = !error;
    paintHearts();
    return data || [];
  }

  async function toggleSave(id, el) {
    if (!auth.user) { promptSignIn(); return; }
    const was = saved.has(id);
    was ? saved.delete(id) : saved.add(id);
    paintHearts();
    el && (el.disabled = true);
    let res;
    if (was) res = await sb.from("saved_listings").delete().eq("listing_id", id);
    else res = await sb.from("saved_listings").insert({ listing_id: id });
    el && (el.disabled = false);
    if (res.error && !(res.error.code === "23505")) {
      was ? saved.add(id) : saved.delete(id);
      paintHearts();
      toast(friendlyError(res.error));
      return;
    }
    toast(was ? T("Đã bỏ lưu", "Removed from saved") : T("Đã lưu ♥", "Saved ♥"));
    if (!was) track("property_saved");
    if (document.body.dataset.page === "saved" && was) {
      const card = el && el.closest(".prop-card-wrap, .saved-missing");
      card && card.remove();
      if (!saved.size) renderSavedPage();
    }
  }

  document.addEventListener("click", (e) => {
    const el = e.target.closest && e.target.closest("[data-save-id]");
    if (!el) return;
    e.preventDefault(); e.stopPropagation();
    toggleSave(el.getAttribute("data-save-id"), el);
  }, true);

  new MutationObserver((muts) => {
    // only react to newly added save buttons (cards rendered by app.js), never to our own text updates
    const fresh = muts.some((m) => Array.from(m.addedNodes).some((n) => n.nodeType === 1 &&
      (n.matches("[data-save-id]") || n.querySelector("[data-save-id]"))));
    if (fresh) paintHearts();
  }).observe(document.documentElement, { childList: true, subtree: true });

  /* ---------- small UI helpers ---------- */
  let toastTimer;
  function toast(text) {
    let t = $("#bds-toast");
    if (!t) {
      t = document.createElement("div");
      t.id = "bds-toast"; t.className = "bds-toast"; t.setAttribute("role", "status"); t.setAttribute("aria-live", "polite");
      document.body.appendChild(t);
    }
    t.textContent = text; t.classList.add("show");
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("show"), 2600);
  }

  function promptSignIn() {
    let m = $("#signin-prompt");
    if (m) m.remove();
    m = document.createElement("div");
    m.id = "signin-prompt"; m.className = "bds-modal";
    m.innerHTML = `<div class="bds-modal-box" role="dialog" aria-modal="true" aria-labelledby="sp-title">
      <button type="button" class="bds-modal-x" aria-label="${T("Đóng", "Close")}">×</button>
      <h2 id="sp-title">${T("Đăng nhập để lưu tài sản", "Sign in to save properties")}</h2>
      <p>${T("Tạo tài khoản miễn phí để lưu tài sản và xem lại trên mọi thiết bị.", "Create a free account to save properties and see them on any device.")}</p>
      <div class="cta-actions">
        <a class="btn btn-gold" href="${esc(loginHref())}">${T("Đăng nhập", "Sign in")}</a>
        <a class="btn btn-outline" href="${esc(loginHref("signup"))}">${T("Đăng ký", "Sign up")}</a>
      </div>
    </div>`;
    document.body.appendChild(m);
    const close = () => m.remove();
    m.addEventListener("click", (e) => { if (e.target === m || e.target.closest(".bds-modal-x")) close(); });
    document.addEventListener("keydown", function onKey(e) { if (e.key === "Escape") { close(); document.removeEventListener("keydown", onKey); } });
    const first = $(".btn", m); first && first.focus();
  }

  /* ---------- optional Turnstile ---------- */
  const captcha = { widgetId: null, token: "", loading: null };
  const captchaOn = (mode) => !!TURNSTILE_SITE_KEY && (mode === "signin" || mode === "signup" || mode === "forgot");
  function loadTurnstile() {
    if (window.turnstile) return Promise.resolve(window.turnstile);
    if (captcha.loading) return captcha.loading;
    captcha.loading = new Promise((resolve, reject) => {
      const sc = document.createElement("script");
      sc.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      sc.async = true; sc.defer = true;
      sc.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error("turnstile missing")));
      sc.onerror = () => { captcha.loading = null; reject(new Error("turnstile load failed")); };
      document.head.appendChild(sc);
    });
    return captcha.loading;
  }
  function renderCaptcha(mode) {
    captcha.widgetId = null; captcha.token = "";
    const box = $("#bds-turnstile");
    if (!box || !captchaOn(mode)) return;
    loadTurnstile().then((ts) => {
      if (!document.body.contains(box)) return;
      captcha.widgetId = ts.render(box, {
        sitekey: TURNSTILE_SITE_KEY,
        language: EN ? "en" : "vi",
        callback: (t) => { captcha.token = t || ""; },
        "expired-callback": () => { captcha.token = ""; },
        "error-callback": () => { captcha.token = ""; },
      });
    }).catch(() => {
      box.innerHTML = `<p class="auth-msg err">${T("Không tải được bước kiểm tra bảo mật. Vui lòng tải lại trang.", "The security check didn't load. Please reload the page.")}</p>`;
    });
  }
  function resetCaptcha() {
    captcha.token = "";
    try { if (captcha.widgetId != null && window.turnstile) window.turnstile.reset(captcha.widgetId); } catch (_) {}
  }
  // Tokens are single-use: reset the widget after every attempt.
  function captchaOpts(mode) {
    return captchaOn(mode) && captcha.token ? { captchaToken: captcha.token } : {};
  }

  /* ---------- sign in / sign up / forgot / reset page ---------- */
  function field(id, label, type, extra) {
    return `<div class="full"><label for="${id}">${label}</label><input id="${id}" name="${id}" type="${type}" ${extra || ""}></div>`;
  }

  function captchaSlot(mode) {
    return captchaOn(mode) ? `<div class="full bds-turnstile" id="bds-turnstile"></div>` : "";
  }

  function renderAuthPage(mode) {
    const root = $("#auth-root");
    if (!root) return;
    const qs = new URLSearchParams(location.search);
    mode = mode || (auth.recovery ? "reset" : qs.get("mode")) || "signin";
    if (auth.user && mode !== "reset") {
      // Signed in (password sign-in, or the email confirmation link) and we know where they were going: go there.
      if (nextUrl() && !auth.recovery) { location.replace(nextUrl()); return; }
      mode = "account";
    }
    if (!sb) {
      root.innerHTML = `<div class="form-card auth-panel"><p class="auth-msg err">${T("Không tải được hệ thống tài khoản. Vui lòng tải lại trang.", "The account system didn't load. Please reload the page.")}</p></div>`;
      return;
    }
    const tabs = (mode === "signin" || mode === "signup") ? `<div class="auth-tabs" role="tablist">
        <button type="button" role="tab" data-mode="signin" aria-selected="${mode === "signin"}">${T("Đăng nhập", "Sign in")}</button>
        <button type="button" role="tab" data-mode="signup" aria-selected="${mode === "signup"}">${T("Đăng ký", "Sign up")}</button>
      </div>` : "";
    let body = "";
    const confirmed = qs.get("confirmed") === "1" && mode === "signin"
      ? `<p class="auth-msg ok">${T("Email đã được xác nhận. Mời bạn đăng nhập.", "Your email is confirmed. Please sign in.")}</p>` : "";
    const gateMsg = !auth.user && nextUrl() && (mode === "signin" || mode === "signup")
      ? `<p class="auth-msg gate">🔒 ${T("Trang này chỉ dành cho thành viên. Vui lòng đăng nhập, hoặc đăng ký miễn phí để xem.", "This page is for members only. Please sign in, or sign up for free to see it.")}</p>` : "";
    const hashErr = /error_code=([a-z_]+)/.exec(location.hash || "");
    const linkErr = hashErr ? `<p class="auth-msg err">${esc(friendlyError({ code: hashErr[1] }))}</p>` : "";
    if (mode === "signin") {
      body = `<form id="auth-form" class="form-grid" novalidate>
        ${field("au-email", "Email", "email", 'autocomplete="email" inputmode="email" autocapitalize="none" autocorrect="off" spellcheck="false" required placeholder="' + T("ban@example.com", "you@example.com") + '"')}
        ${field("au-pass", T("Mật khẩu", "Password"), "password", 'autocomplete="current-password" required')}
        ${captchaSlot("signin")}
        <div class="full"><button class="btn btn-gold auth-submit" type="submit">${T("Đăng nhập", "Sign in")}</button></div>
        <div class="full auth-links"><a href="dang-nhap.html?mode=forgot" data-mode="forgot">${T("Quên mật khẩu?", "Forgot password?")}</a></div>
      </form>`;
    } else if (mode === "signup") {
      body = `<form id="auth-form" class="form-grid" novalidate>
        ${field("au-email", "Email", "email", 'autocomplete="email" inputmode="email" autocapitalize="none" autocorrect="off" spellcheck="false" required placeholder="' + T("ban@example.com", "you@example.com") + '"')}
        ${field("au-pass", T("Mật khẩu (ít nhất 8 ký tự)", "Password (at least 8 characters)"), "password", 'autocomplete="new-password" minlength="8" required')}
        ${field("au-pass2", T("Nhập lại mật khẩu", "Confirm password"), "password", 'autocomplete="new-password" minlength="8" required')}
        <p class="full muted auth-fine auth-hint" id="au-pass-hint">${T("Mật khẩu cần ít nhất 8 ký tự.", "Password must be at least 8 characters.")}</p>
        <div class="full"><label class="check-label"><input type="checkbox" id="au-news" name="au-news"> <span>${T("Gửi cho tôi bản tin email về các phiên đấu giá sắp tới (không bắt buộc, hủy bất cứ lúc nào).", "Email me the newsletter about upcoming auctions (optional, unsubscribe anytime).")}</span></label></div>
        <div class="full"><label class="check-label"><input type="checkbox" id="au-terms" name="au-terms" required> <span>${T("Tôi đã đọc và đồng ý với", "I have read and agree to the")} <a href="dieu-khoan.html" target="_blank" rel="noopener">${T("Tuyên bố miễn trừ trách nhiệm và Điều khoản sử dụng", "Disclaimer and Terms of Use")}</a>.</span></label></div>
        ${captchaSlot("signup")}
        <div class="full"><button class="btn btn-gold auth-submit" type="submit" disabled aria-disabled="true">${T("Tạo tài khoản", "Create account")}</button></div>
        <p class="full muted auth-fine">${T("Chúng tôi sẽ gửi email xác nhận.", "We'll send a confirmation email.")}</p>
        <p class="full muted auth-fine">${T("Khi đăng ký, bạn đồng ý với", "By signing up, you agree to the")} <a href="quyen-rieng-tu.html">${T("Chính sách quyền riêng tư", "Privacy Policy")}</a> ${T("và", "and the")} <a href="disclaimer.html">${T("Miễn trừ trách nhiệm", "Disclaimer")}</a>.</p>
      </form>`;
    } else if (mode === "forgot") {
      body = `<h2 class="auth-h">${T("Quên mật khẩu", "Forgot password")}</h2>
      <p class="muted">${T("Nhập email của bạn. Chúng tôi sẽ gửi liên kết để đặt mật khẩu mới.", "Enter your email and we'll send a link to set a new password.")}</p>
      <form id="auth-form" class="form-grid" novalidate>
        ${field("au-email", "Email", "email", 'autocomplete="email" inputmode="email" autocapitalize="none" autocorrect="off" spellcheck="false" required placeholder="' + T("ban@example.com", "you@example.com") + '"')}
        ${captchaSlot("forgot")}
        <div class="full"><button class="btn btn-gold auth-submit" type="submit">${T("Gửi liên kết đặt lại", "Send reset link")}</button></div>
        <div class="full auth-links"><a href="dang-nhap.html" data-mode="signin">← ${T("Quay lại đăng nhập", "Back to sign in")}</a></div>
      </form>`;
    } else if (mode === "reset") {
      if (!auth.user) {
        body = `<h2 class="auth-h">${T("Đặt mật khẩu mới", "Set a new password")}</h2>
        ${hashErr ? "" : `<p class="auth-msg err">${T("Liên kết đặt lại đã hết hạn hoặc không hợp lệ. Hãy yêu cầu liên kết mới.", "This reset link has expired or isn't valid. Please request a new one.")}</p>`}
        <p><a class="btn btn-outline" href="dang-nhap.html?mode=forgot" data-mode="forgot">${T("Gửi lại liên kết", "Send a new link")}</a></p>`;
      } else {
        body = `<h2 class="auth-h">${T("Đặt mật khẩu mới", "Set a new password")}</h2>
        <form id="auth-form" class="form-grid" novalidate>
          ${field("au-pass", T("Mật khẩu mới (ít nhất 8 ký tự)", "New password (at least 8 characters)"), "password", 'autocomplete="new-password" minlength="8" required')}
          ${field("au-pass2", T("Nhập lại mật khẩu mới", "Confirm new password"), "password", 'autocomplete="new-password" minlength="8" required')}
        <p class="full muted auth-fine auth-hint" id="au-pass-hint">${T("Mật khẩu cần ít nhất 8 ký tự.", "Password must be at least 8 characters.")}</p>
          <div class="full"><button class="btn btn-gold auth-submit" type="submit">${T("Lưu mật khẩu mới", "Save new password")}</button></div>
        </form>`;
      }
    } else if (mode === "account") {
      body = `<h2 class="auth-h">${T("Tài khoản của bạn", "Your account")}</h2>
        <p>${T("Đang đăng nhập với", "Signed in as")} <strong>${esc(auth.user.email || "")}</strong></p>
        <div class="cta-actions">
          <a class="btn btn-gold" href="${esc(nextUrl() || "saved.html")}">${nextUrl() ? T("Tiếp tục", "Continue") : "♥ " + T("Tài sản đã lưu", "My saved listings")}</a>
          <a class="btn btn-outline" href="thong-bao.html">${T("Thông báo của tôi", "My alerts")}</a>
          <button type="button" class="btn btn-outline acct-signout2">${T("Đăng xuất", "Sign out")}</button>
        </div>`;
    }
    root.innerHTML = `<div class="form-card auth-panel">${tabs}${gateMsg}${confirmed}${linkErr}${body}</div>`;
    // Result/error messages go right under the button (not at the top of the panel, where a phone keyboard hides them)
    {
      const panel = $(".auth-panel", root), box = document.createElement("div");
      box.id = "auth-msg"; box.setAttribute("aria-live", "polite"); box.setAttribute("role", "status");
      const sb2 = $(".auth-submit", root);
      if (sb2 && sb2.parentElement) sb2.parentElement.insertAdjacentElement("afterend", box); else panel.appendChild(box);
    }
    $$("[data-mode]", root).forEach((b) => b.addEventListener("click", (e) => {
      e.preventDefault();
      const m = b.getAttribute("data-mode");
      const u = new URL(location.href); u.searchParams.set("mode", m); u.searchParams.delete("confirmed"); u.hash = "";
      history.replaceState(null, "", u.pathname.split("/").pop() + u.search);
      renderAuthPage(m);
      const f = $("#au-email") || $("#au-pass"); f && f.focus();
    }));
    const so = $(".acct-signout2", root); so && so.addEventListener("click", signOut);
    const form = $("#auth-form", root);
    form && form.addEventListener("submit", (e) => { e.preventDefault(); submitAuth(mode, form); });
    if (form && mode === "signup") {
      const started = () => track("signup_started", { once: true });
      form.addEventListener("input", started, { once: true });
      // The sign-up button stays disabled until the Disclaimer & Terms box is ticked.
      const terms = $("#au-terms", form), go = $(".auth-submit", form);
      const sync = () => { const ok = !!(terms && terms.checked); if (go) { go.disabled = !ok; go.setAttribute("aria-disabled", ok ? "false" : "true"); } };
      terms && terms.addEventListener("change", sync);
      sync();
    }
    renderCaptcha(mode);
  }

  function showMsg(kind, text) {
    const box = $("#auth-msg");
    if (!box) return;
    if (!text) { box.innerHTML = ""; return; }
    box.innerHTML = `<p class="auth-msg ${kind}" ${kind === "err" ? 'role="alert"' : ""}>${esc(text)}</p>`;
    try { box.scrollIntoView({ block: "center", behavior: "smooth" }); } catch (_) { box.scrollIntoView(); }
  }

  async function submitAuth(mode, form) {
    // iOS autofill/keyboard can add capitals, spaces or invisible characters: normalise (Supabase emails are case-insensitive)
    const email = String(($("#au-email", form) || {}).value || "").replace(/[\s\u200b-\u200d\ufeff]+/g, "").toLowerCase();
    const pass = ($("#au-pass", form) || {}).value;
    const pass2 = ($("#au-pass2", form) || {}).value;
    const btn = $(".auth-submit", form);
    const emailOk = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test((v || "").trim());
    if (mode !== "reset" && !emailOk(email)) return showMsg("err", T("Vui lòng nhập email hợp lệ.", "Please enter a valid email."));
    if ((mode === "signin") && !pass) return showMsg("err", T("Vui lòng nhập mật khẩu.", "Please enter your password."));
    if ((mode === "signup" || mode === "reset")) {
      if (!pass || pass.length < PASSWORD_MIN) return showMsg("err", T("Mật khẩu cần ít nhất 8 ký tự.", "Password must be at least 8 characters."));
      if (pass !== pass2) return showMsg("err", T("Hai mật khẩu không khớp.", "The two passwords don't match."));
    }
    if (mode === "signup" && !(($("#au-terms", form) || {}).checked)) return showMsg("err", T("Vui lòng đánh dấu ô đồng ý với Miễn trừ trách nhiệm và Điều khoản sử dụng.", "Please tick the box to agree to the Disclaimer and Terms of Use."));
    if (captchaOn(mode) && !captcha.token) return showMsg("err", T("Vui lòng hoàn tất bước kiểm tra bảo mật bên trên.", "Please complete the security check above."));
    btn && (btn.disabled = true);
    showMsg("info", T("Đang xử lý…", "Working…"));
    const btnLabel = btn && btn.textContent; if (btn) btn.textContent = T("Đang xử lý…", "Working…");
    const withTimeout = (pr) => Promise.race([pr, new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), 25000))]);
    try {
      if (mode === "signin") {
        const { error } = await withTimeout(sb.auth.signInWithPassword({ email: email.trim(), password: pass, options: captchaOpts(mode) }));
        if (error) throw error;
        let dest = nextUrl();
        if (!dest) {
          // PREVIEW branch only: admins go straight to the private dashboard. The server decides (is_admin checks admin_users).
          try { const r = await sb.rpc("is_admin"); if (r && r.data === true) dest = "quan-tri.html"; } catch (_) {}
        }
        location.href = dest || "index.html";
        return;
      }
      if (mode === "signup") {
        const { data, error } = await withTimeout(sb.auth.signUp({
          email: email.trim(), password: pass,
          options: Object.assign({
            emailRedirectTo: ORIGIN + "/dang-nhap.html?confirmed=1" + (nextUrl() ? "&next=" + encodeURIComponent(nextUrl()) : ""),
            // stored in the account's user_metadata: first-landing utm_* + referrer (none under Do Not Track), newsletter opt-in
            data: Object.assign({}, (window.BDS_attribution && window.BDS_attribution()) || {}, {
              newsletter_opt_in: !!(($("#au-news", form) || {}).checked),
              signup_lang: EN ? "en" : "vi",
              disclaimer_version: discVersion(),
              disclaimer_agreed_at: new Date().toISOString(),
            }),
          }, captchaOpts(mode)),
        }));
        if (error) throw error;
        if (data && data.session) { await track("signup_completed"); location.href = nextUrl() || "index.html"; return; }
        // Supabase hides "already registered" by returning a fake success with no identities and NO email: say so.
        if (data && data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
          showMsg("info", T("Nếu email này chưa đăng ký, hãy kiểm tra hộp thư để xác nhận. Nếu bạn đã có tài khoản, hãy đăng nhập hoặc đặt lại mật khẩu.", "If this email is new, check your inbox to confirm. If you already have an account, sign in or reset your password."));
          const box = $("#auth-msg");
          if (box) box.insertAdjacentHTML("beforeend", `<p class="auth-links"><a href="dang-nhap.html${nextUrl() ? "?next=" + encodeURIComponent(nextUrl()) : ""}">${T("Đăng nhập", "Sign in")}</a> · <a href="dang-nhap.html?mode=forgot">${T("Đặt lại mật khẩu", "Reset password")}</a></p>`);
          return;
        }
        track("signup_completed", { anonymous: true });
        form.innerHTML = `<div class="full"><p class="auth-msg ok">${T("Gần xong! Chúng tôi đã gửi email xác nhận đến", "Almost done! We sent a confirmation email to")} <strong>${esc(email.trim())}</strong>. ${T("Mở thư và bấm liên kết để kích hoạt tài khoản (kiểm tra cả mục Spam). Nếu email này chưa đăng ký, hãy kiểm tra hộp thư để xác nhận. Nếu bạn đã có tài khoản, hãy đăng nhập hoặc đặt lại mật khẩu.", "Open it and click the link to activate your account (check Spam too). If this email is new, check your inbox to confirm. If you already have an account, sign in or reset your password.")}</p></div>`;
        try { form.scrollIntoView({ block: "center", behavior: "smooth" }); } catch (_) {}
        return;
      }
      if (mode === "forgot") {
        const { error } = await withTimeout(sb.auth.resetPasswordForEmail(email.trim(), Object.assign({ redirectTo: ORIGIN + "/dang-nhap.html?mode=reset" }, captchaOpts(mode))));
        if (error) throw error;
        const box = $("#auth-msg");
        showMsg("ok", T(`Yêu cầu đã được gửi cho ${email.trim()}. Nếu email này có tài khoản, liên kết đặt lại mật khẩu sẽ đến trong vài phút. Hãy kiểm tra cả mục Spam / Junk và thư mục Quarantine (Outlook/Microsoft 365).`, `Request sent for ${email.trim()}. If this email has an account, the reset link will arrive in a few minutes. Check Spam / Junk and the Quarantine folder (Outlook / Microsoft 365) too.`));
        if (box) box.insertAdjacentHTML("beforeend", `<p class="auth-msg info">${T("Không thấy email? Có thể địa chỉ này chưa có tài khoản trên trang (ví dụ bạn dùng email khác khi đăng ký). Khi đó sẽ không có email nào được gửi. Hãy thử email khác, hoặc", "No email? This address may not have an account on this site (for example, you signed up with a different email). In that case no email is sent. Try another address, or")} <a href="dang-nhap.html?mode=signup">${T("đăng ký tài khoản mới", "sign up for a new account")}</a>.</p>`);
      }
      if (mode === "reset") {
        const { error } = await withTimeout(sb.auth.updateUser({ password: pass }));
        if (error) throw error;
        auth.recovery = false;
        history.replaceState(null, "", "dang-nhap.html");
        renderAuthPage("account");
        showMsg("ok", T("Đã đổi mật khẩu.", "Your password was changed."));
        return;
      }
    } catch (err) {
      try { console.error("[auth]", mode, err && (err.code || err.status), err && err.message); } catch (_) {}
      showMsg("err", friendlyError(err));
    } finally {
      resetCaptcha();
      if (btn) {
        btn.disabled = mode === "signup" && !(($("#au-terms", form) || {}).checked);
        if (btnLabel) btn.textContent = btnLabel;
      }
    }
  }

  /* ---------- Disclaimer & Terms of Use: (re-)agreement ---------- */
  // Members whose latest agreed version is not the current one get a blocking modal: agree (records a row through the
  // record_disclaimer_agreement RPC) or log out. Accounts created with the agreement in their sign-up metadata are
  // recorded automatically on their first visit after confirming the email. Fails OPEN on network/database errors so a
  // hiccup never locks members out.
  let discChecking = false;
  async function ensureDisclaimerAgreement() {
    const ver = discVersion();
    if (!sb || !auth.user || !ver || discChecking || document.body.dataset.page === "terms") return;
    discChecking = true;
    try {
      const { data, error } = await sb.from("disclaimer_agreements").select("version").order("agreed_at", { ascending: false }).limit(1);
      if (error) return;
      if (data && data[0] && data[0].version === ver) return;
      const md = (auth.user && auth.user.user_metadata) || {};
      const fresh = auth.user.created_at && Date.now() - new Date(auth.user.created_at).getTime() < 30 * 864e5;
      if (fresh && md.disclaimer_version === ver) {
        const r = await sb.rpc("record_disclaimer_agreement", { p_version: ver, p_agreed_at: md.disclaimer_agreed_at || null });
        if (!r.error) return;
      }
      showDisclaimerModal(ver);
    } catch (_) { /* fail open */ } finally { discChecking = false; }
  }
  function showDisclaimerModal(ver) {
    if ($("#terms-modal")) return;
    const prevFocus = document.activeElement;
    const wrap = document.createElement("div");
    wrap.id = "terms-modal";
    wrap.className = "terms-modal";
    wrap.innerHTML = `<div class="terms-dialog" role="dialog" aria-modal="true" aria-labelledby="terms-title" aria-describedby="terms-desc" tabindex="-1">
      <h2 id="terms-title">${T("Vui lòng đồng ý với Điều khoản sử dụng", "Please agree to the Terms of Use")}</h2>
      <p id="terms-desc">${T("Để tiếp tục dùng trang, vui lòng đọc và đồng ý với Tuyên bố miễn trừ trách nhiệm và Điều khoản sử dụng.", "To keep using the site, please read and agree to the Disclaimer and Terms of Use.")}</p>
      <p><a href="dieu-khoan.html" target="_blank" rel="noopener">${T("Đọc Tuyên bố miễn trừ trách nhiệm và Điều khoản sử dụng", "Read the Disclaimer and Terms of Use")} ↗</a></p>
      <div id="terms-msg" role="alert"></div>
      <div class="terms-actions">
        <button type="button" class="btn btn-gold" id="terms-agree">${T("Tôi đồng ý", "I agree")}</button>
        <button type="button" class="btn btn-outline" id="terms-logout">${T("Đăng xuất", "Log out")}</button>
      </div>
    </div>`;
    document.body.appendChild(wrap);
    // block the page behind the dialog
    const behind = Array.from(document.body.children).filter((el) => el !== wrap && el.tagName !== "SCRIPT");
    behind.forEach((el) => { try { el.inert = true; } catch (_) {} el.setAttribute("aria-hidden", "true"); });
    document.documentElement.classList.add("terms-open");
    const dlg = $(".terms-dialog", wrap), agree = $("#terms-agree", wrap), out = $("#terms-logout", wrap);
    dlg.focus();
    wrap.addEventListener("keydown", (e) => {
      if (e.key !== "Tab") return; // trap focus in the dialog; Escape does NOT close it
      const f = Array.from(dlg.querySelectorAll("a[href], button:not([disabled])"));
      const i = f.indexOf(document.activeElement);
      if (e.shiftKey && (i <= 0)) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && (i === f.length - 1 || i < 0)) { e.preventDefault(); f[0].focus(); }
    });
    out.addEventListener("click", () => { signOut(); });
    agree.addEventListener("click", async () => {
      const msg = $("#terms-msg", wrap);
      agree.disabled = true; msg.textContent = "";
      try {
        const { error } = await sb.rpc("record_disclaimer_agreement", { p_version: ver });
        if (error) throw error;
        behind.forEach((el) => { try { el.inert = false; } catch (_) {} el.removeAttribute("aria-hidden"); });
        document.documentElement.classList.remove("terms-open");
        wrap.remove();
        try { prevFocus && prevFocus.focus && prevFocus.focus(); } catch (_) {}
      } catch (err) {
        agree.disabled = false;
        msg.textContent = T("Chưa ghi nhận được lúc này. Vui lòng thử lại.", "Couldn't record your agreement right now. Please try again.");
      }
    });
  }

  /* ---------- saved page ---------- */
  async function renderSavedPage() {
    const root = $("#saved-root");
    if (!root) return;
    if (!auth.user) {
      root.innerHTML = `<div class="empty saved-empty">
        <p><strong>${T("Đăng nhập để xem tài sản đã lưu.", "Sign in to see your saved properties.")}</strong></p>
        <p>${T("Bấm ♡ trên bất kỳ tài sản nào để lưu lại.", "Tap ♡ on any property to save it.")}</p>
        <div class="cta-actions" style="justify-content:center">
          <a class="btn btn-gold" href="${esc(loginHref())}">${T("Đăng nhập", "Sign in")}</a>
          <a class="btn btn-outline" href="${esc(loginHref("signup"))}">${T("Đăng ký", "Sign up")}</a>
        </div></div>`;
      return;
    }
    root.innerHTML = `<p class="muted">${T("Đang tải…", "Loading…")}</p>`;
    const BDS = window.BDS;
    let rows = [];
    try {
      const r = await sb.from("saved_listings").select("listing_id, created_at").order("created_at", { ascending: false });
      if (r.error) throw r.error;
      rows = r.data || [];
      saved.clear(); rows.forEach((x) => saved.add(x.listing_id));
    } catch (err) {
      root.innerHTML = `<div class="empty">${esc(friendlyError(err))}</div>`;
      return;
    }
    if (!rows.length) {
      root.innerHTML = `<div class="empty saved-empty"><p><strong>${T("Bạn chưa lưu tài sản nào.", "You haven't saved any properties yet.")}</strong></p>
        <p>${T("Bấm ♡ trên thẻ tài sản để lưu lại ở đây.", "Tap ♡ on a property card to keep it here.")}</p>
        <p><a class="btn btn-gold" href="tai-san.html?status=upcoming">${T("Xem tài sản đang mở", "Browse open properties")}</a></p></div>`;
      return;
    }
    let byId = {};
    try {
      const st = await BDS.loadData();
      st.listings.forEach((l) => { byId[l.listing_id] = l; });
    } catch (_) {}
    const cards = rows.map((r) => {
      const l = byId[r.listing_id];
      if (l) return BDS.cardHTML(l);
      return `<div class="saved-missing"><p><strong>${esc(r.listing_id)}</strong></p>
        <p class="muted">${T("Tài sản này không còn trong danh sách hiện tại (có thể đã bán hoặc bị rút).", "This property is no longer in the current list (it may have sold or been withdrawn).")}</p>
        <button type="button" class="btn btn-outline btn-sm" data-save-id="${esc(r.listing_id)}" aria-pressed="true">${T("Bỏ lưu", "Remove")}</button></div>`;
    }).join("");
    root.innerHTML = `<p class="muted saved-count">${rows.length} ${T("tài sản đã lưu", rows.length === 1 ? "saved property" : "saved properties")}</p><div class="card-grid">${cards}</div>`;
    paintHearts(root);
  }

  /* ---------- alert preferences ---------- */
  async function initAlertsAccount() {
    const form = $("#alert-form");
    const note = $("#alerts-account-note");
    if (!form) return;
    const submitBtn = $("button[type=submit]", form);
    if (!auth.user) {
      if (note) note.innerHTML = `<a href="${esc(loginHref())}">${T("Đăng nhập", "Sign in")}</a> ${T("hoặc", "or")} <a href="${esc(loginHref("signup"))}">${T("tạo tài khoản", "create an account")}</a> ${T("để lưu cài đặt thông báo vào tài khoản và dùng trên mọi thiết bị.", "to save your alert settings to your account and use them on any device.")}`;
      return;
    }
    if (note) note.innerHTML = `${T("Đang đăng nhập với", "Signed in as")} <strong>${esc(auth.user.email || "")}</strong>. ${T("Cài đặt bên dưới được lưu vào tài khoản của bạn. Email thông báo sẽ được bật khi hệ thống gửi thư sẵn sàng.", "The settings below are saved to your account. Alert emails will start once our mail system is ready.")}`;
    const em = form.elements.email;
    if (em) { em.value = auth.user.email || ""; em.readOnly = true; }
    if (submitBtn) submitBtn.textContent = T("Lưu vào tài khoản", "Save to my account");
    // load existing prefs (wait a tick so app.js has filled the county select)
    const { data } = await sb.from("alert_prefs").select("*").maybeSingle();
    if (data) {
      if (form.elements.county) form.elements.county.value = (data.counties && data.counties[0]) || "";
      if (form.elements.auction_type && data.auction_type != null) form.elements.auction_type.value = data.auction_type;
      if (form.elements.bid_max) form.elements.bid_max.value = data.max_bid != null ? data.max_bid : "";
      if (form.elements.frequency && data.frequency) form.elements.frequency.value = data.frequency;
      if (form.elements.email_opt_in) form.elements.email_opt_in.checked = !!data.email_opt_in;
    }
    document.addEventListener("submit", async (e) => {
      if (e.target !== form || !auth.user) return;
      e.preventDefault(); e.stopImmediatePropagation();
      const v = form.elements;
      const bid = v.bid_max && v.bid_max.value !== "" ? Number(v.bid_max.value) : null;
      const row = {
        user_id: auth.user.id,
        counties: v.county && v.county.value ? [v.county.value] : [],
        max_bid: bid != null && isFinite(bid) && bid >= 0 ? bid : null,
        email_opt_in: v.email_opt_in ? v.email_opt_in.checked : true,
        auction_type: v.auction_type ? v.auction_type.value : null,
        frequency: v.frequency ? v.frequency.value : null,
        updated_at: new Date().toISOString(),
      };
      submitBtn && (submitBtn.disabled = true);
      const { error } = await sb.from("alert_prefs").upsert(row, { onConflict: "user_id" });
      submitBtn && (submitBtn.disabled = false);
      const ok = $("#alert-ok");
      if (ok) {
        ok.hidden = false;
        ok.textContent = error ? friendlyError(error) : T("Đã lưu cài đặt thông báo vào tài khoản của bạn.", "Your alert settings were saved to your account.");
      }
    }, true);
  }

  /* ---------- boot ---------- */
  function applyAll() {
    renderHeader();
    renderHomeCta();
    paintHearts();
    const page = document.body.dataset.page;
    if (page === "login") renderAuthPage();
    if (page === "saved") renderSavedPage();
  }

  async function start() {
    if (!sb) { auth.ready = true; applyAll(); return; }
    const isRecoveryLink = /type=recovery/.test(location.hash);
    if (isRecoveryLink) auth.recovery = true;
    let session = null;
    try { session = (await sb.auth.getSession()).data.session; } catch (_) {}
    auth.user = session ? session.user : null;
    auth.ready = true;
    // wait briefly so the event is sent before a possible redirect to ?next=
    if (CONFIRM_LANDING && auth.user) { try { await Promise.race([window.BDS_track ? window.BDS_track("email_confirmed", { once: true }) : null, new Promise((r) => setTimeout(r, 1500))]); } catch (_) {} }
    applyAll();
    if (auth.user) { loadSaved(); ensureDisclaimerAgreement(); }
    if (document.body.dataset.page === "alerts") {
      // app.js fills the alert form after its data loads; wait for it, then layer account prefs on top
      try { await (window.BDS && window.BDS.loadData()); } catch (_) {}
      setTimeout(initAlertsAccount, 0);
    }
    sb.auth.onAuthStateChange((event, s) => {
      const prev = auth.user && auth.user.id;
      auth.user = s ? s.user : null;
      if (event === "SIGNED_OUT") {
        clearDataCache();
        if (!isPublicPage() && !signingOut) { location.replace("dang-nhap.html?next=" + encodeURIComponent(here())); return; }
      }
      if (event === "PASSWORD_RECOVERY") {
        auth.recovery = true;
        if (document.body.dataset.page !== "login") { location.href = "dang-nhap.html?mode=reset"; return; }
        setTimeout(() => renderAuthPage("reset"), 0);
        return;
      }
      if ((auth.user && auth.user.id) !== prev) {
        setTimeout(() => { applyAll(); loadSaved(); ensureDisclaimerAgreement(); }, 0);
      }
    });
  }

  // Deferred scripts run while readyState is "interactive", before DOMContentLoaded; app.js builds the
  // header on DOMContentLoaded, so wait for it (its listener was registered first, so it runs first).
  if (document.readyState === "complete") start();
  else document.addEventListener("DOMContentLoaded", start);
})();
