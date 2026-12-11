/* Bất Động Sản USA — in-house, cookieless analytics.
   Logs a few events to the Supabase table public.analytics_events (insert-only; browsers cannot read it).
   Collected: event name, page path (no query string or #hash), the external referrer (origin + path only),
   utm_* tags from the first page of the visit, a random per-tab id kept in sessionStorage (no cookies),
   the language and, when signed in, the account id. Nothing is sent when Do Not Track or Global Privacy
   Control is on. See quyen-rieng-tu.html. */
(function () {
  "use strict";
  const KEY_SID = "bds.sid";
  const KEY_ATTR = "bds.attr.v1";
  const UTM = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"];
  const nav = navigator || {};
  const optedOut = nav.doNotTrack === "1" || nav.doNotTrack === "yes" || window.doNotTrack === "1" ||
    nav.msDoNotTrack === "1" || nav.globalPrivacyControl === true;
  const clip = (s, n) => (s == null || s === "" ? null : String(s).slice(0, n));
  const lang = () => (document.documentElement.lang === "en" ? "en" : "vi");

  function ss(k, v) {
    try { if (v === undefined) return sessionStorage.getItem(k); sessionStorage.setItem(k, v); } catch (_) {}
    return null;
  }
  function sessionId() {
    let id = ss(KEY_SID);
    if (!id || !/^[A-Za-z0-9_-]{8,64}$/.test(id)) {
      const a = new Uint8Array(16);
      (window.crypto || window.msCrypto).getRandomValues(a);
      id = Array.from(a, (b) => b.toString(16).padStart(2, "0")).join("");
      ss(KEY_SID, id);
    }
    return id;
  }
  function externalReferrer() {
    try {
      if (!document.referrer) return null;
      const r = new URL(document.referrer);
      if (r.hostname === location.hostname || r.hostname.replace(/^www\./, "") === location.hostname.replace(/^www\./, "")) return null;
      if (!/^https?:$/.test(r.protocol)) return null;
      return clip(r.origin + r.pathname, 300);
    } catch (_) { return null; }
  }
  // First landing page of this tab: keep utm_* + referrer for the whole visit (used for events and at sign-up).
  function captureAttribution() {
    if (optedOut) return null;
    let a = null;
    try { a = JSON.parse(ss(KEY_ATTR) || "null"); } catch (_) { a = null; }
    const q = new URLSearchParams(location.search);
    const hasUtm = UTM.some((k) => q.get(k));
    if (!a || hasUtm) {
      a = { landing_page: clip(location.pathname, 200), referrer: externalReferrer(), first_seen: new Date().toISOString() };
      UTM.forEach((k) => { a[k] = clip(q.get(k), 100); });
      ss(KEY_ATTR, JSON.stringify(a));
    }
    return a;
  }
  const attr = captureAttribution();

  async function userId() {
    try {
      const sb = window.BDS_SB;
      if (!sb) return null;
      const { data } = await sb.auth.getSession();
      return (data && data.session && data.session.user && data.session.user.id) || null;
    } catch (_) { return null; }
  }

  const sentOnce = {};
  async function track(event, opts) {
    if (optedOut) return;
    opts = opts || {};
    if (opts.once) { const k = "bds.once." + event; if (sentOnce[k] || ss(k)) return; sentOnce[k] = 1; ss(k, "1"); }
    const sb = window.BDS_SB;
    if (!sb) return;
    const a = attr || {};
    const row = {
      event,
      path: clip(location.pathname, 200),
      referrer: event === "page_view" ? externalReferrer() : null,
      session_id: sessionId(),
      lang: lang(),
      user_id: opts.anonymous ? null : await userId(),
    };
    UTM.forEach((k) => { row[k] = a[k] || null; });
    try { await sb.from("analytics_events").insert(row); } catch (_) { /* analytics must never break the page */ }
  }

  window.BDS_track = track;
  // Sign-up metadata (stored in the account's user_metadata). Empty when the visitor opted out of tracking.
  window.BDS_attribution = function () {
    if (optedOut || !attr) return {};
    const out = {};
    UTM.concat(["referrer", "landing_page"]).forEach((k) => { if (attr[k]) out[k] = attr[k]; });
    return out;
  };

  function pageView() { setTimeout(() => track("page_view"), 0); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", pageView);
  else pageView();
})();
