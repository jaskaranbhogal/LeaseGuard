"""Scheduler concurrency/failure tests use only the isolated local test database."""
from datetime import timedelta
from unittest.mock import Mock, patch
from django.test import SimpleTestCase
from pymongo import MongoClient
from django.conf import settings
from backend import background_jobs as jobs


class JobLockTests(SimpleTestCase):
    def setUp(self):
        self.client = MongoClient(settings.MONGODB_URI)
        self.collection = self.client['test_leaseguard_jobs']['locks']
        self.collection.delete_many({})

    def tearDown(self):
        self.collection.delete_many({})
        self.client.close()

    def test_only_one_worker_claims_and_expired_leases_recover(self):
        at = jobs.now()
        self.collection.insert_one({'_id': 'synthetic', 'next_run': at})
        self.assertTrue(jobs.claim(self.collection, 'synthetic', 'first', at))
        self.assertIsNone(jobs.claim(self.collection, 'synthetic', 'second', at))
        self.assertTrue(jobs.claim(self.collection, 'synthetic', 'second', at + timedelta(seconds=181)))
        # A previous owner's completion cannot clear its replacement's lock.
        result = self.collection.update_one({'_id': 'synthetic', 'owner': 'first'}, {'$unset': {'owner': ''}})
        self.assertEqual(result.matched_count, 0)

    def test_success_persists_due_time_across_worker_restarts(self):
        process = Mock(returncode=0); process.poll.return_value = 0
        with patch.object(jobs.subprocess, 'Popen', return_value=process) as spawn:
            self.assertTrue(jobs.run_job(self.collection, 'synthetic', ['synthetic-command'], 300))
            self.assertFalse(jobs.run_job(self.collection, 'synthetic', ['synthetic-command'], 300))
        self.assertEqual(spawn.call_count, 1)
        state = self.collection.find_one({'_id': 'synthetic'})
        self.assertTrue(state['succeeded']); self.assertNotIn('owner', state)

    def test_failure_retries_and_never_persists_command_output(self):
        process = Mock(returncode=1); process.poll.return_value = 1
        with patch.object(jobs.subprocess, 'Popen', return_value=process):
            jobs.run_job(self.collection, 'synthetic', ['synthetic-command'], 86400)
        state = self.collection.find_one({'_id': 'synthetic'})
        self.assertFalse(state['succeeded'])
        self.assertNotIn('output', state)
        self.assertLess(state['next_run'].replace(tzinfo=jobs.timezone.utc), jobs.now() + timedelta(seconds=65))

    def test_deadline_kills_child_before_releasing_lease(self):
        process = Mock(pid=1234); process.poll.return_value = None
        with patch.object(jobs.subprocess, 'Popen', return_value=process), \
             patch.object(jobs, 'monotonic', side_effect=[0, 100]), \
             patch.object(jobs.os, 'killpg') as kill:
            with self.assertRaises(TimeoutError):
                jobs.run_job(self.collection, 'synthetic', ['synthetic-command'], 300)
        kill.assert_called_once(); process.wait.assert_called_once()
        self.assertNotIn('owner', self.collection.find_one({'_id': 'synthetic'}))

    def test_retention_job_is_explicitly_non_destructive(self):
        self.assertIn('--dry-run', jobs.JOBS['retention-audit'][1])
        self.assertNotIn('--execute', jobs.JOBS['retention-audit'][1])

    def test_lease_loss_kills_child_and_does_not_clear_other_owner(self):
        process = Mock(pid=1234); process.poll.return_value = None
        collection = Mock()
        collection.find_one_and_update.return_value = {'owner': 'synthetic'}
        collection.update_one.return_value = Mock(matched_count=0)
        with patch.object(jobs.subprocess, 'Popen', return_value=process), \
             patch.object(jobs.os, 'killpg') as kill:
            with self.assertRaisesRegex(RuntimeError, 'lease lost'):
                jobs.run_job(collection, 'synthetic', ['synthetic-command'], 300)
        kill.assert_called_once()
        final_filter = collection.update_one.call_args.args[0]
        self.assertIn('owner', final_filter)


class JobLoggingTests(SimpleTestCase):
    def test_job_status_is_useful_without_free_form_secrets(self):
        import logging
        from backend.logging import SafeProductionFormatter
        record = logging.LogRecord('scheduler', logging.INFO, '', 0,
                                   'private@example.invalid token=synthetic-private', (), None)
        record.safe_event = 'background_job'
        record.safe_job = 'guided'
        record.safe_result = 'success'
        formatter = SafeProductionFormatter()
        self.assertIn('job=guided result=success', formatter.format(record))
        self.assertNotIn('private', formatter.format(record))
        record.safe_job = 'private@example.invalid'
        record.safe_result = 'synthetic-private'
        self.assertNotIn('private', formatter.format(record))
