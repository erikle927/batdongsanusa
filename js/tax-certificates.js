/* Tax certificates page (chung-chi-thue.html): guide + 2027 sale info per county + county-held certificate list.
   Data: data/tax_certificates.json (built by scripts/build_tax_certificates.py). Uses window.BDS from app.js. */
(function () {
  "use strict";
  const B = window.BDS;
  if (!B) return;
  const { T, escapeHtml: esc } = B;
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const PAGE = 24;
  const LEG = (sec) => `https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0100-0199/0197/Sections/0197.${sec}.html`;
  const fl = (sec, label) => `<a href="${LEG(sec)}" target="_blank" rel="noopener">§${label || "197." + sec}</a>`;
  const ext = (url, label) => `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${label}</a>`;

  const money = (n) => (n == null ? "—" : "$" + Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  const money0 = (n) => (n == null ? "—" : "$" + Number(n).toLocaleString("en-US", { maximumFractionDigits: 0 }));
  const fmtDate = (iso) => {
    if (!iso) return "";
    const [y, m, d] = iso.split("-").map(Number);
    return T(`${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}/${y}`, new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }));
  };
  const L = (o) => (B.EN ? o.en : o.vi);

  /* ------------------------------------------------------------------ guide */
  function keyFacts() {
    const k = (big, label, sec) => `<div class="tc-fact"><div class="tc-fact-big">${big}</div><div class="tc-fact-label">${label}</div><div class="tc-fact-src">${sec}</div></div>`;
    return `<div class="tc-facts">
      ${k("18%", T("Lãi suất tối đa mỗi năm", "Maximum interest per year"), fl("172", "197.172(2)"))}
      ${k("0,25%".replace(",", B.EN ? "." : ","), T("Bước hạ lãi suất khi đấu giá", "Bid-down step at the sale"), fl("432", "197.432(6)"))}
      ${k("5%", T("Lãi tối thiểu khi được chuộc (trừ khi trúng 0%)", "Minimum return when redeemed (unless bid at 0%)"), fl("472", "197.472(2)"))}
      ${k(T("2 năm", "2 years"), T("Chờ trước khi nộp đơn tax deed", "Wait before applying for a tax deed"), fl("502", "197.502(1)"))}
      ${k(T("7 năm", "7 years"), T("Chứng chỉ hết hạn và bị hủy", "Certificate expires and is cancelled"), fl("482", "197.482"))}
    </div>`;
  }

  function guideHTML() {
    return `
    <div class="tc-warn"><strong>${T("Lưu ý:", "Note:")}</strong> ${T(
      "Đây là thông tin giáo dục, không phải lời khuyên pháp lý, thuế hay đầu tư. Chứng chỉ thuế có rủi ro mất vốn. Mọi số liệu dưới đây được đối chiếu với Florida Statutes chương 197 và trang chính thức của Tax Collector từng quận (ngày kiểm tra 10/12/2026); luôn xác nhận lại với văn phòng quận trước khi mua.",
      "This is educational information, not legal, tax or investment advice. Tax certificates can lose money. Every figure below was checked against Florida Statutes chapter 197 and each county Tax Collector's official page (checked Dec 10, 2026); always confirm with the county office before buying.")}
      <a href="disclaimer.html">${T("Miễn trừ trách nhiệm", "Disclaimer")}</a></div>
    ${keyFacts()}

    <nav class="tc-toc" aria-label="${T("Mục lục", "Contents")}">
      <a href="#tc-what">${T("Là gì?", "What is it?")}</a>
      <a href="#tc-year">${T("Một năm của chứng chỉ", "The yearly cycle")}</a>
      <a href="#tc-bid">${T("Đấu giá hạ lãi suất", "Bid-down auction")}</a>
      <a href="#tc-min">${T("Lãi tối thiểu 5%", "5% minimum")}</a>
      <a href="#tc-deed">${T("2 năm & tax deed", "2 years & tax deed")}</a>
      <a href="#tc-expire">${T("Hết hạn 7 năm", "7-year expiry")}</a>
      <a href="#tc-held">${T("Do quận giữ", "County-held")}</a>
      <a href="#tc-risk">${T("Rủi ro", "Risks")}</a>
      <a href="#tc-auction">${T("Liên hệ với đấu giá tax deed", "Link to tax deed auctions")}</a>
      <a href="#tc-counties">${T("Lịch 2027 theo quận", "2027 by county")}</a>
      <a href="#tc-list">${T("Chứng chỉ đang bán", "Certificates for sale")}</a>
    </nav>

    <section class="tc-sec" id="tc-what">
      <h2>${T("1. Chứng chỉ thuế là gì?", "1. What is a tax certificate?")}</h2>
      <p>${T(
        `Thuế bất động sản Florida trở thành <strong>quá hạn (delinquent) từ ngày 1/4</strong> nếu chủ nhà chưa đóng. Tax Collector của quận sau đó bán một <strong>chứng chỉ thuế (tax certificate)</strong> cho nhà đầu tư trả thay khoản thuế đó. Về bản chất đây là một <strong>quyền thế chấp ưu tiên (first lien)</strong> trên bất động sản, trả lãi cho bạn khi chủ nhà chuộc lại (redeem).`,
        `Florida property taxes become <strong>delinquent on April 1</strong> if the owner has not paid. The county Tax Collector then sells a <strong>tax certificate</strong> to an investor who pays the tax. In substance it is a <strong>first lien</strong> on the property that pays you interest when the owner redeems.`)}</p>
      <p>${T(
        `<strong>Bạn không mua ngôi nhà.</strong> Chứng chỉ không cho quyền sở hữu, quyền vào hay sử dụng tài sản (Tax Collector Pasco và Hillsborough nói rõ điều này), và lien chỉ được thi hành theo đúng quy trình của chương 197 (${fl("432", "197.432(2)")}). Chỉ khi chủ nhà không chuộc và bạn nộp đơn tax deed sau 2 năm thì mới có thể dẫn tới đấu giá tài sản (xem mục 5).`,
        `<strong>You are not buying the house.</strong> A certificate gives no ownership, no right to enter or use the property (the Pasco and Hillsborough Tax Collectors say so explicitly), and the lien can only be enforced the way chapter 197 prescribes (${fl("432", "197.432(2)")}). Only if the owner never redeems and you apply for a tax deed after 2 years can it lead to an auction of the property (see section 5).`)}</p>
    </section>

    <section class="tc-sec" id="tc-year">
      <h2>${T("2. Một năm của chứng chỉ thuế", "2. The yearly cycle")}</h2>
      <ol class="tc-steps">
        <li><strong>${T("Ngày 1/4", "April 1")}</strong> — ${T(`thuế quá hạn; cộng lãi tối thiểu 3% (${fl("172", "197.172(1)")}).`, `taxes become delinquent; a 3% minimum interest charge is added (${fl("172", "197.172(1)")}).`)}</li>
        <li><strong>${T("Cuối tháng 5 – tối đa ngày 1/6", "Late May – by June 1")}</strong> — ${T(`Tax Collector quảng cáo danh sách 3 tuần liên tiếp rồi bán chứng chỉ, <em>trước hoặc đến ngày 1/6 (hoặc ngày thứ 60 sau ngày quá hạn, tùy ngày nào muộn hơn)</em> (${fl("402", "197.402(3)")}). Các quận bán online trên LienHub (xem mục lịch 2027).`, `the Tax Collector advertises the list once a week for 3 weeks, then sells certificates <em>on or before June 1 (or the 60th day after delinquency, whichever is later)</em> (${fl("402", "197.402(3)")}). Counties sell online, mostly on LienHub (see the 2027 schedule below).`)}</li>
        <li><strong>${T("Giá chứng chỉ (face amount)", "Certificate price (face amount)")}</strong> — ${T(`thuế quá hạn + lãi + <strong>hoa hồng 5%</strong> của Tax Collector + phí quảng cáo và chi phí bán (${fl("432", "197.432(12)")}; trang Hillsborough). Phải thanh toán trong 48 giờ sau khi có thông báo (${fl("432", "197.432(7)")}).`, `delinquent tax + interest + the Tax Collector's <strong>5% commission</strong> + advertising and sale costs (${fl("432", "197.432(12)")}; Hillsborough's page). Payment is due within 48 hours of the notice (${fl("432", "197.432(7)")}).`)}</li>
        <li><strong>${T("Chủ nhà chuộc lại", "Owner redeems")}</strong> — ${T(`bất cứ lúc nào trước khi tax deed được thanh toán đủ, bằng face amount + lãi + phí (${fl("472", "197.472(1)")}). Quận trả cho bạn trong 15 ngày làm việc (${fl("472", "197.472(5)")}). Đây là kết cục thường gặp nhất.`, `at any time until a tax deed is paid for in full, paying the face amount + interest + fees (${fl("472", "197.472(1)")}). The county pays you within 15 business days (${fl("472", "197.472(5)")}). This is the most common outcome.`)}</li>
        <li><strong>${T("Sau 2 năm", "After 2 years")}</strong> — ${T("nếu chưa chuộc, bạn có thể nộp đơn tax deed (mục 5).", "if still unredeemed you may apply for a tax deed (section 5).")}</li>
        <li><strong>${T("Sau 7 năm", "After 7 years")}</strong> — ${T("chứng chỉ chưa dùng sẽ hết hạn (mục 6).", "an unused certificate expires (section 6).")}</li>
      </ol>
    </section>

    <section class="tc-sec" id="tc-bid">
      <h2>${T("3. Đấu giá hạ lãi suất từ 18%", "3. Bidding the interest rate down from 18%")}</h2>
      <p>${T(
        `Chứng chỉ được bán theo kiểu <strong>đấu giá ngược</strong>: lãi suất bắt đầu ở <strong>tối đa 18%/năm</strong> (${fl("172", "197.172(2)")}), nhà đầu tư lần lượt chào lãi suất thấp hơn theo bước 0,25%, và chứng chỉ thuộc về người <strong>chịu nhận lãi suất thấp nhất</strong> (${fl("432", "197.432(6)")}). Nếu nhiều người cùng mức thấp nhất, Tax Collector chọn cách phân xử (ví dụ ai đặt trước hoặc bốc thăm ngẫu nhiên). Chứng chỉ không ai mua được chuyển cho quận ở mức lãi tối đa 18% (struck to the county).`,
        `Certificates sell in a <strong>reverse auction</strong>: the rate starts at the <strong>18%/year maximum</strong> (${fl("172", "197.172(2)")}), bidders offer lower and lower rates in ¼-percent steps, and the certificate goes to whoever <strong>accepts the lowest rate</strong> (${fl("432", "197.432(6)")}). If several bidders tie at the lowest rate, the Tax Collector decides how to pick (for example first bid received or a random draw). A certificate nobody buys is struck to the county at the 18% maximum.`)}</p>
      <p>${T(
        `<strong>18% là mức trần, không phải mức thường gặp.</strong> Ở đợt bán năm 2025 của Hillsborough, 16.898 chứng chỉ đã bán với lãi suất trung bình có trọng số chỉ <strong>2,46%</strong>, và 8.759 chứng chỉ (khoảng 52%) trúng ở mức thấp nhất 0,25% (${ext("https://www.hillstaxfl.gov/taxes/tax-certificate/sale-summary/", "Hillsborough Tax Collector – sale summary")}). Chứng chỉ trên nhà ở homestead có thuế dưới $250 không được bán đấu giá mà chuyển thẳng cho quận (${fl("432", "197.432(4)")}).`,
        `<strong>18% is a ceiling, not a typical result.</strong> In Hillsborough's 2025 sale, 16,898 certificates sold at a weighted-average rate of just <strong>2.46%</strong>, and 8,759 of them (about 52%) went at the 0.25% floor of the bidding (${ext("https://www.hillstaxfl.gov/taxes/tax-certificate/sale-summary/", "Hillsborough Tax Collector – sale summary")}). Certificates on homestead property with under $250 in taxes are not auctioned; they go straight to the county (${fl("432", "197.432(4)")}).`)}</p>
    </section>

    <section class="tc-sec" id="tc-min">
      <h2>${T("4. Quy tắc lãi tối thiểu 5%", "4. The 5% minimum return rule")}</h2>
      <p>${T(
        `Khi chứng chỉ được chuộc mà lãi tích lũy <strong>ít hơn 5% giá trị chứng chỉ</strong>, người chuộc phải trả mức tối thiểu <strong>5% trên face amount</strong>, tức là bạn nhận ít nhất 5% (${fl("472", "197.472(2)")}). Quy tắc này áp dụng cho mọi chứng chỉ, kể cả chứng chỉ do quận giữ, <strong>trừ chứng chỉ trúng ở mức lãi 0%</strong>. Lãi không được tính trong 60 ngày đầu sau ngày quá hạn, ngoại trừ khoản 3% lãi tối thiểu (${fl("172", "197.172(2)")}).`,
        `When a certificate is redeemed and the interest earned is <strong>less than 5% of its face value</strong>, the redeemer must pay a mandatory minimum of <strong>5% of the face amount</strong>, so you receive at least 5% (${fl("472", "197.472(2)")}). It applies to all certificates, including county-held ones, <strong>except certificates bid at 0%</strong>. No interest accrues during the first 60 days after delinquency, other than the 3% minimum charge (${fl("172", "197.172(2)")}).`)}</p>
      <p class="tc-example">${T(
        "Ví dụ minh họa: face amount $1.000, trúng ở 1%/năm, chủ nhà chuộc sau 2 tháng. Lãi theo tỷ lệ chỉ khoảng $1,67, nên mức tối thiểu 5% áp dụng và bạn nhận $50.",
        "Illustration: a $1,000 face amount bid at 1%/year, redeemed after 2 months. Pro-rata interest would be only about $1.67, so the 5% minimum applies and you receive $50.")}</p>
    </section>

    <section class="tc-sec" id="tc-deed">
      <h2>${T("5. Chờ 2 năm rồi mới nộp đơn tax deed", "5. The 2-year wait before applying for a tax deed")}</h2>
      <p>${T(
        `Người giữ chứng chỉ chỉ được nộp đơn xin tax deed khi <strong>đã qua 2 năm kể từ ngày 1/4 của năm phát hành</strong> và trước khi chứng chỉ bị hủy (${fl("502", "197.502(1)")}). Ví dụ chứng chỉ bán tháng 5/2027 đủ điều kiện từ 1/4/2029. Phí nộp đơn tối đa $75 (cộng phí dịch vụ online nếu có); bạn cũng phải trả luôn các chứng chỉ khác và thuế quá hạn còn lại trên thửa đất cùng chi phí đưa ra đấu giá (${fl("502", "197.502(2)")}).`,
        `A certificate holder may apply for a tax deed only after <strong>2 years have elapsed since April 1 of the year the certificate was issued</strong>, and before the certificate is cancelled (${fl("502", "197.502(1)")}). For example, a certificate sold in May 2027 becomes eligible on April 1, 2029. The application fee is up to $75 (plus an online-service fee where charged); you must also pay all other outstanding certificates and delinquent taxes on the parcel plus the costs to bring it to sale (${fl("502", "197.502(2)")}).`)}</p>
      <p>${T(
        `Trong 2 năm đầu, người giữ chứng chỉ <strong>không được liên lạc với chủ nhà</strong> để khuyến khích hay đòi trả tiền, nếu vi phạm có thể bị Tax Collector cấm tham gia đấu giá (${fl("432", "197.432(13)–(14)")}).`,
        `During those first 2 years the holder <strong>may not contact the owner</strong> to encourage or demand payment; violators can be barred from bidding by the Tax Collector (${fl("432", "197.432(13)–(14)")}).`)}</p>
      <p>${T(
        `Sau khi nộp đơn, Clerk of the Circuit Court tổ chức <strong>đấu giá công khai</strong>. Giá khởi điểm của người giữ chứng chỉ gồm tiền chuộc chứng chỉ, các chi phí, và lãi 1,5%/tháng; với nhà ở homestead còn cộng thêm một nửa giá trị thẩm định. Nếu không ai trả cao hơn, tài sản được bán cho chính người giữ chứng chỉ (${fl("542", "197.542(1)")}). Chủ nhà vẫn có thể chuộc cho tới khi tiền tax deed được trả đủ.`,
        `After the application, the Clerk of the Circuit Court holds a <strong>public auction</strong>. The certificate holder's bid is the redemption amount plus costs and 1.5% per month interest (homestead property adds one-half of the assessed value). If nobody bids higher, the property is struck off to the certificate holder (${fl("542", "197.542(1)")}). The owner can still redeem until the tax deed is paid in full.`)}</p>
    </section>

    <section class="tc-sec" id="tc-expire">
      <h2>${T("6. Hết hạn sau 7 năm", "6. Expiry after 7 years")}</h2>
      <p>${T(
        `<strong>7 năm</strong> sau ngày phát hành (ngày đầu tiên của đợt bán đã quảng cáo), nếu chưa nộp đơn tax deed và không có thủ tục hành chính hay pháp lý nào (kể cả phá sản) còn hiệu lực, chứng chỉ <strong>vô hiệu và bị hủy</strong> (${fl("482", "197.482")}), nghĩa là bạn mất khoản đầu tư. Quy định này không áp dụng cho chứng chỉ thanh toán hoãn (deferred payment).`,
        `<strong>Seven years</strong> after the issue date (the first day of the advertised sale), if no tax deed has been applied for and no other administrative or legal proceeding (including bankruptcy) exists of record, the certificate is <strong>null and void and cancelled</strong> (${fl("482", "197.482")}), so the investment is lost. It does not apply to deferred payment certificates.`)}</p>
    </section>

    <section class="tc-sec" id="tc-held">
      <h2>${T("7. Chứng chỉ do quận giữ (mua tại quầy / online)", "7. County-held certificates (over the counter)")}</h2>
      <p>${T(
        `Chứng chỉ không ai mua trong đợt bán sẽ do quận giữ (county-held). <strong>Bất kỳ ai cũng có thể mua bất cứ lúc nào</strong> sau khi chứng chỉ được phát hành và trước khi có đơn tax deed (${fl("4725", "197.4725(1)")}). Bạn trả face amount + lãi tích lũy <strong>1,5%/tháng</strong> (tính cả tháng dở) đến ngày mua + <strong>phí $6,25</strong> (${fl("4725", "197.4725(2)–(3)")}). Không có đấu giá, thường mua ở lãi suất tối đa 18% và theo thứ tự đến trước được trước.`,
        `Certificates that nobody buys at the sale become county-held. <strong>Anyone can buy one at any time</strong> after it is issued and before a tax deed application is made (${fl("4725", "197.4725(1)")}). You pay the face amount + accrued interest at <strong>1.5% per month</strong> (or fraction of a month) to the purchase date + a <strong>$6.25 fee</strong> (${fl("4725", "197.4725(2)–(3)")}). There is no auction; they typically carry the 18% maximum rate and are sold first come, first served.`)}</p>
      <p>${T(
        `<strong>Lưu ý quan trọng:</strong> ngày phát hành gốc vẫn dùng để tính mốc 2 năm và 7 năm (${fl("4725", "197.4725(6)")}). Chứng chỉ cũ do quận giữ có thể đã đủ điều kiện nộp đơn tax deed, hoặc sắp hết hạn. Mỗi quận có cách mua riêng, xem mục lịch theo quận và danh sách bên dưới.`,
        `<strong>Important:</strong> the original issue date still drives the 2-year and 7-year clocks (${fl("4725", "197.4725(6)")}). An older county-held certificate may already be eligible for a tax deed application, or close to expiring. Each county has its own purchase method; see the county section and the list below.`)}</p>
    </section>

    <section class="tc-sec" id="tc-risk">
      <h2>${T("8. Rủi ro cần biết", "8. Risks to know")}</h2>
      <ul class="tc-list">
        <li>${T("<strong>Không phải quyền sở hữu.</strong> Bạn không có quyền vào, sử dụng hay quản lý tài sản.", "<strong>No ownership.</strong> You get no right to enter, use or manage the property.")}</li>
        <li>${T("<strong>Không có bảo đảm.</strong> Tax Collector không bảo đảm giá trị hay tình trạng tài sản và mọi giao dịch đều là cuối cùng (all sales are final).", "<strong>No guarantees.</strong> The Tax Collector does not guarantee the value or condition of the property, and all sales are final.")}</li>
        <li>${T("<strong>Có thể mất vốn.</strong> Hết hạn 7 năm mà không dùng, hoặc tài sản giá trị quá thấp (đất nhỏ, đất không dùng được), nghĩa là có thể mất khoản đã trả.", "<strong>You can lose money.</strong> A certificate that expires unused after 7 years, or sits on a parcel worth little (tiny or unusable lots), can lose what you paid.")}</li>
        <li>${T("<strong>Lãi có thể rất thấp.</strong> Nếu trúng ở 0,25% và chủ nhà chuộc sớm, bạn chỉ nhận mức tối thiểu 5% (hoặc 0 nếu trúng 0%) và tiền nằm chờ.", "<strong>Returns can be low.</strong> If you win at 0.25% and the owner redeems quickly, you get only the 5% minimum (or nothing at a 0% bid), and your cash waits to be redeployed.")}</li>
        <li>${T("<strong>Thanh toán nhanh, tiền cọc có thể mất.</strong> Phải trả trong 48 giờ; không trả có thể mất tiền cọc (" + fl("432", "197.432(7)") + ").", "<strong>Fast payment, deposits at risk.</strong> Payment is due within 48 hours; failing to pay can forfeit your deposit (" + fl("432", "197.432(7)") + ").")}</li>
        <li>${T("<strong>Phá sản của chủ nhà</strong> có thể kéo dài thời hạn và làm chậm mọi thứ.", "<strong>An owner's bankruptcy</strong> can extend the timeline and slow everything down.")}</li>
        <li>${T("<strong>Thuế:</strong> lãi nhận được phải khai báo (các quận báo cho IRS bằng form 1099-INT). Hãy hỏi chuyên viên thuế của bạn.", "<strong>Taxes:</strong> interest earned is reportable (counties report it to the IRS on Form 1099-INT). Ask your own tax adviser.")}</li>
        <li>${T("<strong>Tax deed ≠ tiêu đề sạch tự động.</strong> Trước khi đi đến đấu giá tài sản, hãy tham khảo luật sư địa ốc ở Florida.", "<strong>A tax deed is not automatically a clean title.</strong> Before going down the auction route, consult a Florida real-estate attorney.")}</li>
      </ul>
    </section>

    <section class="tc-sec" id="tc-auction">
      <h2>${T("9. Liên hệ với đấu giá tax deed trên trang này", "9. How this relates to the tax deed auctions on this site")}</h2>
      <p>${T(
        `Chứng chỉ thuế là <strong>bước đầu tiên</strong>; đấu giá <strong>tax deed</strong> (mà trang này theo dõi) là bước cuối. Mỗi phiên tax deed bắt đầu từ một chứng chỉ chưa được chuộc: người giữ chứng chỉ nộp đơn sau 2 năm, rồi Clerk tổ chức đấu giá. Vì vậy: <strong>mua chứng chỉ = cho vay có thế chấp để nhận lãi (thường được chuộc)</strong>; <strong>đấu giá tax deed = mua chính bất động sản</strong> khi chủ nhà đã không chuộc. Hai con đường có rủi ro và quy trình khác nhau.`,
        `A tax certificate is the <strong>first step</strong>; the <strong>tax deed</strong> auction (which this site tracks) is the last. Every tax deed sale starts with an unredeemed certificate: the holder applies after 2 years, then the Clerk holds the auction. So: <strong>buying a certificate = a secured loan that earns interest (most are redeemed)</strong>; <strong>bidding at a tax deed auction = buying the property itself</strong> after the owner failed to redeem. The two paths carry different risks and processes.`)}</p>
      <p class="tc-actions"><a class="btn btn-navy" href="tai-san.html?status=upcoming">${T("Xem tài sản tax deed đang mở", "Browse open tax deed properties")}</a> <a class="btn btn-outline" href="lich.html">${T("Lịch đấu giá", "Auction calendar")}</a> <a class="btn btn-outline" href="giao-duc.html">${T("Hướng dẫn tax deed", "Tax deed guide")}</a></p>
    </section>`;
  }

  /* ------------------------------------------------------------ counties */
  function countyCards(doc) {
    const featured = doc.counties.filter((c) => c.featured !== false);
    const items = featured.map((c) => {
      const sale = c.sale_2027 || {};
      const s26 = c.sale_2026;
      const links = (c.links || []).map((l) => `<li>${ext(l.url, esc(L(l)))}${l.primary ? ` <span class="tc-pill">${T("chính thức", "official")}</span>` : ""}</li>`).join("");
      const hasList = c.list_status === "list";
      return `<article class="tc-county" id="tc-c-${esc(c.slug)}">
        <h3>${esc(c.name)} <span class="tc-badge ${hasList ? "tc-badge-ok" : "tc-badge-na"}">${hasList ? T(`${c.count} chứng chỉ công khai`, `${c.count} public listings`) : T("chỉ có liên kết", "links only")}</span></h3>
        <dl>
          <dt>${T("Bán chứng chỉ 2027", "2027 certificate sale")}</dt>
          <dd><strong>${esc(sale[B.EN ? "en" : "vi"] || "")}</strong> ${sale.source ? `<a class="tc-src" href="${esc(sale.source)}" target="_blank" rel="noopener noreferrer">${T("nguồn", "source")}</a>` : ""}</dd>
          ${s26 ? `<dt>${T("Đợt bán 2026", "2026 sale")}</dt><dd>${esc(B.EN ? s26.en : s26.vi)}</dd>` : ""}
          <dt>${T("Nền tảng", "Platform")}</dt>
          <dd>${esc(B.EN ? c.platform_en : c.platform_vi)}</dd>
          <dt>${T("Chứng chỉ do quận giữ", "County-held certificates")}</dt>
          <dd>${esc(B.EN ? c.county_held_en : c.county_held_vi)}</dd>
        </dl>
        <ul class="tc-links">${links}</ul>
        ${hasList ? `<p><a class="btn btn-outline btn-sm" href="?county=${esc(c.slug)}#tc-list">${T("Xem danh sách chứng chỉ", "See the certificate list")}</a></p>` : ""}
      </article>`;
    });
    const nHub = doc.counties.filter((c) => c.platform === "LienHub").length;
    const nUnk = doc.counties.filter((c) => !c.platform).length;
    const rows = doc.counties.map((c) => {
      const sale = c.sale_2027 || {};
      const s26 = c.sale_2026;
      const links = (c.links || []).map((l) => ext(l.url, esc(l.primary ? T("Tax Collector", "Tax Collector") : (/lienhub\.com/.test(l.url) ? "LienHub" : L(l))))).join(" · ");
      const plat = c.platform ? esc(c.platform === "LienHub" ? "LienHub" : (B.EN ? c.platform_en : c.platform_vi)) : `<span class="muted">${T("Chưa xác minh", "Not verified")}</span>`;
      return `<tr data-name="${esc(c.name.toLowerCase())}">
        <td data-label="${T("Quận", "County")}"><strong>${c.featured ? `<a href="#tc-c-${esc(c.slug)}">${esc(c.name)}</a>` : esc(c.name)}</strong>${c.count ? ` <span class="tc-pill">${T(c.count + " chứng chỉ", c.count + " certs")}</span>` : ""}</td>
        <td data-label="${T("Nền tảng", "Platform")}">${plat}</td>
        <td data-label="${T("Đợt đầu 2026", "2026 first batch")}">${s26 ? `${esc(fmtDate(s26.date))}${s26.format ? ` <span class="muted">(${esc(s26.format)})</span>` : ""}` : `<span class="muted">${T("không rõ", "unknown")}</span>`}</td>
        <td data-label="${T("Ngày 2027", "2027 date")}">${sale.date ? `<strong>${esc(fmtDate(sale.date))}</strong>` : `<span class="muted">${T("chưa công bố", "not announced")}</span>`}</td>
        <td class="tc-tlinks" data-label="${T("Liên kết", "Links")}">${links}</td>
      </tr>`;
    }).join("");
    return `<section class="tc-sec" id="tc-counties">
      <h2>${T("10. Lịch bán 2027, nền tảng và liên kết theo quận", "10. 2027 sale dates, platforms and links by county")}</h2>
      <p class="muted">${T("Thông tin lấy từ trang chính thức của từng Tax Collector và các trang LienHub của quận (kiểm tra 10/12/2026). Ngày cụ thể thường chỉ được công bố gần ngày bán; hãy theo dõi", "Taken from each Tax Collector's official pages and the counties' LienHub pages (checked Dec 10, 2026). Exact days are usually published close to the sale; watch the")} ${ext(((doc.general_links || [])[0] || {}).url || "https://lienhub.com/doc/certsales/schedule", T("lịch bán của LienHub", "LienHub sale schedule"))}.</p>
      <h3>${T("5 quận được nghiên cứu chi tiết", "5 counties researched in detail")}</h3>
      <div class="tc-county-grid">${items.join("")}</div>
      <h3 id="tc-all">${T(`Tất cả ${doc.counties.length} quận Florida`, `All ${doc.counties.length} Florida counties`)}</h3>
      <p class="muted">${T(
        `${nHub} quận bán trên LienHub (theo danh sách quận và lịch bán 2026 của LienHub). Pinellas dùng RealTaxLien/RealAuction theo Tax Collector. ${nUnk} quận còn lại: chúng tôi chưa xác minh được nền tảng, hãy hỏi Tax Collector của quận. Ngày 2027 chỉ ghi khi quận đã công bố; theo luật Florida (197.432) đợt bán bắt đầu trước hoặc vào ngày 1/6.`,
        `${nHub} counties sell on LienHub (per LienHub's county list and 2026 sale schedule). Pinellas uses RealTaxLien/RealAuction per its Tax Collector. For the other ${nUnk} counties we could not verify the platform: ask the county's Tax Collector. A 2027 date is shown only where the county has published it; under Florida law (197.432) the sale starts on or before June 1.`)}</p>
      <div class="filters filters-simple"><div><label for="tc-csearch">${T("Tìm quận", "Find a county")}</label><input type="search" id="tc-csearch" placeholder="${T("vd. Lee, Polk…", "e.g. Lee, Polk…")}" autocomplete="off"></div></div>
      <div class="table-wrap tc-table-wrap"><table class="data stack tc-table">
        <thead><tr><th>${T("Quận", "County")}</th><th>${T("Nền tảng", "Platform")}</th><th>${T("Đợt đầu 2026", "2026 first batch")}</th><th>${T("Ngày 2027", "2027 date")}</th><th>${T("Liên kết", "Links")}</th></tr></thead>
        <tbody id="tc-ctable">${rows}</tbody>
      </table></div>
    </section>`;
  }

  function wireCountySearch() {
    const inp = $("#tc-csearch");
    if (!inp) return;
    inp.addEventListener("input", () => {
      const q = inp.value.trim().toLowerCase();
      document.querySelectorAll("#tc-ctable tr").forEach((tr) => { tr.hidden = q && !tr.dataset.name.includes(q); });
    });
  }

  /* ---------------------------------------------------------- listings */
  function eligibleDate(c) { return `${c.cert_year + 2}-04-01`; }
  function certCard(c, today) {
    const elig = eligibleDate(c);
    const eligible = elig <= today;
    const expSoon = c.expires_year - new Date().getFullYear() <= 1;
    const badges = [];
    badges.push(eligible
      ? `<span class="tc-flag tc-flag-info">${T("Đủ 2 năm: có thể nộp đơn tax deed", "2 years passed: tax deed application possible")}</span>`
      : `<span class="tc-flag">${T("Đơn tax deed từ " + fmtDate(elig), "Tax deed application from " + fmtDate(elig))}</span>`);
    if (expSoon) badges.push(`<span class="tc-flag tc-flag-warn">${T("Sắp hết hạn 7 năm (~" + c.expires_year + ")", "Nears 7-year expiry (~" + c.expires_year + ")")}</span>`);
    const addr = c.address || T("Chưa có địa chỉ trong hồ sơ thẩm định", "No street address on the appraiser record");
    const useLine = c.property_use ? `<div class="tc-use">${esc(c.property_use.replace(/^\d+\s*-\s*/, ""))}</div>` : "";
    const asOf = c.price_as_of ? fmtDate(c.price_as_of) : "";
    return `<article class="tc-cert">
      <header>
        <div class="tc-cert-top"><span class="tc-county-tag">${esc(c.county)}</span><span class="tc-certno">${T("Chứng chỉ", "Cert")} ${esc(c.cert_year)} · #${esc(c.cert_no)}</span></div>
        <div class="tc-addr">${esc(addr)}</div>${useLine}
        <div class="tc-parcel">${T("Mã thửa / tài khoản", "Parcel / account")}: <strong>${esc(c.parcel_id)}</strong></div>
      </header>
      <dl class="tc-stats">
        <div><dt>${T("Face amount", "Face amount")}</dt><dd>${money(c.face_amount)}</dd></div>
        <div><dt>${T("Giá mua tại " + asOf, "Purchase price on " + asOf)}</dt><dd>${money(c.purchase_price)}</dd></div>
        <div><dt>${T("Lãi suất", "Interest rate")}</dt><dd>${esc(c.interest_rate)}%/${T("năm", "yr")}</dd></div>
        <div><dt>${T("Năm thuế", "Tax year")}</dt><dd>${esc(c.tax_year)}</dd></div>
        <div><dt>${T("Giá trị thẩm định", "Assessed value")}</dt><dd>${money0(c.assessed_value)}</dd></div>
        <div><dt>${T("Lãi tích lũy / phí", "Accrued interest / fee")}</dt><dd>${money(c.accrued_interest)} / ${money(c.fee)}</dd></div>
      </dl>
      <div class="tc-flags">${badges.join("")}</div>
      <div class="tc-card-links">
        ${c.appraiser_url ? `<a class="btn btn-outline btn-sm" href="${esc(c.appraiser_url)}" target="_blank" rel="noopener noreferrer">${T("Sở thẩm định (Property Appraiser)", "Property Appraiser")}</a>` : ""}
        ${c.purchase_url ? `<a class="btn btn-navy btn-sm" href="${esc(c.purchase_url)}" target="_blank" rel="noopener noreferrer">${T("Trang mua chính thức", "Official purchase page")}</a>` : ""}
        ${c.source_url ? `<a class="tc-src" href="${esc(c.source_url)}" target="_blank" rel="noopener noreferrer">${T("Nguồn: danh sách của Tax Collector", "Source: Tax Collector's list")}</a>` : ""}
      </div>
    </article>`;
  }

  function noListCards(doc, slug) {
    const rows = doc.counties.filter((c) => c.list_status !== "list" && (slug ? c.slug === slug : c.featured !== false));
    if (!rows.length) return "";
    return `<div class="tc-nolist">
      <h3>${T("Quận chưa có danh sách công khai", "Counties with no public list")}</h3>
      <p class="muted">${T("Chúng tôi chỉ hiển thị dữ liệu công khai, không cần đăng nhập và không vượt qua kiểm tra bot. Các quận dưới đây chỉ công bố chứng chỉ trong nền tảng bán (LienHub / RealAuction), nên không có dữ liệu để hiển thị. Chúng tôi không tự tạo số liệu.", "We only show public data that needs no login and no bot-check bypass. The counties below publish their certificates only inside their sale platform (LienHub / RealAuction), so there is nothing to display. We never make up data.")}</p>
      <div class="tc-nolist-grid">${rows.map((c) => {
        const prim = (c.links || []).find((l) => l.primary) || (c.links || [])[0];
        const hub = (c.links || []).find((l) => /lienhub\.com\/county/.test(l.url));
        return `<div class="tc-nolist-card"><strong>${esc(c.name)}</strong>
          <p>${esc(B.EN ? c.list_note_en : c.list_note_vi)}</p>
          <p class="tc-card-links">${prim ? `<a class="btn btn-navy btn-sm" href="${esc(prim.url)}" target="_blank" rel="noopener noreferrer">${T("Trang chính thức của Tax Collector", "Official Tax Collector page")}</a>` : ""}${hub ? ` <a class="btn btn-outline btn-sm" href="${esc(hub.url)}" target="_blank" rel="noopener noreferrer">${esc(L(hub))}</a>` : ""}</p>
        </div>`;
      }).join("")}</div>
    </div>`;
  }

  function listSection(doc) {
    const all = doc.certificates || [];
    const withList = doc.counties.filter((c) => c.list_status === "list");
    const src = withList.map((c) => c.list_source && c.list_source.as_of ? `${c.name}: ${fmtDate(c.list_source.as_of)}` : c.name).join("; ");
    const head = `<section class="tc-sec" id="tc-list">
      <h2>${T("11. Chứng chỉ đang bán (do quận giữ)", "11. Certificates for sale (county-held)")}</h2>
      <p>${T(
        `Danh sách thật, lấy từ nguồn công khai chính thức. Hiện có <strong>${all.length}</strong> chứng chỉ do quận giữ ở <strong>${esc(withList.map((c) => c.name).join(", ")) || "—"}</strong> (danh sách PDF của Tax Collector, ngày ${esc(src.replace(/^[^:]*: /, ""))}). Các quận còn lại chưa có danh sách công khai (xem bên dưới). Đợt bán chung năm 2027 chưa mở: danh sách quảng cáo thường chỉ đăng khoảng tháng 5.`,
        `A real list from an official public source. There are currently <strong>${all.length}</strong> county-held certificates in <strong>${esc(withList.map((c) => c.name).join(", ")) || "—"}</strong> (the Tax Collector's PDF list, dated ${esc(src.replace(/^[^:]*: /, ""))}). The other counties have no public list (see below). The 2027 annual sale is not open yet: advertised lists usually appear around May.`)}</p>
      ${all.length ? (() => {
        const vac = all.filter((c) => /vacant/i.test(c.property_use || "")).length;
        const odd = all.filter((c) => /right-of-way|drain|river|lake|utility/i.test(c.property_use || "")).length;
        return `<p class="muted">${T(
          `Trong danh sách này, ${vac}/${all.length} chứng chỉ nằm trên đất trống và ${odd} nằm trên đường, kênh thoát nước, sông hồ hay đất tiện ích. Nhiều thửa có giá trị thẩm định chỉ vài trăm đô. Hãy mở trang Property Appraiser trước khi cân nhắc bất kỳ chứng chỉ nào.`,
          `In this list, ${vac} of ${all.length} certificates sit on vacant land and ${odd} on road rights-of-way, drainage canals, water or utility parcels. Many parcels have an assessed value of only a few hundred dollars. Open the Property Appraiser page before considering any certificate.`)}</p>`;
      })() : ""}
      <div class="tc-warn tc-warn-soft">${T(
        "Danh sách là ảnh chụp tại ngày ghi trên. Chứng chỉ có thể đã được bán, và giá mua tăng thêm 1,5% face amount mỗi tháng (" + fl("4725", "197.4725(2)") + "), nên giá thật hôm nay cao hơn. Luôn hỏi Tax Collector để xác nhận chứng chỉ còn không và số tiền chính xác trước khi chuyển tiền.",
        "The list is a snapshot at the date above. A certificate may already be sold, and the purchase price grows by 1.5% of the face amount every month (" + fl("4725", "197.4725(2)") + "), so today's price is higher. Always ask the Tax Collector to confirm availability and the exact amount before sending money.")}</div>
      <form id="tc-filters" class="filters filters-simple tc-filters">
        <div><label for="tc-county">${T("Khu vực", "Area")}</label><select id="tc-county" name="county"></select></div>
        <div><label for="tc-q">${T("Tìm", "Search")}</label><input id="tc-q" name="q" type="search" placeholder="${T("Mã thửa, địa chỉ, số chứng chỉ", "Parcel, address, cert no.")}" autocomplete="off"></div>
        <div><label for="tc-year-f">${T("Năm chứng chỉ", "Certificate year")}</label><select id="tc-year-f" name="year"></select></div>
        <div><label for="tc-use-f">${T("Loại đất (theo sở thẩm định)", "Property use (per appraiser)")}</label><select id="tc-use-f" name="use"></select></div>
        <div><label for="tc-min-f">${T("Face tối thiểu ($)", "Min face ($)")}</label><input id="tc-min-f" name="min" type="number" min="0" step="50" inputmode="numeric"></div>
        <div><label for="tc-max-f">${T("Face tối đa ($)", "Max face ($)")}</label><input id="tc-max-f" name="max" type="number" min="0" step="50" inputmode="numeric"></div>
        <div><label for="tc-sort">${T("Sắp xếp", "Sort")}</label><select id="tc-sort" name="sort">
          <option value="new">${T("Chứng chỉ mới nhất", "Newest certificate")}</option>
          <option value="old">${T("Chứng chỉ cũ nhất (sắp hết hạn)", "Oldest certificate (nearest expiry)")}</option>
          <option value="face-asc">${T("Face amount thấp nhất", "Lowest face amount")}</option>
          <option value="face-desc">${T("Face amount cao nhất", "Highest face amount")}</option>
          <option value="value-desc">${T("Giá trị thẩm định cao nhất", "Highest assessed value")}</option>
        </select></div>
      </form>
      <div class="toolbar"><div><strong id="tc-count"></strong></div></div>
      <div id="tc-items"></div>
      <div id="tc-nolist"></div>
    </section>`;
    return head;
  }

  function initList(doc) {
    const all = doc.certificates || [];
    const form = $("#tc-filters");
    if (!form) return;
    const today = new Date().toISOString().slice(0, 10);
    const counties = doc.counties.map((c) => ({ value: c.slug, label: `${c.name} (${c.count || 0})` }));
    B.fillSelect(form.elements.county, counties, T(`Tất cả khu vực (${all.length})`, `All areas (${all.length})`));
    const years = [...new Set(all.map((c) => c.cert_year))].sort((a, b) => b - a);
    B.fillSelect(form.elements.year, years.map((y) => ({ value: String(y), label: `${y} (${all.filter((c) => c.cert_year === y).length})` })), T("Tất cả năm", "All years"));
    const uses = [...new Set(all.map((c) => c.property_use).filter(Boolean))].sort();
    B.fillSelect(form.elements.use, uses.map((u) => ({ value: u, label: `${u.replace(/^\d+\s*-\s*/, "")} (${all.filter((c) => c.property_use === u).length})` })), T("Tất cả loại", "All types"));
    const params = new URLSearchParams(location.search);
    if (params.get("county") && counties.some((c) => c.value === params.get("county"))) form.elements.county.value = params.get("county");
    if (params.get("q")) form.elements.q.value = params.get("q");
    let page = 1;
    const render = () => {
      const f = form.elements;
      const q = f.q.value.trim().toLowerCase();
      const min = f.min.value === "" ? null : Number(f.min.value);
      const max = f.max.value === "" ? null : Number(f.max.value);
      let list = all.filter((c) => {
        if (f.county.value && c.county_slug !== f.county.value) return false;
        if (f.year.value && String(c.cert_year) !== f.year.value) return false;
        if (f.use.value && c.property_use !== f.use.value) return false;
        if (min != null && c.face_amount < min) return false;
        if (max != null && c.face_amount > max) return false;
        if (q) {
          const blob = [c.parcel_id, c.address, c.cert_year + "-" + c.cert_no, c.cert_no, c.property_use, c.county].join(" ").toLowerCase();
          if (!blob.includes(q)) return false;
        }
        return true;
      });
      const s = f.sort.value;
      list.sort((a, b) => {
        if (s === "old") return a.cert_year - b.cert_year || a.cert_no - b.cert_no;
        if (s === "face-asc") return a.face_amount - b.face_amount || a.cert_no - b.cert_no;
        if (s === "face-desc") return b.face_amount - a.face_amount || a.cert_no - b.cert_no;
        if (s === "value-desc") return (b.assessed_value || 0) - (a.assessed_value || 0) || a.cert_no - b.cert_no;
        return b.cert_year - a.cert_year || a.cert_no - b.cert_no;
      });
      const pages = Math.max(1, Math.ceil(list.length / PAGE));
      if (page > pages) page = pages;
      const slice = list.slice((page - 1) * PAGE, page * PAGE);
      $("#tc-count").textContent = T(`${list.length} chứng chỉ phù hợp`, `${list.length} matching ${list.length === 1 ? "certificate" : "certificates"}`);
      const out = $("#tc-items");
      if (!list.length) {
        const cc = doc.counties.find((c) => c.slug === f.county.value);
        out.innerHTML = `<div class="empty">${cc && cc.list_status !== "list" ? T("Quận này chưa có danh sách chứng chỉ công khai; xem ghi chú và liên kết chính thức bên dưới.", "This county has no public certificate list; see the note and official links below.") : T("Không có chứng chỉ phù hợp bộ lọc.", "No certificates match these filters.")}</div>`;
      } else {
        out.innerHTML = `<div class="tc-grid">${slice.map((c) => certCard(c, today)).join("")}</div>` + B.pagerHTML(page, pages, list.length);
        B.bindPager(out, (n) => { page = n; out.scrollIntoView({ block: "start" }); render(); });
      }
      const sel = f.county.value;
      $("#tc-nolist").innerHTML = noListCards(doc, sel && doc.counties.some((c) => c.slug === sel && c.list_status !== "list") ? sel : "");
    };
    form.addEventListener("input", () => { page = 1; render(); });
    form.addEventListener("change", () => { page = 1; render(); });
    form.addEventListener("submit", (e) => e.preventDefault());
    render();
  }

  function sourcesHTML(doc) {
    const st = [["172", "197.172 – Interest rate"], ["402", "197.402 – Advertisement and sale date"], ["432", "197.432 – Sale of tax certificates"], ["4725", "197.4725 – County-held certificates"], ["472", "197.472 – Redemption"], ["482", "197.482 – Expiration"], ["502", "197.502 – Tax deed application"], ["542", "197.542 – Sale at public auction"]];
    return `<section class="tc-sec tc-sources" id="tc-sources">
      <h2>${T("Nguồn", "Sources")}</h2>
      <ul class="tc-list">
        <li>${T("Florida Statutes chương 197 (bản 2026):", "Florida Statutes chapter 197 (2026):")} ${st.map(([s, l]) => `<a href="${LEG(s)}" target="_blank" rel="noopener">${l}</a>`).join(" · ")}</li>
        <li>${T("Trang chính thức: ", "Official pages: ")}${doc.counties.filter((c) => c.featured !== false).map((c) => { const p = (c.links || []).find((l) => l.primary); return p ? ext(p.url, esc(c.name + " Tax Collector")) : ""; }).filter(Boolean).join(" · ")}</li>
        <li>${T("Trang Tax Collector của cả 67 quận: danh bạ Local Officials của Florida DOR", "Tax Collector sites for all 67 counties: Florida DOR Local Officials directory")} (${ext("https://floridarevenue.com/property/pages/localofficials.aspx", "floridarevenue.com")})</li>
        <li>${ext("https://lienhub.com/doc/certsales/schedule", T("Lịch bán chứng chỉ của LienHub", "LienHub certificate sale schedules"))}</li>
        <li>${T("Dữ liệu danh sách cập nhật:", "List data updated:")} ${doc.generated_at ? esc(fmtDate(doc.generated_at.slice(0, 10))) : "—"}</li>
      </ul>
    </section>`;
  }

  async function init() {
    const root = $("#tc-root");
    if (!root) return;
    let doc = null;
    try { doc = await B.fetchJson("data/tax_certificates.json"); } catch (_) { doc = null; }
    const guide = guideHTML();
    if (!doc || !Array.isArray(doc.counties)) {
      root.innerHTML = guide + `<div class="empty">${T("Chưa tải được dữ liệu chứng chỉ. Vui lòng thử lại sau.", "Could not load the certificate data. Please try again later.")}</div>`;
      return;
    }
    root.innerHTML = guide + countyCards(doc) + listSection(doc) + sourcesHTML(doc);
    initList(doc);
    wireCountySearch();
    if (location.hash) { const el = document.getElementById(location.hash.slice(1)); if (el) el.scrollIntoView(); }
  }
  document.addEventListener("DOMContentLoaded", init);
})();
