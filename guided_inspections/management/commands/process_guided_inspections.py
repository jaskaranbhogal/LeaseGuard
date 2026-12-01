from django.core.management.base import BaseCommand
from guided_inspections.operations import reconcile
from guided_inspections import store


class Command(BaseCommand):
    help = 'Reconcile bounded batches of persisted notifications and recurring assignments; never calls Gemini.'

    def add_arguments(self, parser):
        parser.add_argument('--limit', type=int, default=200)

    def handle(self, *args, **options):
        state = store.collection().database['leaseguard_background_jobs']
        bookmark = state.find_one({'_id': 'guided-cursor'}) or {}
        progress = []
        count = reconcile(max(1, min(options['limit'], 10000)), bookmark.get('cursor'), progress.append)
        # Only checkpoint after a whole successful batch; failures retry the
        # previous batch. Notifications/recurrences use their existing unique keys.
        state.update_one({'_id': 'guided-cursor'}, {'$set': {'cursor': progress[-1] if progress else None}}, upsert=True)
        from maintenance.notifications import reconcile_submitted
        alerts = reconcile_submitted(100)
        self.stdout.write(f'Processed {count} inspections and {alerts} maintenance records.')
