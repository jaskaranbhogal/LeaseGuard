"""Recipient-scoped, deduplicated in-app maintenance alerts."""
import hashlib
from guided_inspections.models import InspectionNotification
from guided_inspections.notification_email import send_notification_email
from maintenance.models import Unit


def notify_submitted(record):
    if record['status'] == 'draft':
        return
    unit = Unit.objects.filter(pk=record['unit_id']).first()
    if unit is None:
        return
    for recipient in unit.property.managers.all():
        key = hashlib.sha256(f"maintenance:{record['public_id']}:submitted:{recipient.pk}".encode()).hexdigest()
        message = 'New maintenance request: ' + record['area'][:100]
        _, created = InspectionNotification.objects.get_or_create(event_key=key, defaults={
            'recipient_id': recipient.pk, 'maintenance_request_id': record['_id'], 'message': message})
        if created:
            send_notification_email(recipient.pk, message)


def reconcile_submitted(limit=100):
    from maintenance import store
    records = store.collection()
    state = records.database['leaseguard_background_jobs']
    bookmark = state.find_one({'_id': 'maintenance-alert-cursor'}) or {}
    query = {'status': {'$in': ['submitted', 'in-review', 'in-progress', 'resolved']}}
    if bookmark.get('cursor') is not None:
        query['_id'] = {'$gt': bookmark['cursor']}
    last = None
    count = 0
    for record in records.find(query).sort('_id', 1).limit(limit):
        notify_submitted(record)
        last = record['_id']
        count += 1
    state.update_one({'_id': 'maintenance-alert-cursor'}, {'$set': {'cursor': last}}, upsert=True)
    return count
