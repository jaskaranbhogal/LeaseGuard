from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core import mail
from django.test import TestCase, TransactionTestCase, override_settings

from maintenance import tests as maintenance_tests
from .notification_email import send_notification_email

LOCMEM = 'django.core.mail.backends.locmem.EmailBackend'


@override_settings(EMAIL_BACKEND=LOCMEM, NOTIFICATION_EMAILS=True,
                   LEASEGUARD_APP_URL='https://leaseguard.example')
class NotificationEmailTests(TestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user(username='mailbox', email='tenant@example.invalid')

    def test_sends_short_alert_with_app_link(self):
        self.assertTrue(send_notification_email(self.user.pk, 'A photo inspection has been assigned.'))
        self.assertEqual(len(mail.outbox), 1)
        sent = mail.outbox[0]
        self.assertEqual(sent.to, ['tenant@example.invalid'])
        self.assertEqual(sent.subject, 'LeaseGuard: A photo inspection has been assigned.')
        self.assertIn('https://leaseguard.example', sent.body)

    def test_long_messages_get_a_short_subject(self):
        send_notification_email(self.user.pk, 'New maintenance request: ' + 'x' * 100)
        self.assertLessEqual(len(mail.outbox[0].subject), len('LeaseGuard: ') + 60)

    def test_skips_users_without_email_and_when_disabled(self):
        no_email = get_user_model().objects.create_user(username='noemail')
        self.assertFalse(send_notification_email(no_email.pk, 'Hello'))
        with override_settings(NOTIFICATION_EMAILS=False):
            self.assertFalse(send_notification_email(self.user.pk, 'Hello'))
        self.assertEqual(mail.outbox, [])

    def test_delivery_failure_never_raises(self):
        with patch('guided_inspections.notification_email.send_mail', side_effect=OSError('smtp down')):
            self.assertFalse(send_notification_email(self.user.pk, 'Hello'))


@override_settings(EMAIL_BACKEND=LOCMEM, NOTIFICATION_EMAILS=True,
                   CLOUDINARY_URL='cloudinary://test:test@fixture', GEMINI_API_KEY='')
class MaintenanceNotificationEmailTests(TransactionTestCase):
    setUp = maintenance_tests.MaintenanceTests.setUp
    post = maintenance_tests.MaintenanceTests.post
    create = maintenance_tests.MaintenanceTests.create
    add = maintenance_tests.MaintenanceTests.add
    add_count = maintenance_tests.MaintenanceTests.add_count

    def test_landlord_gets_one_email_per_submitted_request(self):
        self.landlord.email = 'landlord@example.invalid'
        self.landlord.save()
        self.add_count(5)
        self.assertEqual(self.post(self.url + 'submit/').status_code, 200)
        self.assertEqual(self.post(self.url + 'submit/').status_code, 200)
        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(mail.outbox[0].to, ['landlord@example.invalid'])
        self.assertIn('Kitchen sink', mail.outbox[0].body)

    def test_email_failure_does_not_block_submission(self):
        self.landlord.email = 'landlord@example.invalid'
        self.landlord.save()
        self.add_count(5)
        with patch('guided_inspections.notification_email.send_mail', side_effect=OSError('smtp down')):
            self.assertEqual(self.post(self.url + 'submit/').status_code, 200)
        from guided_inspections.models import InspectionNotification
        self.assertEqual(InspectionNotification.objects.count(), 1)
