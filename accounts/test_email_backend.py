from unittest.mock import Mock, patch
import requests
from django.core.mail import EmailMessage
from django.test import SimpleTestCase, override_settings
from .email_backend import ResendEmailBackend


@override_settings(RESEND_API_KEY='synthetic-fixture-key')
class HTTPSDeliveryTests(SimpleTestCase):
    def message(self):
        return EmailMessage('Synthetic subject', 'Synthetic body', 'sender@example.invalid',
                            ['recipient@example.invalid'], bcc=['private@example.invalid'])

    @patch('accounts.email_backend.requests.post')
    def test_acceptance_private_envelope_and_idempotent_retry(self, post):
        post.return_value = Mock(status_code=200, json=lambda: {'id': 'synthetic-id'})
        message = self.message()
        backend = ResendEmailBackend()
        self.assertEqual(backend.send_messages([message]), 1)
        first = post.call_args.kwargs
        self.assertEqual(first['json']['to'], ['recipient@example.invalid'])
        self.assertEqual(first['json']['bcc'], ['private@example.invalid'])
        self.assertEqual(first['timeout'], 10)
        self.assertFalse(first['allow_redirects'])
        backend.send_messages([message])
        self.assertEqual(first['headers']['Idempotency-Key'], post.call_args.kwargs['headers']['Idempotency-Key'])

    @patch('accounts.email_backend.requests.post')
    def test_rejection_timeout_and_malformed_response_are_sanitized(self, post):
        for result in [Mock(status_code=403), Mock(status_code=302),
                       Mock(status_code=200, json=lambda: {}),
                       Mock(status_code=200, json=lambda: {'id': ''}),
                       Mock(status_code=200, json=lambda: {'id': 42}), requests.Timeout('private-provider-data')]:
            post.reset_mock()
            post.side_effect = result if isinstance(result, Exception) else None
            post.return_value = result
            with self.assertRaisesMessage(RuntimeError, 'HTTPS email delivery failed'):
                ResendEmailBackend().send_messages([self.message()])
            self.assertEqual(post.call_count, 1)

    @patch('accounts.email_backend.requests.post')
    def test_unconfigured_and_attachments_never_send(self, post):
        with override_settings(RESEND_API_KEY=''):
            self.assertEqual(ResendEmailBackend(fail_silently=True).send_messages([self.message()]), 0)
        message = self.message()
        message.attach('fixture.txt', 'synthetic attachment', 'text/plain')
        self.assertEqual(ResendEmailBackend(fail_silently=True).send_messages([message]), 0)
        post.assert_not_called()
