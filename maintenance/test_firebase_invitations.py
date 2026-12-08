"""Invitation changes only: mocked provider calls conserve the real daily quota."""
import hashlib
import json
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from types import SimpleNamespace
from unittest.mock import patch, Mock

import requests
from bson import ObjectId
from django.contrib.auth import get_user_model
from django.test import Client, TransactionTestCase, SimpleTestCase, override_settings
from django.utils import timezone
from firebase_admin import auth
from accounts.models import AccountProfile, FirebaseIdentity
from inspections.storage import database
from . import firebase_invitations as provider
from .housing import POLICY_VERSION
from .models import Property, Unit, UnitAssignment, TenantInvitation, PolicyConsent
from .store import Conflict


class FirebaseSendingTests(SimpleTestCase):
    def test_real_send_contract_never_requests_generated_link(self):
        app = Mock(); app.credential.get_access_token.return_value.access_token = 'not-a-real-access-token'
        with patch.object(provider, 'get_firebase_app', return_value=app), patch.object(provider.requests, 'post') as send:
            send.return_value.status_code = 200
            self.assertEqual(provider.send_invitation('synthetic@example.com', 'a'*43), 'firebase-accepted')
        payload = send.call_args.kwargs['json']
        self.assertEqual(payload['requestType'], 'EMAIL_SIGNIN')
        self.assertTrue(payload['continueUrl'].startswith(provider.CONTINUATION+'?invitation='))
        self.assertNotIn('returnOobLink', payload)
        self.assertNotIn('dynamicLinkDomain', payload)
        self.assertNotIn('synthetic@example.com', payload['continueUrl'])
        self.assertEqual(send.call_count, 1)

    def test_quota_failure_and_uncertain_send_are_distinct_without_retries(self):
        app = Mock(); app.credential.get_access_token.return_value.access_token = 'test'
        with patch.object(provider, 'get_firebase_app', return_value=app), patch.object(provider.requests, 'post') as send:
            for status, code, expected in [(429, 'QUOTA_EXCEEDED', 'quota-exceeded'), (400, 'OPERATION_NOT_ALLOWED', 'failed'), (503, '', 'uncertain')]:
                send.return_value.status_code = status
                send.return_value.json.return_value = {'error': {'message': code}}
                with self.assertRaises(provider.InvitationDeliveryError) as error: provider.send_invitation('x@example.com', 'a'*43)
                self.assertEqual(error.exception.status, expected)
            send.side_effect = requests.Timeout()
            with self.assertRaises(provider.InvitationDeliveryError) as error: provider.send_invitation('x@example.com', 'a'*43)
            self.assertEqual(error.exception.status, 'uncertain')
            self.assertEqual(send.call_count, 4)

    def test_unverified_existing_credentials_are_not_consumed(self):
        with patch.object(provider, 'get_firebase_app'), patch.object(auth, 'get_user_by_email', return_value=SimpleNamespace(email_verified=False, disabled=False)):
            with self.assertRaises(Conflict): provider.check_existing_provider('x@example.com')


@override_settings(TENANT_INVITATION_DELIVERY='firebase', FIREBASE_INVITATION_DAILY_LIMIT=5)
class FirebaseInvitationTests(TransactionTestCase):
    def setUp(self):
        database().invitation_email_usage.delete_many({})
        self.addCleanup(lambda: database().invitation_email_usage.delete_many({}))
        User = get_user_model()
        self.owner = User.objects.create_user(username='owner-link', email='owner@example.com')
        self.tenant = User.objects.create_user(username='tenant-link', email='tenant@example.com')
        for user, role in [(self.owner, 'landlord'), (self.tenant, 'tenant')]:
            AccountProfile.objects.create(user=user, role=role)
            PolicyConsent.objects.create(consent_key=str(user.pk), user=user, role=role, policy_version=POLICY_VERSION)
        FirebaseIdentity.objects.create(user=self.tenant, uid='existing-tenant-uid', email=self.tenant.email)
        self.property = Property.objects.create(name='Synthetic link property')
        self.property.managers.add(self.owner)
        self.unit = Unit.objects.create(property=self.property, label='Synthetic unit')
        self.url = f'/api/landlord/units/{self.unit.pk}/tenant/'
        self.client.force_login(self.owner)
        self.send = self.enterContext(patch.object(provider, 'send_invitation', return_value='firebase-accepted'))
        self.lookup = self.enterContext(patch.object(provider, 'check_existing_provider', return_value='existing-tenant-uid'))
        self.enterContext(patch.object(provider.auth, 'get_user_by_email', side_effect=AssertionError('Real provider lookup forbidden in invitation integration tests.')))
        self.claims = {'uid':'existing-tenant-uid', 'email':self.tenant.email, 'email_verified':True}
        self.enterContext(patch('accounts.web_auth.verify_firebase_id_token', side_effect=lambda token: self.claims))

    def post(self, path, data, client=None, bearer=False):
        return (client or self.client).post(path, json.dumps(data), content_type='application/json',
            **({'HTTP_AUTHORIZATION':'Bearer test-token'} if bearer else {}))

    def invite(self, email='tenant@example.com'):
        result = self.post(self.url, {'email':email})
        self.assertEqual(result.status_code, 200, result.content)
        return self.send.call_args.args[1]

    def accept(self, token, client=None):
        return self.post('/api/tenant/invite/accept/', {'token':token}, client or Client(), True)

    def test_send_and_existing_tenant_acceptance_preserve_uid(self):
        raw = self.invite()
        invite = TenantInvitation.objects.get()
        self.assertEqual(invite.delivery, 'firebase-accepted')
        self.assertEqual(invite.token_hash, hashlib.sha256(raw.encode()).hexdigest())
        self.assertNotIn(raw, self.client.get('/api/landlord/state/').content.decode())
        self.assertEqual(self.accept(raw).status_code, 200)
        self.assertEqual(self.accept(raw).status_code, 409)
        self.assertEqual(UnitAssignment.objects.get().tenant_id, self.tenant.pk)
        self.assertEqual(FirebaseIdentity.objects.get(user=self.tenant).uid, 'existing-tenant-uid')

    def test_unauthorized_owner_cannot_send(self):
        self.property.managers.clear()
        self.assertEqual(self.post(self.url, {'email':self.tenant.email}).status_code, 404)
        self.send.assert_not_called()

    def test_failures_record_real_status_without_retry(self):
        self.send.side_effect = provider.InvitationDeliveryError('uncertain')
        self.invite()
        self.assertEqual(TenantInvitation.objects.get().delivery, 'uncertain')
        self.assertEqual(self.send.call_count, 1)
        self.assertEqual(self.post(self.url, {'email':self.tenant.email}).status_code, 409)
        self.assertEqual(self.send.call_count, 1)

    def test_recipient_and_global_limits_persist(self):
        self.invite()
        TenantInvitation.objects.update(status='revoked')
        self.invite()  # One deliberate resend is permitted; no automatic retry.
        TenantInvitation.objects.update(status='revoked')
        self.assertEqual(self.post(self.url, {'email':self.tenant.email}).status_code,409)
        self.assertEqual(self.send.call_count,2)
        database().invitation_email_usage.update_one({'_id':f'global:{timezone.now():%Y-%m-%d}'},{'$set':{'count':5}})
        self.assertEqual(self.post(self.url, {'email':'other@example.com'}).status_code,409)
        self.assertEqual(TenantInvitation.objects.count(),2)

    def test_expired_revoked_wrong_email_and_manager_removal(self):
        raw = self.invite()
        TenantInvitation.objects.update(expires_at=timezone.now()-timedelta(seconds=1))
        self.assertEqual(self.accept(raw).status_code,409)
        TenantInvitation.objects.update(expires_at=timezone.now()+timedelta(days=1), status='revoked')
        self.assertEqual(self.accept(raw).status_code,409)
        TenantInvitation.objects.update(status='pending')
        self.claims={**self.claims, 'email':'wrong@example.com'}
        self.assertEqual(self.accept(raw).status_code,403)
        self.claims={**self.claims, 'email':self.tenant.email}
        self.property.managers.clear()
        self.assertEqual(self.accept(raw).status_code,409)
        self.assertFalse(UnitAssignment.objects.exists())

    def test_firebase_link_cannot_be_accepted_by_legacy_cookie(self):
        raw = self.invite(); self.client.force_login(self.tenant)
        self.assertEqual(self.post('/api/tenant/invite/accept/',{'token':raw}).status_code,409)
        self.assertFalse(UnitAssignment.objects.exists())

    def test_verified_recipient_can_decline_without_the_email_link(self):
        token = self.invite()
        invite = TenantInvitation.objects.get()
        action = {'invitationId': invite.public_id}
        cookie_client = Client()
        cookie_client.force_login(self.tenant)
        self.assertEqual(self.post('/api/tenant/invite/decline/', action, cookie_client).status_code, 403)
        self.assertEqual(self.post('/api/tenant/invite/accept/', action, Client(), True).status_code, 400)

        response = self.post('/api/tenant/invite/decline/', action, Client(), True)
        self.assertEqual(response.status_code, 200, response.content)
        self.assertIsNone(response.json()['pendingInvite'])
        self.assertIsNone(response.json()['unit'])
        invite.refresh_from_db()
        self.assertEqual(invite.status, 'declined')
        self.assertEqual(invite.responded_by_id, self.tenant.pk)
        self.assertEqual(self.accept(token).status_code, 409)
        self.assertFalse(UnitAssignment.objects.exists())

    def test_decline_by_id_is_bound_to_the_invitation_identity(self):
        self.lookup.return_value = 'different-firebase-uid'
        self.invite()
        invite = TenantInvitation.objects.get()
        response = self.post('/api/tenant/invite/decline/', {'invitationId': invite.public_id}, Client(), True)
        self.assertEqual(response.status_code, 409)
        invite.refresh_from_db()
        self.assertEqual(invite.status, 'pending')

    def test_new_tenant_has_normal_role_and_backend_membership(self):
        self.lookup.return_value=None
        raw=self.invite('new@example.com')
        self.claims={'uid':'new-tenant-uid','email':'new@example.com','email_verified':True}
        c=Client()
        result=self.post('/api/auth/firebase/session/',{'idToken':'test-token'},c,True)
        self.assertEqual(result.status_code,201,result.content)
        new=FirebaseIdentity.objects.get(uid='new-tenant-uid').user
        self.assertFalse(new.is_staff);self.assertFalse(new.is_superuser)
        self.assertFalse(new.has_usable_password())
        self.assertEqual(self.post('/api/auth/role/',{'role':'tenant'},c,True).status_code,200)
        self.assertEqual(self.post('/api/housing/consent/',{'policy_version':POLICY_VERSION,'accepted':True},c,True).status_code,200)
        self.assertEqual(self.accept(raw,c).status_code,200)
        self.assertEqual(UnitAssignment.objects.get().tenant_id,new.pk)

    def test_preflight_rejects_unverified_provider_before_consumption(self):
        raw=self.invite()
        self.lookup.side_effect=Conflict('Verify your existing account first.')
        response=self.post('/api/auth/invitation/preflight/',{'email':self.tenant.email,'token':raw},Client())
        self.assertEqual(response.status_code,409)
        self.assertEqual(TenantInvitation.objects.get().status,'pending')

    def test_concurrent_acceptance_creates_exactly_one_assignment(self):
        raw=self.invite()
        def accept(_):
            from django.db import connections
            try:return self.accept(raw).status_code
            finally:connections.close_all()
        with ThreadPoolExecutor(max_workers=2) as pool: results=list(pool.map(accept,range(2)))
        self.assertEqual(sorted(results),[200,409])
        self.assertEqual(UnitAssignment.objects.count(),1)
