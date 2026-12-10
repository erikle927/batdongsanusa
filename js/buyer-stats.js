/* Buyer stats: "Counties where 3rd-party bidders win the most".
   Results page (ket-qua.html) section + homepage teaser. Data: data/buyer_stats.json (built by scripts/build_buyer_stats.py). */
(function () {
  "use strict";
  const B = window.BDS;
  if (!B) return;
  const { T, escapeHtml: esc } = B;
  const ours = (c) => (c.county_slug === "hernando" ? T("Spring Hill (Hernando)", "Spring Hill (Hernando)") : c.county);
  const n = (v) => (v == null ? "—" : Number(v).toLocaleString("en-US"));
  const pct = (v) => {
    if (v == null) return "—";
    const s = Number(v).toLocaleString(B.EN ? "en-US" : "vi-VN", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    return s + "%";
  };
  const fmtDate = (iso) => {
    if (!iso) return "—";
    const [y, m, d] = iso.split("-").map(Number);
    return B.EN ? new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })
      : `${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}/${y}`;
  };
  const ownTag = () => `<span class="bs-own">${T("của chúng tôi", "our area")}</span>`;

  function sorted(list, mode, minKnown) {
    const arr = list.filter((c) => (c.known || 0) >= (minKnown || 1));
    arr.sort((a, b) => {
      if (mode === "pct") {
        return (b.third_party_pct || 0) - (a.third_party_pct || 0) || b.third_party - a.third_party || a.county.localeCompare(b.county);
      }
      return b.third_party - a.third_party || (b.third_party_pct || 0) - (a.third_party_pct || 0) || a.county.localeCompare(b.county);
    });
    return arr;
  }

  function bar(c, maxThird) {
    const tot = c.third_party + c.cert_holder;
    const w = maxThird ? (100 * c.third_party) / maxThird : 0;
    const share = tot ? (100 * c.third_party) / tot : 0;
    return `<span class="bs-track" aria-hidden="true"><span class="bs-bar" style="width:${w.toFixed(2)}%"><span class="bs-bar-3" style="width:${share.toFixed(2)}%"></span></span></span>`;
  }

  function rowsHTML(list, mode) {
    const maxThird = Math.max(1, ...list.map((c) => c.third_party + c.cert_holder));
    return list.map((c, i) => `<tr class="${c.in_site ? "bs-ours" : ""}">
      <td class="bs-rank">${i + 1}</td>
      <td class="bs-name"><span class="bs-cname">${esc(ours(c))}</span>${c.in_site ? ownTag() : ""}</td>
      <td class="bs-graph">${bar(c, maxThird)}</td>
      <td class="bs-num bs-n3">${n(c.third_party)}</td>
      <td class="bs-num">${n(c.cert_holder)}</td>
      <td class="bs-num bs-pct">${pct(c.third_party_pct)}</td>
    </tr>`).join("");
  }

  function renderSection(doc) {
    const sec = document.getElementById("bs-section"), root = document.getElementById("bs-root");
    if (!sec || !root) return;
    const all = doc.counties || [];
    if (!all.length) return;
    const t = doc.totals || {};
    root.innerHTML = `
      <div class="section-head bs-head"><h2 id="bs-title">${T("Quận có nhiều người mua bên thứ ba thắng nhất", "Counties where 3rd-party bidders win the most")}</h2></div>
      <p class="bs-intro">${T(
        "Khi một tài sản được bán ở phiên tax deed, người mua được ghi là “3rd Party Bidder” (người mua bên thứ ba) hoặc “Cert Holder” (người giữ chứng chỉ thuế). Biểu đồ dưới đây so sánh 34 quận Florida có dữ liệu.",
        "When a property sells at a tax deed auction, the buyer is recorded as a “3rd Party Bidder” or the “Cert Holder”. The chart below compares the 34 Florida counties that have such data.")}</p>
      <div class="bs-defs">
        <div><span class="bs-swatch bs-swatch-3"></span><strong>${T("Người mua bên thứ ba (3rd Party Bidder)", "3rd-party bidder")}</strong><br>${T("nhà đầu tư bên ngoài đã trả giá cao hơn giá của người giữ chứng chỉ thuế.", "an outside investor who outbid the tax certificate holder.")}</div>
        <div><span class="bs-swatch bs-swatch-c"></span><strong>${T("Người giữ chứng chỉ (Cert Holder)", "Cert Holder")}</strong><br>${T("người mua được ghi là người giữ chứng chỉ thuế, thường là khi không ai trả giá cao hơn giá khởi điểm.", "the buyer is recorded as the certificate holder, which usually means nobody outbid the opening bid.")}</div>
      </div>
      <div class="bs-controls">
        <div class="bs-seg" role="group" aria-label="${T("Sắp xếp theo", "Sort by")}">
          <span class="bs-seg-label">${T("Sắp xếp:", "Sort:")}</span>
          <button type="button" data-sort="count" aria-pressed="true">${T("Số lần bên thứ ba thắng", "3rd-party wins (count)")}</button>
          <button type="button" data-sort="pct" aria-pressed="false">${T("Tỷ lệ bên thứ ba thắng (%)", "3rd-party share (%)")}</button>
        </div>
        <label class="bs-min">${T("Số phiên ghi nhận tối thiểu", "Minimum recorded sales")}: <input type="number" id="bs-min" min="1" step="1" value="1" inputmode="numeric"></label>
      </div>
      <div class="bs-tablewrap"><table class="bs-table">
        <thead><tr>
          <th scope="col" class="bs-rank">#</th>
          <th scope="col">${T("Quận", "County")}</th>
          <th scope="col" class="bs-graph"><span class="bs-legend"><i class="bs-swatch bs-swatch-3"></i>${T("Bên thứ ba", "3rd party")} <i class="bs-swatch bs-swatch-c"></i>${T("Người giữ CC", "Cert holder")}</span></th>
          <th scope="col" class="bs-num"><span class="bs-hd-long">${T("Bên thứ ba thắng", "3rd-party wins")}</span><span class="bs-hd-short">${T("Bên thứ ba", "3rd party")}</span></th>
          <th scope="col" class="bs-num"><span class="bs-hd-long">${T("Người giữ CC thắng", "Cert holder wins")}</span><span class="bs-hd-short">${T("Giữ CC", "Cert holder")}</span></th>
          <th scope="col" class="bs-num">%</th>
        </tr></thead>
        <tbody id="bs-body"></tbody>
      </table></div>
      <p class="bs-sum muted" id="bs-sum"></p>
      <p class="bs-caveat">${T(
        `Lưu ý: chỉ tính các phiên đã bán có ghi loại người mua trong <strong>bộ dữ liệu hiện tại của chúng tôi</strong> (${n(t.known)} trên ${n(t.sold)} phiên đã bán, gồm ${n(t.counties)} quận; ngày bán từ ${fmtDate(doc.sale_date_min)} đến ${fmtDate(doc.sale_date_max)}). Đây <strong>không phải lịch sử đầy đủ</strong> của từng quận. Cập nhật dữ liệu: ${fmtDate(doc.as_of)}. Tỷ lệ % của các quận có ít phiên (1–5) chưa đáng tin cậy: hãy dùng ô “Số phiên ghi nhận tối thiểu” để lọc.`,
        `Note: counts cover only the sold sales with a recorded buyer type in <strong>our current dataset</strong> (${n(t.known)} of ${n(t.sold)} sold sales, from ${n(t.counties)} counties; sale dates ${fmtDate(doc.sale_date_min)} to ${fmtDate(doc.sale_date_max)}). This is <strong>not complete county history</strong>. Data as of ${fmtDate(doc.as_of)}. Percentages for counties with few sales (1–5) are unreliable: use the “Minimum recorded sales” box to filter them out.`)}</p>`;
    let mode = "count";
    const render = () => {
      const min = Math.max(1, Number(document.getElementById("bs-min").value) || 1);
      const list = sorted(all, mode, min);
      document.getElementById("bs-body").innerHTML = list.length ? rowsHTML(list, mode) : `<tr><td colspan="6" class="muted">${T("Không có quận nào đáp ứng ngưỡng này.", "No county meets this threshold.")}</td></tr>`;
      const oursList = list.filter((c) => c.in_site);
      document.getElementById("bs-sum").textContent = T(
        `${list.length} quận được hiển thị${mode === "pct" ? ", xếp theo tỷ lệ %" : ", xếp theo số lần thắng"}. Khu vực của chúng tôi (viền vàng): ` + oursList.map((c) => `${ours(c)} ${c.third_party}/${c.known} (${pct(c.third_party_pct)})`).join(", ") + ".",
        `${list.length} counties shown, ${mode === "pct" ? "ranked by %" : "ranked by count"}. Our areas (gold highlight): ` + oursList.map((c) => `${ours(c)} ${c.third_party}/${c.known} (${pct(c.third_party_pct)})`).join(", ") + ".");
    };
    root.querySelectorAll(".bs-seg button").forEach((b) => b.addEventListener("click", () => {
      mode = b.dataset.sort;
      root.querySelectorAll(".bs-seg button").forEach((x) => x.setAttribute("aria-pressed", x === b ? "true" : "false"));
      render();
    }));
    document.getElementById("bs-min").addEventListener("input", render);
    render();
    sec.hidden = false;
    if (location.hash === "#bs-section") sec.scrollIntoView();
  }

  function renderHome(doc) {
    const sec = document.getElementById("bs-home-section"), box = document.getElementById("bs-home");
    if (!sec || !box) return;
    const list = sorted(doc.counties || [], "count", 1).slice(0, 5);
    if (!list.length) return;
    const maxT = Math.max(1, ...list.map((c) => c.third_party + c.cert_holder));
    box.innerHTML = `<ol class="bs-teaser">${list.map((c, i) => `<li class="${c.in_site ? "bs-ours" : ""}">
        <span class="bs-rank">${i + 1}</span><span class="bs-cname">${esc(ours(c))}</span>
        ${bar(c, maxT)}
        <span class="bs-tval"><strong>${n(c.third_party)}</strong> <span class="muted">${pct(c.third_party_pct)}</span></span>
      </li>`).join("")}</ol>
      <p class="muted bs-teaser-note">${T(`Top 5 trên ${n((doc.totals || {}).counties)} quận có dữ liệu, dựa trên các phiên có ghi loại người mua trong bộ dữ liệu hiện tại (cập nhật ${fmtDate(doc.as_of)}). `, `Top 5 of ${n((doc.totals || {}).counties)} counties with data, based on sales with a recorded buyer type in our current dataset (as of ${fmtDate(doc.as_of)}). `)}<a href="ket-qua.html#bs-section">${T("Xem toàn bộ và giải thích", "See the full ranking and explanation")}</a></p>`;
    sec.hidden = false;
  }

  document.addEventListener("DOMContentLoaded", async () => {
    if (!document.getElementById("bs-root") && !document.getElementById("bs-home")) return;
    // Home is public: the teaser is members-only, so skip it for signed-out visitors.
    if (B.isPublicPage && B.isPublicPage() && !(await B.getSession())) return;
    try {
      const doc = await B.fetchJson("data/buyer_stats.json");
      renderSection(doc);
      renderHome(doc);
    } catch (_) { /* section stays hidden */ }
  });
})();
