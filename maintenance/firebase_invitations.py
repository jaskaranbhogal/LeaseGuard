"""Firebase sends invitation sign-in emails; Admin link generation is not delivery.

One network attempt only. Never log recipient addresses, links, codes or provider
response bodies. Counters include failed/uncertain attempts to conserve Spark's
small quota across all workers and restarts.
"""
import hashlib
from urllib.parse import urlencode

import requests
from django.conf import settings
from firebase_admin import auth
from accounts.firebase_auth import get_firebase_app
from inspections.storage import database
from .store import Conflict

CONTINUATION = 'https://leaseguard-five.vercel.app/invite/accept'


class InvitationDeliveryError(Exception):
    def __init__(self, status):
        self.status = status


def check_existing_provider(email):
    try:
        user = auth.get_user_by_email(email, app=get_firebase_app())
    except auth.UserNotFoundError:
        return None
    # Firebase removes an unverified password mechanism during email-link sign-in.
    # Refuse that path rather than silently replacing an existing credential.
    if not user.email_verified:
        raise Conflict('This recipient must verify their existing Firebase account using their current sign-in method before receiving an invitation link.')
    if user.disabled:
        raise Conflict('This recipient account is unavailable.')
    from accounts.models import FirebaseIdentity, AccountProfile
    identity = FirebaseIdentity.objects.filter(uid=user.uid).first()
    if identity and AccountProfile.objects.filter(user=identity.user, role='landlord').exists():
        raise Conflict('An existing landlord account cannot receive a tenant invitation. Use a separate tenant account.')
    return user.uid


def reserve_attempt(landlord_id, email, now, session):
    counters = database().invitation_email_usage
    day = now.strftime('%Y-%m-%d')
    recipient = hashlib.sha256(email.encode()).hexdigest()
    for key, limit in [(f'global:{day}', settings.FIREBASE_INVITATION_DAILY_LIMIT),
                       (f'landlord:{landlord_id}:{day}', 3), (f'recipient:{recipient}:{day}', 1)]:
        record = counters.find_one({'_id': key}, session=session)
        if record and record['count'] >= limit:
            raise Conflict('Invitation email limit reached. Do not retry today; no additional email was requested.')
        counters.update_one({'_id': key}, {'$inc': {'count': 1}}, upsert=True, session=session)


def send_invitation(email, raw):
    payload = {'requestType': 'EMAIL_SIGNIN', 'email': email,
               'continueUrl': CONTINUATION + '?' + urlencode({'invitation': raw}),
               'canHandleCodeInApp': True, 'targetProjectId': settings.FIREBASE_PROJECT_ID}
    try:
        access = get_firebase_app().credential.get_access_token().access_token
        # Defaults send a real email; never request returnOobLink or Dynamic Links.
        result = requests.post('https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode',
                               json=payload, headers={'Authorization': 'Bearer ' + access}, timeout=(5, 12))
    except requests.RequestException:
        raise InvitationDeliveryError('uncertain') from None
    except Exception:
        raise InvitationDeliveryError('failed') from None
    if result.status_code == 200:
        return 'firebase-accepted'  # Provider accepted, not proof of inbox receipt.
    try:
        code = result.json().get('error', {}).get('message', '').split(' : ')[0]
    except (ValueError, AttributeError, TypeError):
        code = ''
    if code in {'QUOTA_EXCEEDED', 'TOO_MANY_ATTEMPTS_TRY_LATER'} or result.status_code == 429:
        raise InvitationDeliveryError('quota-exceeded')
    raise InvitationDeliveryError('uncertain' if result.status_code >= 500 else 'failed')
