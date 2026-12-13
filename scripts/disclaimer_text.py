"""One-line Disclaimer & Terms reminder for every outgoing email (alerts, newsletter, weekly digest).

PLACEHOLDER wording until the final text is approved. Import from any email template/script:
    from disclaimer_text import reminder_md, reminder_html, reminder_text
The site's own version number lives in js/app.js (DISCLAIMER_VERSION); the email line does not need it.
"""
SITE = "https://batdongsanusa.com"
URL = f"{SITE}/dieu-khoan.html"
VI = "[Văn bản tạm] Thông tin chỉ để tham khảo, không phải lời khuyên pháp lý, thuế hay đầu tư. Khi dùng Bất Động Sản USA, bạn đồng ý với"
EN = "[Placeholder] For reference only; not legal, tax or investment advice. By using Bất Động Sản USA you agree to the"
LINK_VI, LINK_EN = "Điều khoản sử dụng và Miễn trừ trách nhiệm", "Disclaimer and Terms of Use"


def reminder_text():
    return f"{VI} {LINK_VI} ({URL}).\n{EN} {LINK_EN} ({URL})."


def reminder_md():
    return f"{VI} [{LINK_VI}]({URL}).  \n*{EN} [{LINK_EN}]({URL}).*"


def reminder_html(style="font-size:12px;color:#5b6475"):
    return (f'<p style="margin:10px 0 0;{style}">{VI} <a style="color:#5b6475" href="{URL}">{LINK_VI}</a>.<br>'
            f'<em>{EN} <a style="color:#5b6475" href="{URL}">{LINK_EN}</a>.</em></p>')
