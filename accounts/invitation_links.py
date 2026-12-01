"""Opaque-link preflight, before Firebase consumes a one-time sign-in code."""
import hashlib
import json
import re
from django.http import JsonResponse
from django.utils import timezone
from django.views.decorators.cache import never_cache
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.debug import sensitive_post_parameters
from django.views.decorators.http import require_POST
from firebase_admin.exceptions import FirebaseError
from accounts.views import rate_limit
from maintenance.firebase_invitations import check_existing_provider
from maintenance.models import TenantInvitation, Property, UnitAssignment
from maintenance.store import Conflict


@never_cache
@require_POST
@csrf_exempt  # Read-only preflight: no cookie identity, account changes or link consumption.
@rate_limit('invitation-preflight', 10)
@sensitive_post_parameters('token', 'email')
def preflight(request):
    try:
        data = json.loads(request.body)
        token, email = data.get('token'), data.get('email')
        if not isinstance(token, str) or not re.fullmatch(r'[A-Za-z0-9_-]{43}', token) or not isinstance(email, str):
            raise ValueError
        invite = TenantInvitation.objects.filter(token_hash=hashlib.sha256(token.encode()).hexdigest(),
            email=email.strip().lower(), status='pending', expires_at__gt=timezone.now()).select_related('unit').first()
        if not invite or not Property.objects.filter(pk=invite.unit.property_id, managers=invite.invited_by_id).exists() or UnitAssignment.objects.filter(unit=invite.unit, active=True).exists():
            return JsonResponse({'detail': 'Invitation is invalid, expired, unavailable or already used.'}, status=409)
        uid = check_existing_provider(invite.email)
        # Mongo raw metadata is intentionally additive; old invitations retain their code flow.
        from maintenance.housing import coll
        metadata = coll(TenantInvitation).find_one({'_id': invite.pk})
        if metadata.get('auth_method') != 'firebase-link' or (metadata.get('expected_firebase_uid') and metadata['expected_firebase_uid'] != uid):
            raise Conflict('Invitation identity changed. Ask the landlord for a new invitation.')
        return JsonResponse({'canComplete': True})
    except Conflict as error:
        return JsonResponse({'detail': str(error)}, status=409)
    except (ValueError, TypeError, AttributeError):
        return JsonResponse({'detail': 'Invalid invitation request.'}, status=400)
    except FirebaseError:
        return JsonResponse({'detail': 'Firebase is unavailable. No sign-in link was consumed.'}, status=503)
