import json
from unittest.mock import patch
from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.test import Client, TestCase, override_settings
from .models import AccountProfile, FirebaseIdentity
from .firebase_auth import FirebaseAuthenticationError

@override_settings(WEB_ALLOWED_ORIGINS=('http://localhost:5173',))
class BrowserBearerTests(TestCase):
    def setUp(self):
        cache.clear()
        self.user=get_user_model().objects.create_user(username='web',email='web@example.invalid')
        FirebaseIdentity.objects.create(user=self.user,uid='web-uid',email=self.user.email)
        AccountProfile.objects.create(user=self.user,role='tenant')
        self.claims={'uid':'web-uid','email':self.user.email,'email_verified':True}
        self.client=Client(enforce_csrf_checks=True)
        self.verify=patch('accounts.web_auth.verify_firebase_id_token',return_value=self.claims).start()
        self.addCleanup(patch.stopall)
        self.headers={'HTTP_AUTHORIZATION':'Bearer verified-test-token','HTTP_ORIGIN':'http://localhost:5173'}

    def test_bearer_role_mutation_without_cookie_or_csrf(self):
        r=self.client.post('/api/auth/role/',json.dumps({'role':'tenant'}),content_type='application/json',**self.headers)
        self.assertEqual(r.status_code,200,r.content)
        self.assertEqual(r.json()['user']['id'],str(self.user.pk))
        self.assertEqual(r['Access-Control-Allow-Origin'],'http://localhost:5173')
        self.assertNotIn('sessionid',r.cookies)
        self.assertNotIn('Access-Control-Allow-Credentials',r)

    def test_missing_invalid_expired_revoked_token_never_bypasses_csrf(self):
        for error in ['expired','revoked','signature','audience']:
            self.verify.side_effect=FirebaseAuthenticationError(error)
            self.assertEqual(self.client.post('/api/auth/role/',{},**self.headers).status_code,401)
        self.assertEqual(self.client.post('/api/auth/role/',{},HTTP_ORIGIN='http://localhost:5173').status_code,403)

    def test_cookie_cannot_borrow_bearer_csrf_exception(self):
        self.client.force_login(self.user)
        self.assertEqual(self.client.post('/api/auth/role/',{},**self.headers).status_code,400)
        self.assertEqual(self.client.post('/api/auth/role/',{},HTTP_ORIGIN='http://localhost:5173').status_code,403)

    def test_preflight_exact_origins_headers_and_no_wildcard(self):
        r=self.client.options('/api/auth/role/',HTTP_ORIGIN='http://localhost:5173',HTTP_ACCESS_CONTROL_REQUEST_METHOD='POST',HTTP_ACCESS_CONTROL_REQUEST_HEADERS='authorization,content-type')
        self.assertEqual(r.status_code,204)
        self.assertEqual(self.client.options('/api/auth/role/',HTTP_ORIGIN='https://evil.invalid',HTTP_ACCESS_CONTROL_REQUEST_METHOD='POST').status_code,403)
        self.assertEqual(self.client.options('/api/auth/role/',HTTP_ORIGIN='http://localhost:5173',HTTP_ACCESS_CONTROL_REQUEST_METHOD='POST',HTTP_ACCESS_CONTROL_REQUEST_HEADERS='x-csrf-token').status_code,403)

    def test_unverified_inactive_or_changed_email_rejected(self):
        self.claims['email_verified']=False
        self.assertEqual(self.client.get('/api/auth/session/',**self.headers).status_code,401)
        self.claims['email_verified']=True;self.claims['email']='changed@example.invalid'
        self.assertEqual(self.client.get('/api/auth/session/',**self.headers).status_code,403)
        self.claims['email']=self.user.email;self.user.is_active=False;self.user.save()
        self.assertEqual(self.client.get('/api/auth/session/',**self.headers).status_code,403)

    def test_bootstrap_new_identity_creates_mapping_without_session(self):
        self.claims.update(uid='new-web-uid',email='new@example.invalid')
        r=self.client.post('/api/auth/firebase/session/','{}',content_type='application/json',**self.headers)
        self.assertEqual(r.status_code,201,r.content)
        self.assertTrue(r.json()['user']['canChooseRole'])
        self.assertNotIn('sessionid',r.cookies)
        self.verify.assert_called_once()

    def test_isolation_and_logout_no_cookie_fallback(self):
        r=self.client.get('/api/landlord/state/',**self.headers)
        self.assertEqual(r.status_code,403)
        self.assertEqual(self.client.post('/api/auth/logout/','{}',content_type='application/json',**self.headers).status_code,200)
        self.assertEqual(self.client.get('/api/auth/session/').status_code,401)
        # Supplying a new invalid header cannot fall back to another identity.
        self.verify.side_effect=FirebaseAuthenticationError()
        self.assertEqual(self.client.get('/api/auth/session/',**self.headers).status_code,401)

    @override_settings(PASSWORD_RESET_DELIVERY='email')
    def test_anonymous_legacy_reset_is_origin_scoped_and_never_cookie_authenticated(self):
        from .models import PasswordResetRequest
        route='/api/auth/web/password-reset/'
        response=self.client.post(route, json.dumps({'email':'synthetic@example.invalid'}), content_type='application/json', HTTP_ORIGIN='http://localhost:5173')
        self.assertEqual(response.status_code,202)
        self.assertEqual(PasswordResetRequest.objects.count(),1)
        self.assertEqual(self.client.post(route, '{}', content_type='application/json', HTTP_ORIGIN='https://evil.invalid').status_code,403)
        self.client.force_login(self.user)
        self.assertEqual(self.client.post(route, '{}', content_type='application/json', HTTP_ORIGIN='http://localhost:5173').status_code,403)
