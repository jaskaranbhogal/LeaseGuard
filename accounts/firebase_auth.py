"""Verify Firebase ID tokens for Django."""

import json
import logging
import re
from threading import Lock

import firebase_admin
import google.auth.exceptions
from firebase_admin import auth, credentials
from firebase_admin.exceptions import FirebaseError
from django.conf import settings


class FirebaseAuthenticationError(Exception):
    """Raised when Firebase cannot verify a client ID token."""


_app_lock = Lock()
logger = logging.getLogger(__name__)


def _safe_firebase_code(error):
    """Return a provider code only when it contains no free-form text."""
    code = getattr(error, 'code', None)
    if isinstance(code, str) and re.fullmatch(r'[A-Za-z0-9_.-]{1,64}', code):
        return code
    return 'unavailable'


def get_firebase_app():
    with _app_lock:
        try:
            return firebase_admin.get_app()
        except ValueError:
            credential = None
            if settings.FIREBASE_ADMIN_SECRET_JSON:
                try:
                    config = json.loads(settings.FIREBASE_ADMIN_SECRET_JSON)
                except (TypeError, ValueError):
                    raise ValueError('Firebase Admin credentials are not valid JSON.') from None
                if not isinstance(config, dict) or config.get('project_id') != settings.FIREBASE_PROJECT_ID:
                    raise ValueError('Firebase Admin credential project does not match the configured project.')
                credential = credentials.Certificate(config)
            return firebase_admin.initialize_app(
                credential=credential,
                options={"projectId": settings.FIREBASE_PROJECT_ID, "httpTimeout": 10}
            )


# Keep the previous private helper name for existing integrations and tests.
def _firebase_app():
    return get_firebase_app()


def verify_firebase_id_token(id_token):
    if not isinstance(id_token, str) or not id_token or len(id_token) > 8192:
        raise FirebaseAuthenticationError("Missing or invalid Firebase ID token.")
    if not settings.FIREBASE_PROJECT_ID:
        raise FirebaseAuthenticationError("Firebase project is not configured.")

    try:
        decoded = auth.verify_id_token(
            id_token,
            app=_firebase_app(),
            check_revoked=True,
            # Allow a small bounded issuer/server clock difference. Signature,
            # project, expiry and revocation verification remain mandatory.
            clock_skew_seconds=5,
        )
    except (
        FirebaseError,
        google.auth.exceptions.DefaultCredentialsError,
        ValueError,
        TypeError,
    ) as error:
        # Never log the token, exception message, or credential contents.
        logger.warning(
            'firebase_id_token_verification_failed exception_type=%s provider_code=%s',
            type(error).__name__,
            _safe_firebase_code(error),
            extra={
                'safe_event': 'firebase_id_token_verification_failed',
                'safe_error_type': type(error).__name__,
                'safe_provider_code': _safe_firebase_code(error),
            },
        )
        raise FirebaseAuthenticationError(
            "Firebase ID token could not be verified."
        ) from error

    if (
        decoded.get("aud") != settings.FIREBASE_PROJECT_ID
        or decoded.get("iss")
        != f"https://securetoken.google.com/{settings.FIREBASE_PROJECT_ID}"
    ):
        raise FirebaseAuthenticationError("Firebase ID token is for another project.")
    if not isinstance(decoded.get("uid"), str) or not 1 <= len(decoded["uid"]) <= 128:
        raise FirebaseAuthenticationError("Firebase ID token has no user ID.")
    return decoded
