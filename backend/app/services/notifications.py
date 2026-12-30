import html
import logging
import os
import smtplib
from email.message import EmailMessage
from pathlib import Path
from typing import Dict, List, Optional

logger = logging.getLogger("fleetflow.notifications")

# Explicitly load backend/.env regardless of where Uvicorn/Celery is launched
try:
    from dotenv import load_dotenv

    _ENV_PATH = Path(__file__).resolve().parents[2] / ".env"
    if _ENV_PATH.exists():
        load_dotenv(dotenv_path=_ENV_PATH, override=False)
except ImportError:
    pass


def _is_admin_visible_role(target_role: Optional[str]) -> bool:
    """Matches alerts.py: Admin sees Administrator and broadcast (None/ALL) alerts."""
    if target_role is None:
        return True
    normalized = target_role.strip().lower()
    return normalized in {"", "all", "administrator"}


def _get_admin_notification_emails() -> List[str]:
    """Returns emails for active Administrator accounts with notify_email enabled."""
    db = None
    try:
        from app.core.database import SessionLocal
        from app.models.user import User, UserRole

        db = SessionLocal()
        admins = (
            db.query(User)
            .filter(User.role == UserRole.ADMIN, User.is_active.is_(True))
            .all()
        )
        emails: List[str] = []
        seen = set()
        for admin in admins:
            if not getattr(admin, "notify_email", True):
                continue
            clean = (admin.email or "").strip().lower()
            if clean and clean not in seen:
                seen.add(clean)
                emails.append(clean)
        return emails
    except Exception as exc:
        logger.warning("[ADMIN EMAIL LOOKUP FAILED] %s", exc)
        return []
    finally:
        if db is not None:
            db.close()


def _build_html_email(
    title: str,
    message: str,
    category: str,
    target_role: Optional[str],
    intended_recipient: str,
    redirected: bool,
) -> str:
    safe_title = html.escape(title)
    safe_message = html.escape(message)
    safe_category = html.escape(category.upper())
    safe_role = html.escape((target_role or "ALL").upper())
    safe_intended = html.escape(intended_recipient)

    redirect_note = ""
    if redirected:
        redirect_note = (
            f'<p style="margin:12px 0 0;font-size:12px;color:#64748b;">'
            f"Demo redirect active — intended recipient: <strong>{safe_intended}</strong>"
            f"</p>"
        )

    return f"""\
<!doctype html>
<html>
  <body style="margin:0;padding:20px;background:#f1f5f9;font-family:Segoe UI,Arial,sans-serif;color:#0f172a;">
    <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:14px;overflow:hidden;">
      <div style="background:linear-gradient(90deg,#0f172a,#1e1b4b,#0f766e);padding:18px 24px;color:#ffffff;">
        <div style="font-size:11px;font-weight:700;letter-spacing:1.5px;text-transform:uppercase;color:#5eead4;">
          FleetFlow Notification
        </div>
        <div style="font-size:18px;font-weight:700;margin-top:4px;">{safe_title}</div>
      </div>
      <div style="padding:20px 24px;">
        <div style="margin-bottom:14px;">
          <span style="display:inline-block;padding:3px 10px;border-radius:999px;background:#eef2ff;color:#4338ca;font-size:11px;font-weight:700;margin-right:6px;">
            {safe_category}
          </span>
          <span style="display:inline-block;padding:3px 10px;border-radius:999px;background:#f0fdfa;color:#0f766e;font-size:11px;font-weight:700;">
            ROLE: {safe_role}
          </span>
        </div>
        <p style="margin:0;font-size:14px;line-height:1.6;color:#334155;">{safe_message}</p>
        {redirect_note}
      </div>
      <div style="padding:12px 24px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:11px;color:#64748b;">
        Sent automatically by FleetFlow Logistics Cloud.
      </div>
    </div>
  </body>
</html>
"""


def send_email_notification(
    subject: str,
    body: str,
    to_email: Optional[str] = None,
    category: str = "System",
    target_role: Optional[str] = None,
) -> Dict[str, str]:
    """
    Sends an email via SMTP if SMTP_HOST / SMTP_USER / SMTP_PASSWORD are configured;
    otherwise logs the payload cleanly for local development.
    """
    smtp_host = (os.getenv("SMTP_HOST") or "").strip()
    smtp_port = int((os.getenv("SMTP_PORT") or "587").strip())
    smtp_user = (os.getenv("SMTP_USER") or "").strip()
    smtp_password = (os.getenv("SMTP_PASSWORD") or "").replace(" ", "").strip()
    from_email = (os.getenv("SMTP_FROM_EMAIL") or smtp_user or "noreply@fleetflow.in").strip()

    intended_recipient = (to_email or os.getenv("ALERT_DEFAULT_EMAIL") or "ops@fleetflow.in").strip()
    demo_redirect = (os.getenv("EMAIL_DEMO_REDIRECT") or "").strip()
    recipient = demo_redirect if demo_redirect else intended_recipient
    redirected = bool(demo_redirect and demo_redirect.lower() != intended_recipient.lower())

    if smtp_host and smtp_user and smtp_password:
        try:
            msg = EmailMessage()
            msg["Subject"] = subject
            msg["From"] = from_email
            msg["To"] = recipient

            plain_body = (
                f"{body}\n\n[Demo redirect — intended recipient: {intended_recipient}]"
                if redirected
                else body
            )
            msg.set_content(plain_body)
            msg.add_alternative(
                _build_html_email(
                    title=subject,
                    message=body,
                    category=category,
                    target_role=target_role,
                    intended_recipient=intended_recipient,
                    redirected=redirected,
                ),
                subtype="html",
            )

            if smtp_port == 465:
                with smtplib.SMTP_SSL(smtp_host, smtp_port, timeout=10) as server:
                    server.login(smtp_user, smtp_password)
                    server.send_message(msg)
            else:
                with smtplib.SMTP(smtp_host, smtp_port, timeout=10) as server:
                    server.ehlo()
                    server.starttls()
                    server.ehlo()
                    server.login(smtp_user, smtp_password)
                    server.send_message(msg)

            logger.info("[EMAIL SENT] To=%s | Intended=%s | Subject=%s", recipient, intended_recipient, subject)
            return {"channel": "email", "status": "sent", "target": recipient}
        except Exception as exc:
            logger.error("[EMAIL FAILED] To=%s | Error=%s", recipient, exc)
            return {"channel": "email", "status": "failed", "error": str(exc)}

    logger.info("[EMAIL LOGGED - DEV] To=%s | %s — %s", recipient, subject, body)
    return {"channel": "email", "status": "logged_dev", "target": recipient}


def send_sms_notification(
    message: str,
    to_phone: Optional[str] = None,
) -> Dict[str, str]:
    """
    Sends an SMS via Twilio if TWILIO_ACCOUNT_SID / TWILIO_AUTH_TOKEN / TWILIO_FROM_NUMBER
    are configured; otherwise logs the payload cleanly for local development.
    """
    account_sid = (os.getenv("TWILIO_ACCOUNT_SID") or "").strip()
    auth_token = (os.getenv("TWILIO_AUTH_TOKEN") or "").strip()
    from_phone = (os.getenv("TWILIO_FROM_NUMBER") or "").strip()
    recipient = (to_phone or os.getenv("ALERT_DEFAULT_PHONE") or "+910000000000").strip()

    if account_sid and auth_token and from_phone and recipient:
        try:
            # Imported lazily so twilio is only required in production
            from twilio.rest import Client  # type: ignore

            client = Client(account_sid, auth_token)
            sms = client.messages.create(
                body=message,
                from_=from_phone,
                to=recipient,
            )
            logger.info("[SMS SENT] SID=%s | To=%s", sms.sid, recipient)
            return {"channel": "sms", "status": "sent", "target": recipient}
        except Exception as exc:
            logger.error("[SMS FAILED] To=%s | Error=%s", recipient, exc)
            return {"channel": "sms", "status": "failed", "error": str(exc)}

    logger.info("[SMS LOGGED - DEV] To=%s | %s", recipient, message)
    return {"channel": "sms", "status": "logged_dev", "target": recipient}


def send_push_notification(
    title: str,
    body: str,
    target_role: Optional[str] = None,
    category: str = "System",
) -> Dict[str, str]:
    """
    Hook for Web Push (VAPID) / Firebase Cloud Messaging (FCM).
    Currently logs the push payload for local development and demo verification.
    """
    target = target_role or "ALL"
    fcm_key = (os.getenv("FCM_SERVER_KEY") or "").strip()

    if fcm_key:
        logger.info("[PUSH QUEUED - FCM] Role=%s | %s | %s: %s", target, category, title, body)
        return {"channel": "push", "status": "queued_fcm", "target": target}

    logger.info("[PUSH LOGGED - DEV] Role=%s | %s | %s: %s", target, category, title, body)
    return {"channel": "push", "status": "logged_dev", "target": target}


def dispatch_alert_channels(
    title: str,
    message: str,
    category: str = "System",
    target_role: Optional[str] = None,
    channels: Optional[List[str]] = None,
    to_email: Optional[str] = None,
    to_phone: Optional[str] = None,
) -> List[Dict[str, str]]:
    """
    Unified dispatcher across Email, SMS, and Push.
    For Administrator and broadcast (None / ALL) alerts, automatically emails every
    active Administrator whose notify_email preference is enabled.
    """
    active = [c.lower() for c in (channels or ["email", "sms", "push"])]
    results: List[Dict[str, str]] = []

    if "email" in active:
        subject = f"[FleetFlow {category}] {title}"
        demo_redirect = (os.getenv("EMAIL_DEMO_REDIRECT") or "").strip().lower()

        intended_targets: List[str] = []
        if to_email and to_email.strip():
            intended_targets.append(to_email.strip().lower())

        if _is_admin_visible_role(target_role):
            intended_targets.extend(_get_admin_notification_emails())

        if not intended_targets:
            fallback = (os.getenv("ALERT_DEFAULT_EMAIL") or "").strip().lower()
            if fallback:
                intended_targets.append(fallback)
            elif demo_redirect:
                intended_targets.append(demo_redirect)
            else:
                logger.info(
                    "[EMAIL SKIPPED - NO RECIPIENT] Role=%s | %s",
                    target_role or "ALL",
                    subject,
                )
                results.append(
                    {
                        "channel": "email",
                        "status": "skipped_no_recipient",
                        "target": "",
                    }
                )

        seen_intended = set()
        seen_actual = set()
        for target_addr in intended_targets:
            if target_addr in seen_intended:
                continue
            seen_intended.add(target_addr)

            actual_addr = demo_redirect or target_addr
            if actual_addr in seen_actual:
                continue
            seen_actual.add(actual_addr)

            results.append(
                send_email_notification(
                    subject=subject,
                    body=message,
                    to_email=target_addr,
                    category=category,
                    target_role=target_role,
                )
            )

    if "sms" in active:
        results.append(
            send_sms_notification(
                message=f"FleetFlow ({category}): {title} - {message}",
                to_phone=to_phone,
            )
        )

    if "push" in active:
        results.append(
            send_push_notification(
                title=title,
                body=message,
                target_role=target_role,
                category=category,
            )
        )

    return results