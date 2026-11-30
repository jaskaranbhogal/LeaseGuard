"""Serialize migrations across deploys without paid Render pre-deploy hooks."""
import os
import uuid
from datetime import datetime, timezone

from django.conf import settings
from django.core.management import BaseCommand, CommandError, call_command
from pymongo import MongoClient
from pymongo.errors import DuplicateKeyError


class Command(BaseCommand):
    help = 'Migrate the acknowledged isolated deployment database under a durable MongoDB lock.'

    def handle(self, *args, **options):
        name = settings.DATABASES['default']['NAME']
        acknowledged = os.environ.get('DEPLOYMENT_DATABASE_ACK', '')
        if name != acknowledged or not name.startswith('leaseguard_deployment'):
            raise CommandError('Refusing migrations: acknowledge an isolated leaseguard_deployment database.')
        owner = uuid.uuid4().hex
        with MongoClient(settings.MONGODB_URI, serverSelectionTimeoutMS=10000) as client:
            lock = client[name]['leaseguard_deployment_locks']
            try:
                lock.insert_one({'_id': 'django-migrate', 'owner': owner, 'started_at': datetime.now(timezone.utc)})
            except DuplicateKeyError:
                raise CommandError('Migration lock held. Wait for the other deploy; inspect a crashed migration before manual recovery.') from None
            except Exception:
                raise CommandError('Cannot acquire deployment migration lock. Check Atlas connectivity and database permissions.') from None
            try:
                call_command('migrate', interactive=False, verbosity=0)
                call_command('migrate', check=True, interactive=False, verbosity=0)
            except BaseException:
                # A failure may have partially applied MongoDB DDL. Fail closed;
                # never expire a lock while a migration might still be running.
                raise CommandError('Migration failed. Lock retained for operator inspection; no application workers started.') from None
            else:
                lock.delete_one({'_id': 'django-migrate', 'owner': owner})
        self.stdout.write('Deployment migrations applied and verified.')
