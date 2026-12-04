"""Durable job scheduling; subprocesses never receive credentials in arguments."""
import logging
import os
import subprocess
import sys
import time
from time import monotonic
import uuid
from datetime import datetime, timedelta, timezone

from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError

log = logging.getLogger(__name__)
JOBS = {
    'guided': (300, ['process_guided_inspections', '--limit', '200']),
    'reset': (60, ['send_password_resets', '--once']),
    # Deletion requires separate retention approval; automation only inventories.
    'retention-audit': (86400, ['cleanup_inspection_media', '--dry-run', '--limit', '100']),
}
LEASE_SECONDS = 180
TIMEOUT_SECONDS = 90


def now():
    return datetime.now(timezone.utc)


def claim(collection, name, owner, at):
    try:
        return collection.find_one_and_update(
            {'_id': name, 'next_run': {'$lte': at},
             '$or': [{'lease_until': {'$lte': at}}, {'lease_until': {'$exists': False}}]},
            {'$set': {'owner': owner, 'lease_until': at + timedelta(seconds=LEASE_SECONDS), 'started_at': at}},
            return_document=ReturnDocument.AFTER)
    except DuplicateKeyError:
        return None


def run_job(collection, name, command, interval):
    owner = uuid.uuid4().hex
    at = now()
    collection.update_one({'_id': name}, {'$setOnInsert': {'next_run': at}}, upsert=True)
    if not claim(collection, name, owner, at):
        return False
    process = None
    succeeded = False
    try:
        process = subprocess.Popen([sys.executable, 'manage.py', *command, '--skip-checks'],
                                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                                   start_new_session=True)
        deadline = monotonic() + TIMEOUT_SECONDS
        while process.poll() is None:
            if monotonic() >= deadline:
                raise TimeoutError('job deadline')
            renewed = collection.update_one(
                {'_id': name, 'owner': owner, 'lease_until': {'$gt': now()}},
                {'$set': {'lease_until': now() + timedelta(seconds=LEASE_SECONDS)}})
            if renewed.matched_count != 1:
                raise RuntimeError('job lease lost')
            time.sleep(2)
        succeeded = process.returncode == 0
    finally:
        if process is not None and process.poll() is None:
            import signal
            os.killpg(process.pid, signal.SIGKILL)
            process.wait()
        collection.update_one({'_id': name, 'owner': owner}, {
            '$set': {'next_run': now() + timedelta(seconds=interval if succeeded else 60),
                     'finished_at': now(), 'succeeded': succeeded},
            '$unset': {'owner': '', 'lease_until': ''}})
        log.log(logging.INFO if succeeded else logging.WARNING, 'Background job finished',
                extra={'safe_event': 'background_job', 'safe_job': name,
                       'safe_result': 'success' if succeeded else 'retry'})
    return True
