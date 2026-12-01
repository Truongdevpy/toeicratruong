import html
import os
import logging
from security import mask_email
from services.email_service import send_email
from public_urls import frontend_url

logger = logging.getLogger("email_service")

def send_password_reset_otp_email(to_email: str, otp_code: str, user_name: str = "", reset_url: str = "") -> bool:
    """
    Sends an OTP email for password reset via SMTP if configured.
    Falls back to console log in development environment.
    """
    display_name = user_name.strip() if user_name else "bạn"
    safe_display_name_html = html.escape(display_name)
    masked_to = mask_email(to_email)
    website = html.escape(frontend_url(), quote=True)

    env_name = (os.getenv("ENVIRONMENT") or "development").strip().lower()
    if env_name not in ("production", "prod", "staging"):
        logger.info("[PASSWORD_RESET_OTP] Email: %s | OTP generated (non-prod)", masked_to)
        masked_otp = f"{otp_code[:2]}****" if len(otp_code) >= 2 else "******"
        logger.info("[EMAIL OTP] To: %s | Masked OTP: %s (expires in 15m)", masked_to, masked_otp)
    try:
        text_content = f"""Xin chào {display_name},

Chúng tôi nhận được yêu cầu đặt lại mật khẩu cho tài khoản {to_email} trên nền tảng TOEIC Ra Trường AI.

Mã xác thực OTP của bạn là: {otp_code}

Mã và liên kết có hiệu lực trong vòng 15 phút. Vui lòng giữ riêng thông tin xác thực này.
{f'Liên kết đặt lại mật khẩu: {reset_url}' if reset_url else ''}

Nếu bạn không yêu cầu đặt lại mật khẩu, vui lòng bỏ qua email này.

Trân trọng,
Đội ngũ TOEIC Ra Trường AI
"""

        html_content = f"""<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Mã xác thực đặt lại mật khẩu</title>
</head>
<body style="margin: 0; padding: 0; background-color: #f8fafc; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #1e293b;">
  <table width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: #f8fafc; padding: 40px 20px;">
    <tr>
      <td align="center">
        <table width="100%" border="0" cellspacing="0" cellpadding="0" style="max-width: 540px; background-color: #ffffff; border-radius: 24px; overflow: hidden; box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.05), 0 8px 10px -6px rgba(0, 0, 0, 0.01); border: 1px solid #e2e8f0;">
          <!-- Header -->
          <tr>
            <td style="padding: 32px 32px 24px 32px; background: linear-gradient(135deg, #eff6ff 0%, #e0e7ff 100%); text-align: center; border-bottom: 1px solid #e2e8f0;">
              <h1 style="margin: 0; font-size: 24px; font-weight: 800; color: #1d4ed8; letter-spacing: -0.5px;">
                🎓 TOEIC Ra Trường <span style="display: inline-block; background-color: #2563eb; color: #ffffff; font-size: 11px; padding: 2px 8px; border-radius: 6px; font-weight: 700; vertical-align: middle;">AI</span>
              </h1>
              <p style="margin: 6px 0 0 0; font-size: 13px; color: #475569;">Nền tảng luyện thi thích ứng & Gia sư AI cá nhân hóa</p>
            </td>
          </tr>
          <!-- Body -->
          <tr>
            <td style="padding: 32px;">
              <h2 style="margin: 0 0 16px 0; font-size: 18px; font-weight: 700; color: #0f172a;">Xác thực đặt lại mật khẩu</h2>
              <p style="margin: 0 0 16px 0; font-size: 14px; line-height: 1.6; color: #334155;">
                Xin chào <strong>{safe_display_name_html}</strong>,
              </p>
              <p style="margin: 0 0 24px 0; font-size: 14px; line-height: 1.6; color: #334155;">
                Chúng tôi nhận được yêu cầu đặt lại mật khẩu cho tài khoản của bạn. Vui lòng sử dụng mã xác thực OTP dưới đây để hoàn tất:
              </p>
              
              <!-- OTP Box -->
              <div style="background-color: #f1f5f9; border: 2px dashed #cbd5e1; border-radius: 16px; padding: 20px; text-align: center; margin-bottom: 24px;">
                <div style="font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: 1.5px; color: #64748b; margin-bottom: 8px;">Mã OTP xác thực</div>
                <div style="font-size: 36px; font-weight: 900; letter-spacing: 8px; color: #1e40af; font-family: monospace;">{otp_code}</div>
                <div style="font-size: 12px; color: #e11d48; margin-top: 8px; font-weight: 600;">Mã có hiệu lực trong 15 phút</div>
                {f'<p><a href="{html.escape(reset_url, quote=True)}">Đặt lại mật khẩu</a></p>' if reset_url else ''}
              </div>

              <div style="background-color: #fff1f2; border-left: 4px solid #f43f5e; padding: 12px 16px; border-radius: 8px; margin-bottom: 24px;">
                <p style="margin: 0; font-size: 12px; line-height: 1.5; color: #9f1239;">
                  ⚠️ <strong>Lưu ý bảo mật:</strong> Tuyệt đối không chia sẻ mã này cho bất kỳ ai. Đội ngũ TOEIC Ra Trường không bao giờ chủ động gọi điện yêu cầu cung cấp OTP của bạn.
                </p>
              </div>

              <p style="margin: 0; font-size: 13px; line-height: 1.5; color: #64748b;">
                Nếu bạn không thực hiện yêu cầu này, có thể ai đó đã nhập nhầm email. Tài khoản của bạn vẫn an toàn và bạn có thể yên tâm bỏ qua email này.
              </p>
            </td>
          </tr>
          <!-- Footer -->
          <tr>
            <td style="padding: 24px 32px; background-color: #f8fafc; border-top: 1px solid #e2e8f0; text-align: center;">
              <p style="margin: 0; font-size: 12px; color: #94a3b8; line-height: 1.5;">
                Email này được gửi tự động từ hệ thống TOEIC Ra Trường AI.<br>
                Website: <a href="{website}" style="color: #2563eb; text-decoration: none;">{website}</a>
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
"""
        sent = send_email(to_email, "Mã xác thực đặt lại mật khẩu - TOEIC Ra Trường AI", text_content,
                          html=html_content, dev_reset_url=reset_url)
        if sent:
            logger.info("[PASSWORD_RESET_OTP] Password reset OTP sent")
        return sent
    except Exception as e:
        logger.error("Password reset email to %s failed: %s", masked_to, type(e).__name__)
        return False
