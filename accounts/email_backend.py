"""Bounded HTTPS delivery; never include provider responses in exceptions."""
import uuid
import requests
from django.conf import settings
from django.core.mail.backends.base import BaseEmailBackend


class ResendEmailBackend(BaseEmailBackend):
    def send_messages(self, email_messages):
        sent = 0
        for message in email_messages:
            if not message.recipients():
                continue
            try:
                if not settings.RESEND_API_KEY or message.attachments:
                    raise RuntimeError('Unsupported email configuration or message')
                message.message()  # Retain Django header/address validation.
                payload = {'from': message.from_email, 'subject': message.subject, 'text': message.body}
                for key in ('to', 'cc', 'bcc', 'reply_to'):
                    value = getattr(message, key, None)
                    if value:
                        payload[key] = value
                for content, mimetype in getattr(message, 'alternatives', []):
                    if mimetype == 'text/html':
                        payload['html'] = content
                if not hasattr(message, '_resend_idempotency_key'):
                    message._resend_idempotency_key = str(uuid.uuid4())
                response = requests.post('https://api.resend.com/emails', json=payload,
                    headers={'Authorization': 'Bearer ' + settings.RESEND_API_KEY,
                             'Idempotency-Key': message._resend_idempotency_key},
                    timeout=10, allow_redirects=False)
                accepted = response.json() if response.status_code == 200 else {}
                if (not isinstance(accepted, dict) or not isinstance(accepted.get('id'), str)
                        or not accepted['id']):
                    raise RuntimeError('Provider did not accept email')
                sent += 1
            except Exception:
                if not self.fail_silently:
                    raise RuntimeError('HTTPS email delivery failed') from None
        return sent
