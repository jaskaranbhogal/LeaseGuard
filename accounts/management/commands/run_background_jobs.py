import logging
import signal
import time
from django.conf import settings
from django.core.management.base import BaseCommand
from pymongo import MongoClient
from pymongo.write_concern import WriteConcern
from backend.background_jobs import JOBS, run_job


class Command(BaseCommand):
    help = 'Run bounded jobs with durable due times and renewable distributed leases.'
    # Deployment already runs checks; avoid importing the whole HTTP/AI stack in
    # the idle coordinator on the existing memory-constrained web instance.
    requires_system_checks = []

    def handle(self, *args, **options):
        def shutdown(signum, frame):
            raise SystemExit(0)
        signal.signal(signal.SIGTERM, shutdown)
        client = MongoClient(settings.MONGODB_URI, serverSelectionTimeoutMS=5000,
                             connectTimeoutMS=5000, socketTimeoutMS=5000)
        jobs = client[settings.MONGODB_DB_NAME]['leaseguard_background_jobs'].with_options(
            write_concern=WriteConcern(w='majority', wtimeout=5000))
        while True:
            if not settings.DATA_MIGRATION_WRITE_PAUSED:
                for name, (interval, command) in JOBS.items():
                    if name == 'reset' and settings.PASSWORD_RESET_DELIVERY == 'unconfigured':
                        continue
                    try:
                        run_job(jobs, name, command, interval)
                    except Exception as exc:
                        # Never print provider messages, URLs, records or secrets.
                        logging.getLogger(__name__).warning('Background job failed', extra={
                            'safe_event': 'background_job', 'safe_job': name,
                            'safe_result': 'retry', 'safe_error_type': type(exc).__name__})
            time.sleep(10)
