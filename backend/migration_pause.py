"""Optional bounded cutover control; disabled during normal operation."""
from django.conf import settings
from django.http import JsonResponse


class MigrationWritePause:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        if settings.DATA_MIGRATION_WRITE_PAUSED and request.method not in {'GET', 'HEAD', 'OPTIONS'}:
            response = JsonResponse({'detail': 'LeaseGuard is briefly pausing changes to preserve existing data. Please retry after the maintenance window.'}, status=503)
            response['Retry-After'] = '60'
            response['Cache-Control'] = 'no-store'
            return response
        return self.get_response(request)
