"""Credentialless browser API transport; native cookie/CSRF behavior is preserved."""
from django.conf import settings
from django.http import JsonResponse, HttpResponse
from django.utils.cache import patch_vary_headers
from .firebase_auth import verify_firebase_id_token, FirebaseAuthenticationError
from .models import FirebaseIdentity


class BrowserAPIMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        if not request.path.startswith('/api/'):
            return self.get_response(request)
        origin = request.headers.get('Origin')
        cross_origin = origin and origin != f'{request.scheme}://{request.get_host()}'
        allowed = origin in settings.WEB_ALLOWED_ORIGINS
        if cross_origin and not allowed:
            return JsonResponse({'detail': 'Browser origin is not allowed.'}, status=403)
        if request.method == 'OPTIONS' and allowed:
            requested = {h.strip().lower() for h in request.headers.get('Access-Control-Request-Headers', '').split(',') if h.strip()}
            if request.headers.get('Access-Control-Request-Method') not in {'GET', 'POST', 'PUT', 'PATCH', 'DELETE'} or not requested <= {'authorization', 'content-type'}:
                return JsonResponse({'detail': 'Preflight request is not allowed.'}, status=403)
            response = HttpResponse(status=204)
            response['Access-Control-Allow-Methods'] = 'GET, POST, PUT, PATCH, DELETE'
            response['Access-Control-Allow-Headers'] = 'Authorization, Content-Type'
            response['Access-Control-Max-Age'] = '600'
        else:
            header = request.headers.get('Authorization')
            if header is not None:
                # A bearer request must never inherit or mutate a cookie identity.
                if request.COOKIES:
                    return self.cors(JsonResponse({'detail': 'Use bearer authentication without cookies.'}, status=400), origin, allowed)
                if not header.startswith('Bearer ') or len(header.split()) != 2:
                    return self.cors(JsonResponse({'detail': 'Invalid authorization.'}, status=401), origin, allowed)
                try:
                    claims = verify_firebase_id_token(header[7:])
                except FirebaseAuthenticationError:
                    return self.cors(JsonResponse({'detail': 'Sign in again.'}, status=401), origin, allowed)
                email = claims.get('email')
                if claims.get('email_verified') is not True or not isinstance(email, str):
                    return self.cors(JsonResponse({'detail': 'Verify your email address before continuing.'}, status=401), origin, allowed)
                request.firebase_claims = claims
                identity = FirebaseIdentity.objects.select_related('user').filter(uid=claims['uid']).first()
                if identity:
                    if not identity.user.is_active or identity.email.casefold() != email.casefold():
                        return self.cors(JsonResponse({'detail': 'This account is unavailable.'}, status=403), origin, allowed)
                    request.user = identity.user
                elif request.path not in {'/api/auth/firebase/session/', '/api/auth/firebase/link/'}:
                    return self.cors(JsonResponse({'detail': 'Complete account sign-in.', 'code': 'account_link_required'}, status=409), origin, allowed)
                # Only a cryptographically verified, cookie-free identity satisfies
                # CSRF here. csrf_protect decorators honor the same processed flag.
                request.csrf_processing_done = True
            response = self.get_response(request)
        return self.cors(response, origin, allowed)

    @staticmethod
    def cors(response, origin, allowed):
        patch_vary_headers(response, ('Origin',))
        if allowed:
            response['Access-Control-Allow-Origin'] = origin
        response['Cache-Control'] = 'private, no-store'
        return response
