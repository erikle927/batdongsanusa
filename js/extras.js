/* Bất Động Sản USA — newsletter sign-up, share buttons, contact form, unsubscribe page, date formatting.
   Uses the shared supabase-js client from auth.js (window.BDS_SB). Tables are insert-only for browsers. */
(function () {
  "use strict";
  const EN = (document.documentElement.lang || "vi").toLowerCase().startsWith("en");
  const T = (vi, en) => (EN ? en : vi);
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const SITE = "https://batdongsanusa.com";
  const emailOk = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) && v.length <= 254;
  const cleanEmail = (v) => String(v || "").replace(/[\s\u200b-\u200d\ufeff]+/g, "").toLowerCase();
  const track = (ev) => { try { window.BDS_track && window.BDS_track(ev); } catch (_) {} };
  const withTimeout = (pr, ms) => Promise.race([pr, new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), ms || 20000))]);
  const say = (el, kind, text) => { if (!el) return; el.className = el.className.replace(/\b(ok|err|info)\b/g, "").trim() + " " + kind; el.textContent = text; };

  /* ---------- newsletter ---------- */
  function bindNewsletter(form) {
    if (form.dataset.bound) return;
    form.dataset.bound = "1";
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const msg = $(".nl-msg", form), btn = $("button[type=submit]", form);
      const email = cleanEmail(form.elements.email.value);
      if (!emailOk(email)) return say(msg, "err", T("Vui lòng nhập email hợp lệ.", "Please enter a valid email."));
      const sb = window.BDS_SB;
      if (!sb) return say(msg, "err", T("Chưa kết nối được máy chủ. Vui lòng tải lại trang.", "Couldn't reach the server. Please reload the page."));
      btn.disabled = true; say(msg, "info", T("Đang xử lý…", "Working…"));
      try {
        const src = ["home", "footer", "form"].includes(form.dataset.source) ? form.dataset.source : "form";
        // RPC: inserts the email, or does nothing if it's already on the list (no 409, nothing revealed).
        const { error } = await withTimeout(sb.rpc("newsletter_subscribe", { p_email: email, p_source: src, p_lang: EN ? "en" : "vi" }));
        if (error) throw error;
        // Same answer whether or not the email was already on the list (does not reveal who subscribed).
        say(msg, "ok", T("Cảm ơn bạn! Email này đã có trong danh sách nhận bản tin.", "Thank you! This email is on the newsletter list."));
        form.elements.email.value = "";
        track("newsletter_subscribed"); // counts submissions (repeat emails included; the RPC doesn't say which)
      } catch (err) {
        say(msg, "err", T("Chưa đăng ký được. Vui lòng thử lại sau.", "Couldn't subscribe right now. Please try again later."));
      } finally { btn.disabled = false; }
    });
  }

  /* ---------- share buttons ---------- */
  function shareUrl(src) {
    const canon = ($('link[rel="canonical"]') || {}).href || (SITE + location.pathname);
    const u = new URL(canon, SITE);
    u.searchParams.set("utm_source", src); u.searchParams.set("utm_medium", "share");
    return u.toString();
  }
  const mobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || "");
  function renderShare(box) {
    if (box.dataset.ready) return;
    box.dataset.ready = "1";
    box.innerHTML = `<span class="share-label">${T("Chia sẻ:", "Share:")}</span>
      <a class="share-btn share-messenger" href="#" data-net="messenger" rel="noopener" target="_blank">Messenger</a>
      <a class="share-btn share-zalo" href="#" data-net="zalo" rel="noopener" target="_blank">Zalo</a>
      <button type="button" class="share-btn share-copy" data-net="copy">${T("Sao chép liên kết", "Copy link")}</button>
      <span class="share-msg" role="status" aria-live="polite"></span>`;
    const m = $(".share-messenger", box), z = $(".share-zalo", box);
    const mUrl = shareUrl("messenger"), zUrl = shareUrl("zalo");
    // Messenger app on phones; on computers Facebook's share dialog (Messenger's web dialog needs a Facebook app id).
    m.href = mobile ? "fb-messenger://share/?link=" + encodeURIComponent(mUrl) : "https://www.facebook.com/sharer/sharer.php?u=" + encodeURIComponent(mUrl);
    if (mobile) m.removeAttribute("target");
    // Zalo share link (no SDK): https://button-share.zalo.me/share_external?d=<base64 of {"url": ...}>
    z.href = "https://button-share.zalo.me/share_external?d=" + encodeURIComponent(btoa(JSON.stringify({ url: zUrl })));
    $(".share-copy", box).addEventListener("click", async () => {
      const link = shareUrl("copy");
      let ok = false;
      try { await navigator.clipboard.writeText(link); ok = true; } catch (_) {
        try { const t = document.createElement("textarea"); t.value = link; document.body.appendChild(t); t.select(); ok = document.execCommand("copy"); t.remove(); } catch (_) {}
      }
      $(".share-msg", box).textContent = ok ? T("Đã sao chép!", "Copied!") : link;
    });
  }

  /* ---------- contact form ---------- */
  function bindContact() {
    const form = $("#contact-form");
    if (!form) return;
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const msg = $("#contact-msg"), btn = $("button[type=submit]", form);
      if (form.elements.website && form.elements.website.value) { say(msg, "ok", T("Cảm ơn bạn! Chúng tôi đã nhận được tin nhắn.", "Thank you! We received your message.")); form.reset(); return; }
      const name = String(form.elements.name.value || "").trim().slice(0, 100);
      const email = cleanEmail(form.elements.email.value);
      const text = String(form.elements.message.value || "").trim();
      if (!emailOk(email)) return say(msg, "err", T("Vui lòng nhập email hợp lệ để chúng tôi trả lời.", "Please enter a valid email so we can reply."));
      if (!text) return say(msg, "err", T("Vui lòng nhập nội dung tin nhắn.", "Please write a message."));
      if (text.length > 5000) return say(msg, "err", T("Tin nhắn quá dài (tối đa 5.000 ký tự).", "The message is too long (5,000 characters max)."));
      const sb = window.BDS_SB;
      if (!sb) return say(msg, "err", T("Chưa kết nối được máy chủ. Vui lòng tải lại trang.", "Couldn't reach the server. Please reload the page."));
      btn.disabled = true; const label = btn.textContent; btn.textContent = T("Đang gửi…", "Sending…"); say(msg, "info", T("Đang xử lý…", "Working…"));
      try {
        let uid = null;
        try { const { data } = await sb.auth.getSession(); uid = data && data.session ? data.session.user.id : null; } catch (_) {}
        const { error } = await withTimeout(sb.from("contact_messages").insert({ name: name || null, email, message: text, lang: EN ? "en" : "vi", user_id: uid }));
        if (error) throw error;
        say(msg, "ok", T("Cảm ơn bạn! Chúng tôi đã nhận được tin nhắn và sẽ trả lời qua email.", "Thank you! We received your message and will reply by email."));
        form.reset();
        track("contact_sent");
      } catch (err) {
        say(msg, "err", T("Chưa gửi được tin nhắn. Vui lòng thử lại sau.", "Couldn't send the message. Please try again later."));
      } finally { btn.disabled = false; btn.textContent = label; }
    });
  }

  /* ---------- unsubscribe page ---------- */
  async function runUnsubscribe() {
    const box = $("#unsub-result");
    if (!box) return;
    const token = new URLSearchParams(location.search).get("token") || "";
    // keep the token out of the address bar / history once read
    try { if (token) history.replaceState(null, "", location.pathname); } catch (_) {}
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(token)) {
      say(box, "err", T("Liên kết hủy đăng ký không hợp lệ. Hãy dùng đúng liên kết trong email bản tin, hoặc liên hệ chúng tôi.", "This unsubscribe link isn't valid. Use the exact link from the newsletter email, or contact us."));
      return;
    }
    const sb = window.BDS_SB;
    if (!sb) { say(box, "err", T("Chưa kết nối được máy chủ. Vui lòng tải lại trang.", "Couldn't reach the server. Please reload the page.")); return; }
    say(box, "info", T("Đang hủy đăng ký…", "Unsubscribing…"));
    try {
      const { data, error } = await withTimeout(sb.rpc("newsletter_unsubscribe", { p_token: token }));
      if (error) throw error;
      if (data === true) say(box, "ok", T("Bạn đã hủy đăng ký bản tin. Bạn sẽ không nhận email bản tin nữa.", "You're unsubscribed. You won't get newsletter emails anymore."));
      else say(box, "err", T("Không tìm thấy đăng ký cho liên kết này (có thể đã bị xóa). Nếu bạn vẫn nhận email, hãy liên hệ chúng tôi.", "No subscription matches this link (it may have been removed). If you still get emails, contact us."));
    } catch (_) {
      say(box, "err", T("Chưa hủy được lúc này. Vui lòng thử lại sau.", "Couldn't unsubscribe right now. Please try again later."));
    }
  }

  /* ---------- dates in English ---------- */
  function formatDates() {
    if (!EN) return;
    $$("time[data-fmt]").forEach((t) => {
      const d = t.getAttribute("datetime");
      if (!/^\d{4}-\d{2}-\d{2}/.test(d || "")) return;
      const [y, m, day] = d.slice(0, 10).split("-").map(Number);
      const dt = new Date(Date.UTC(y, m - 1, day, 12));
      const opts = t.dataset.fmt === "long" ? { weekday: "long", year: "numeric", month: "long", day: "numeric", timeZone: "UTC" } : { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" };
      t.textContent = dt.toLocaleDateString("en-US", opts);
    });
  }

  function start() {
    formatDates();
    $$(".nl-form").forEach(bindNewsletter);
    $$("[data-share]").forEach(renderShare);
    bindContact();
    runUnsubscribe();
  }
  // app.js renders the header/footer (with the footer newsletter form) on DOMContentLoaded; run after it.
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => setTimeout(start, 0));
  else setTimeout(start, 0);
})();
