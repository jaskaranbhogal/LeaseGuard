import logging
from io import StringIO
from unittest.mock import MagicMock, patch

from django.core.management import call_command, CommandError
from django.test import Client, SimpleTestCase, override_settings
from pymongo.errors import DuplicateKeyError

from .logging import SafeProductionFormatter


class HealthTests(SimpleTestCase):
    def test_liveness_is_anonymous_and_never_uses_providers_or_database(self):
        with patch('inspections.storage.database', side_effect=AssertionError('Database must not be used')):
            response = self.client.get('/api/health/')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {'status': 'ok'})
        self.assertIn('no-store', response['Cache-Control'])
        self.assertEqual(self.client.head('/api/health/').status_code, 200)
        self.assertEqual(self.client.post('/api/health/').status_code, 405)

    def test_readiness_sanitizes_dependency_errors(self):
        with patch('inspections.storage.database', side_effect=RuntimeError('private connection string')):
            response = self.client.get('/api/ready/')
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.json(), {'status': 'unavailable'})

    def test_readiness_success(self):
        with patch('inspections.storage.database') as database:
            self.assertEqual(self.client.get('/api/ready/').status_code, 200)
            database.return_value.command.assert_called_once_with('ping')

    @override_settings(DEBUG=False, SECURE_SSL_REDIRECT=True)
    def test_health_exempt_from_redirect_and_api_errors_are_safe(self):
        self.assertEqual(self.client.get('/api/health/').status_code, 200)
        self.assertEqual(self.client.get('/api/ready/').status_code, 301)
        response = self.client.get('/api/missing/', secure=True)
        self.assertEqual(response.status_code, 404)
        self.assertEqual(response.json(), {'detail': 'Not found.'})
        self.assertEqual(response['X-Content-Type-Options'], 'nosniff')

    def test_production_logging_omits_private_text_and_traceback(self):
        record = logging.LogRecord('provider', logging.ERROR, '', 0, 'private_token=%s', ('secret',),
                                   (RuntimeError, RuntimeError('private database URI'), None))
        formatted = SafeProductionFormatter().format(record)
        self.assertNotIn('secret', formatted)
        self.assertNotIn('private', formatted)
        self.assertIn('RuntimeError', formatted)

    def test_native_https_mutations_require_matching_origin_and_csrf(self):
        from accounts.firebase_auth import FirebaseAuthenticationError
        client = Client(enforce_csrf_checks=True)
        token = client.get('/api/auth/csrf/', secure=True).json()['csrfToken']
        with patch('accounts.views.verify_firebase_id_token', side_effect=FirebaseAuthenticationError) as verify:
            options = dict(data='{"idToken":"synthetic-invalid"}', content_type='application/json',
                           secure=True, HTTP_X_CSRFTOKEN=token)
            self.assertEqual(client.post('/api/auth/firebase/session/', **options).status_code, 403)
            self.assertEqual(client.post('/api/auth/firebase/session/', HTTP_ORIGIN='https://hostile.example', **options).status_code, 403)
            verify.assert_not_called()
            self.assertEqual(client.post('/api/auth/firebase/session/', HTTP_ORIGIN='https://testserver', **options).status_code, 401)
            verify.assert_called_once_with('synthetic-invalid')


@override_settings(DATABASES={'default': {'NAME': 'leaseguard_deployment_test'}})
class MigrationSafetyTests(SimpleTestCase):
    @patch.dict('os.environ', {'DEPLOYMENT_DATABASE_ACK': 'leaseguard'})
    def test_existing_team_database_is_refused(self):
        with self.assertRaises(CommandError):
            call_command('deploy_migrate', stdout=StringIO())

    def run_migration(self, client):
        with patch.dict('os.environ', {'DEPLOYMENT_DATABASE_ACK': 'leaseguard_deployment_test'}):
            with patch('accounts.management.commands.deploy_migrate.MongoClient', return_value=client):
                call_command('deploy_migrate', stdout=StringIO())

    def test_lock_conflict_never_runs_migrations(self):
        client = MagicMock()
        lock = client.__enter__.return_value.__getitem__.return_value.__getitem__.return_value
        lock.insert_one.side_effect = DuplicateKeyError('duplicate')
        with patch('accounts.management.commands.deploy_migrate.call_command') as migrate:
            with self.assertRaises(CommandError):
                self.run_migration(client)
            migrate.assert_not_called()

    def test_failed_migration_retains_lock(self):
        client = MagicMock()
        lock = client.__enter__.return_value.__getitem__.return_value.__getitem__.return_value
        with patch('accounts.management.commands.deploy_migrate.call_command', side_effect=RuntimeError('secret')):
            with self.assertRaisesMessage(CommandError, 'Migration failed'):
                self.run_migration(client)
        lock.delete_one.assert_not_called()

    def test_successful_migration_checks_pending_state_then_releases_owned_lock(self):
        client = MagicMock()
        lock = client.__enter__.return_value.__getitem__.return_value.__getitem__.return_value
        with patch('accounts.management.commands.deploy_migrate.call_command') as migrate:
            self.run_migration(client)
        self.assertEqual(migrate.call_count, 2)
        self.assertTrue(migrate.call_args_list[1].kwargs['check'])
        self.assertEqual(lock.insert_one.call_args.args[0]['owner'], lock.delete_one.call_args.args[0]['owner'])
