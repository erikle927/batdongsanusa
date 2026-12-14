"""One-line Disclaimer & Terms reminder for every outgoing email (alerts, newsletter, weekly digest).

Final wording v1.0 (effective 2026-12-13). Import from any email template/script:
    from disclaimer_text import reminder_md, reminder_html, reminder_text
The site's own version number lives in js/app.js (DISCLAIMER_VERSION); the email line does not need it.
"""
SITE = "https://batdongsanusa.com"
URL = f"{SITE}/dieu-khoan.html"
VI = "Thông tin chỉ để tham khảo và có thể không chính xác. Hãy tự kiểm tra với quận và hỏi ý kiến chuyên gia trước khi đặt giá."
EN = "For information only; details may be wrong or out of date. Verify with the county and consult a professional before you bid."
LINK_VI, LINK_EN = "Điều khoản", "Terms"


def reminder_text():
    return f"{VI} {LINK_VI}: {URL}\n{EN} {LINK_EN}: {URL}"


def reminder_md():
    return f"{VI} [{LINK_VI}]({URL})  \n*{EN} [{LINK_EN}]({URL})*"


def reminder_html(style="font-size:12px;color:#5b6475"):
    return (f'<p style="margin:10px 0 0;{style}">{VI} <a style="color:#5b6475" href="{URL}">{LINK_VI}</a><br>'
            f'<em>{EN} <a style="color:#5b6475" href="{URL}">{LINK_EN}</a></em></p>')
