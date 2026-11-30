"""Small, anonymous operational probes and sanitized production errors."""
from django.http import JsonResponse
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_safe


@never_cache
@require_safe
def health(request):
    return JsonResponse({'status': 'ok'})


@never_cache
@require_safe
def ready(request):
    from inspections.storage import database
    try:
        database().command('ping')
    except Exception:
        return JsonResponse({'status': 'unavailable'}, status=503)
    return JsonResponse({'status': 'ok'})


def csrf_failure(request, reason=''):
    return JsonResponse({'detail': 'Your secure session could not be verified.'}, status=403)


def bad_request(request, exception):
    return JsonResponse({'detail': 'Invalid request.'}, status=400)


def permission_denied(request, exception):
    return JsonResponse({'detail': 'Permission denied.'}, status=403)


def not_found(request, exception):
    return JsonResponse({'detail': 'Not found.'}, status=404)


def server_error(request):
    return JsonResponse({'detail': 'Service unavailable. Please try again.'}, status=500)
