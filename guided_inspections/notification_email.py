"""Email copies of in-app notifications.

Best effort only: a failed or slow email never undoes the action or the in-app
alert. Bodies carry the short alert text and a link, never photos, findings,
addresses or tokens.
"""
import logging

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.mail import send_mail

logger = logging.getLogger(__name__)


def send_notification_email(recipient_id, message):
    if not settings.NOTIFICATION_EMAILS:
        return False
    user = get_user_model().objects.filter(pk=recipient_id).first()
    if user is None or not user.email:
        return False
    subject = 'LeaseGuard: ' + (message if len(message) <= 60 else message[:57].rstrip() + '...')
    body = (f'{message}\n\nOpen LeaseGuard to see the details:\n{settings.LEASEGUARD_APP_URL}\n\n'
            'You are getting this because you have a LeaseGuard account.')
    try:
        return send_mail(subject, body, settings.DEFAULT_FROM_EMAIL, [user.email], fail_silently=False) == 1
    except Exception as error:
        # Provider messages can include addresses; log only the error type.
        logger.warning('Notification email failed (%s).', type(error).__name__)
        return False
