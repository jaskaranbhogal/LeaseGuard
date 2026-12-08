"""Session/CSRF protected guided workflow. Provider references never leave Django."""
import hashlib
import re
from datetime import datetime, timedelta

from bson import ObjectId
from django.db import IntegrityError
from django.db.models import Q
from django.http import HttpResponse, JsonResponse
from django.utils import timezone

from accounts.models import AccountProfile
from inspections import media
from inspections.services import prepare_image, AIComparisonError
from maintenance.models import Unit, UnitAssignment, MaintenanceRequest
from maintenance.views import endpoint, role, units, body
from maintenance.store import Conflict
from . import reports, store
from .models import InspectionTemplate, GuidedInspection, InspectionNotification, UnitBaseline


def missing():
    return JsonResponse({'detail': 'Inspection not found.'}, status=404)


def scope(request):
    query = {'unit_id': {'$in': list(units(request).values_list('pk', flat=True))}}
    if role(request) == 'tenant':
        query['tenant_id'] = request.user.pk
    elif role(request) != 'landlord':
        query['unit_id'] = {'$in': []}
    return query


def record_for(request, inspection_id):
    if not re.fullmatch(r'[a-f0-9]{32}', inspection_id):
        return None
    return store.collection().find_one({**scope(request), 'public_id': inspection_id})


def notify(record, message, recipient, event):
    key = hashlib.sha256(f"{record['public_id']}:{event}:{recipient}".encode()).hexdigest()
    InspectionNotification.objects.get_or_create(event_key=key, defaults=dict(
        recipient_id=recipient, inspection_id=record['_id'], message=message))


def photo_json(p):
    return {**{k: p[k] for k in ('id', 'step_id', 'slot', 'state')}, 'notes': p.get('notes', [])}


def serialize(record, detail=True, *, landlord=True):
    unit = Unit.objects.select_related('property').get(pk=record['unit_id'])
    due = record['due_at']
    if timezone.is_naive(due):
        due = timezone.make_aware(due)
    result = dict(id=record['public_id'], unit_id=str(unit.pk), unit=unit.label, property=unit.property.name,
                  inspection_type=record['inspection_type'], due_at=due.isoformat(), status=record['status'],
                  overdue=due < timezone.now() and record['status'] in store.EDITABLE,
                  upcoming=timezone.now() <= due <= timezone.now()+timedelta(days=7) and record['status'] in store.EDITABLE,
                  revision=record['revision'], progress=len(store.active(record)),
                  required=sum(s['count'] for s in record['steps']), steps=record['steps'],
                  template_version=record['template_version'], recurrence_days=record['recurrence_days'],
                  submitted_at=record.get('submitted_at'), reviewed_at=record.get('reviewed_at'),
                  finding_count=sum(len((c.get('result') or {}).get('findings', [])) for c in record['comparisons']))
    report_actions = {'assigned', 'submitted', 'retake-requested', 'review-completed', 'baseline-approved', 'report-finalized'}
    result['activity'] = [{key: entry[key] for key in ('action', 'at')}
                          for entry in record['history'] if entry['action'] in report_actions]
    reviewed = record['status'] == 'reviewed'
    if landlord or reviewed:
        approved = dict.fromkeys(reports.confirmed_findings(record))
        result['confirmed_finding_count'] = len(approved)
    else:
        approved = {}
    if landlord or reviewed:
        result['has_comparison'] = any(
            c.get('status') == 'completed' and c.get('baseline_photo') and c.get('current_photo')
            for c in record['comparisons']
        )
    if detail:
        review = next((entry for entry in reversed(record['history'])
                       if entry['action'] in {'review-completed', 'report-finalized'}), {})
        rooms = {step['id']: step['room'] for step in record['steps']}
        photo_rooms = {photo['id']: rooms.get(photo['step_id'], '') for photo in store.active(record)}
        result.update(
            report_failed=landlord and record.get('report_failed', False),
            report_pending=landlord and bool(record.get('report_job')),
            shared_review_notes=review.get('shared_notes', ''),
            confirmed_findings=[dict(room=photo_rooms.get(photo_id, ''), description=description)
                                for photo_id, description in approved
                                if landlord or record['status'] == 'reviewed'],
        )
        from maintenance.models import UnitDocument
        report_at = UnitDocument.objects.filter(inspection_id=record['public_id']).values_list(
            'created_at', flat=True).first() if reviewed else None
        has_report = report_at is not None
        active_base = store.baseline(record)
        base = store.baseline(record, report_at=report_at) if has_report else active_base
        compatible = bool(base and base['inspection_id'] != record['public_id'] and
                          base['template_id'] == str(record['template_id']) and base['template_version'] == record['template_version'])
        result.update(has_report=has_report,
                      active_baseline_id=active_base['id'] if active_base else '',
                      baseline_source_id=active_base['inspection_id'] if active_base else '',
                      baseline_approved_at=base['approved_at'] if base else None,
                      review_observations=review.get('observations', '') if landlord else '',
                      reviewer_name=review.get('reviewer', ''),
                      photos=[photo_json(p) for p in store.active(record)],
                      uploads=[photo_json(p) for p in record['photos'] if p['state'] in {'uploading', 'failed'} and not p.get('replaced_at')],
                      history=record['history'] if landlord else [
                          {key: entry[key] for key in ('action', 'at', 'reason') if key in entry}
                          for entry in record['history'] if entry['action'] in report_actions
                      ], baseline_available=compatible,
                      report_baseline_comparisons={
                          c['photo_id']: {'id': c['id'], 'baseline_photo_id': c['baseline_photo']['id']}
                          for c in record['comparisons'] if c.get('baseline_photo')
                      } if has_report else {},
                      baseline_photos=[photo_json(p) if landlord else {**photo_json(p), 'notes': []}
                                       for p in base['photos']] if compatible else [],
                      comparisons=[{**{k: v for k, v in c.items() if k not in {'baseline_photo', 'current_photo'}},
                                    'baseline_photo_id': c['baseline_photo']['id'], 'current_photo_id': c['current_photo']['id'],
                                    'baseline_notes': c['baseline_photo'].get('notes', []), 'current_notes': c['current_photo'].get('notes', [])}
                                   for c in record['comparisons']] if landlord else [
                                       {k: c.get(k) for k in ('id', 'photo_id', 'status', 'decision', 'maintenance_id')}
                                       | {'result': None}
                                       for c in record['comparisons']
                                       if c.get('decision') == 'confirmed' and record['status'] == 'reviewed'
                                   ])
    if not landlord:
        result.pop('finding_count', None)
    return result


def available_templates(request, unit=None):
    """Saved active unit templates remain usable by the unit's current managers."""
    if role(request) != 'landlord':
        return InspectionTemplate.objects.none()
    unit_ids = [unit.pk] if unit else list(units(request).values_list('pk', flat=True))
    template_ids = []
    for head in store.collection(UnitBaseline).find({'unit_id': {'$in': unit_ids}}):
        base = next((b for b in head['versions'] if b['id'] == head['active_id']), None)
        if base:
            template_ids.append(ObjectId(base['template_id']))
    return InspectionTemplate.objects.filter(Q(owner=request.user) | Q(pk__in=template_ids), active=True)


@endpoint(['GET'])
def options(request):
    eligible = []
    if role(request) == 'landlord':
        for unit in units(request).select_related('property')[:100]:
            base = store.baseline({'unit_id': unit.pk})
            saved = InspectionTemplate.objects.filter(pk=ObjectId(base['template_id'])).first() if base else None
            eligible.append(dict(id=str(unit.pk), label=unit.label, property=unit.property.name,
                                 baseline_template_id=saved.public_id if saved else None,
                                 configured_steps=[dict(id="area-"+hashlib.sha256(a.encode()).hexdigest()[:16], room=a, instructions="Include fixed surfaces and use the same angle as the baseline.", count=1) for a in unit.areas] if unit.areas else store.DEFAULT_STEPS,
                                 tenants=[dict(id=str(a.tenant_id), label=a.tenant.get_full_name() or a.tenant.get_username())
                                          for a in UnitAssignment.objects.filter(unit=unit, active=True).select_related('tenant')[:100]]))
    templates = available_templates(request)
    return JsonResponse({'units': eligible, 'templates': [dict(id=t.public_id, name=t.name, version=t.version, steps=t.steps, editable=t.owner_id == request.user.pk) for t in templates[:100]],
                         'default_steps': store.DEFAULT_STEPS})


@endpoint(['POST'])
def templates(request, template_id=None):
    if role(request) != 'landlord':
        return missing()
    data = body(request)
    name = data.get('name', '')
    if not isinstance(name, str) or not 1 <= len(name.strip()) <= 100:
        raise ValueError('Enter a template name.')
    name = name.strip()
    steps = store.validate_steps(data.get('steps', store.DEFAULT_STEPS))
    owned = InspectionTemplate.objects.filter(owner=request.user, active=True)
    previous = owned.filter(public_id=template_id).first() if template_id else None
    if template_id and not previous:
        return missing()
    if previous:
        if type(data.get('version')) is not int or data['version'] != previous.version:
            raise Conflict('Template changed. Reload it before saving.')
        # Inspection and baseline evidence stores matching template IDs and versions.
        # Preserve both pointers by saving edits as a new named template.
        if previous.name.casefold() == name.casefold():
            raise Conflict('Enter a new name to save this revision without changing historical inspections.')
    if owned.filter(name__iexact=name).exists():
        raise Conflict('A template already uses this name.')
    from pymongo.errors import DuplicateKeyError
    # A unique creation key also protects against simultaneous saves by this owner.
    key = hashlib.sha256(f'{request.user.pk}:{name.casefold()}'.encode()).hexdigest()
    try:
        template = InspectionTemplate.objects.create(
            owner=request.user, name=name, steps=steps, creation_key=key,
            version=(previous.version + 1) if previous else 1,
        )
    except (DuplicateKeyError, IntegrityError):
        raise Conflict('A template already uses this name.') from None
    return JsonResponse({'id': template.public_id}, status=201)


@endpoint(['GET', 'POST'])
def inspections(request):
    if request.method == 'GET':
        query = scope(request)
        before = request.GET.get('before')
        if before:
            query['_id'] = {'$lt': ObjectId(before)}
        records = list(store.collection().find(query).sort('_id', -1).limit(51))
        return JsonResponse({'inspections': [serialize(r, False, landlord=role(request) == 'landlord') for r in records[:50]],
                             'next': str(records[49]['_id']) if len(records) > 50 else None})
    if role(request) != 'landlord':
        return missing()
    data = body(request)
    unit = units(request).filter(pk=ObjectId(data['unit_id'])).first()
    if not unit:
        return missing()
    assignment = UnitAssignment.objects.filter(unit=unit, tenant_id=ObjectId(data['tenant_id']), active=True).first()
    template = available_templates(request, unit).filter(public_id=data['template_id']).first()
    if not assignment or not template or not AccountProfile.objects.filter(user_id=assignment.tenant_id, role='tenant').exists() or data.get('inspection_type') not in store.TYPES:
        raise ValueError
    due = datetime.fromisoformat(data['due_at'].replace('Z', '+00:00'))
    due = due.replace(microsecond=(due.microsecond // 1000) * 1000)  # MongoDB datetime precision
    recurrence = data.get('recurrence_days', 0)
    if timezone.is_naive(due) or type(recurrence) is not int or recurrence not in {0, 30, 90, 180, 365}:
        raise ValueError
    key = data.get('idempotency_key', '')
    if not isinstance(key, str) or not re.fullmatch(r'[a-zA-Z0-9_-]{16,80}', key):
        raise ValueError
    creation_key = hashlib.sha256(f'{request.user.pk}:{key}'.encode()).hexdigest()
    if due < timezone.now() and not GuidedInspection.objects.filter(creation_key=creation_key).exists():
        raise ValueError('Due date must be in the future.')
    values = dict(unit=unit, tenant_id=assignment.tenant_id, landlord=request.user, template=template,
                  template_version=template.version, steps=store.validate_steps(template.steps), due_at=due,
                  inspection_type=data['inspection_type'], recurrence_days=recurrence,
                  history=[dict(action='assigned', actor=str(request.user.pk), at=timezone.now().isoformat())])
    try:
        obj, _ = GuidedInspection.objects.get_or_create(creation_key=creation_key, defaults=values)
    except IntegrityError:
        obj = GuidedInspection.objects.get(creation_key=creation_key)
    if (obj.unit_id != unit.pk or obj.tenant_id != assignment.tenant_id or obj.template_id != template.pk or
            obj.inspection_type != data['inspection_type'] or obj.due_at != due or obj.recurrence_days != recurrence):
        raise Conflict('Creation key already belongs to a different assignment.')
    record = record_for(request, obj.public_id)
    notify(record, 'A photo inspection has been assigned.', record['tenant_id'], 'assigned')
    return JsonResponse({'inspection': serialize(record, landlord=role(request) == 'landlord')}, status=200)


@endpoint(['GET'])
def detail(request, inspection_id):
    record = record_for(request, inspection_id)
    return JsonResponse({'inspection': serialize(record, landlord=role(request) == 'landlord')}) if record else missing()


@endpoint(['POST'])
def upload(request, inspection_id):
    record = record_for(request, inspection_id)
    if not record or role(request) != 'tenant':
        return missing()
    files = request.FILES
    if getattr(request, 'upload_limit_exceeded', False):
        return JsonResponse({'detail': 'Photo exceeds 8 MB.'}, status=413)
    photo = files.get('photo')
    if not photo or len(files) != 1 or len(files.getlist('photo')) != 1 or photo.content_type not in {'image/jpeg', 'image/png'}:
        raise ValueError
    try:
        data = prepare_image(photo, int(request.POST.get('rotation', '0')))
    except AIComparisonError:
        return JsonResponse({'detail': 'Use JPEG/PNG photos under 8 MB and 20 megapixels.'}, status=400)
    store.check_revision(record, int(request.POST.get('revision', '-1')))
    record = store.upload(record, request.POST.get('step_id'), int(request.POST.get('slot', '-1')), data, request.user.pk)
    return JsonResponse({'inspection': serialize(record, landlord=role(request) == 'landlord')})


@endpoint(['GET'])
def photo(request, inspection_id, photo_id):
    record = record_for(request, inspection_id)
    if not record:
        return missing()
    # Historical evidence remains accessible only within the authorized record.
    photos = record['photos']
    if request.GET.get('baseline') == '1':
        from maintenance.models import UnitDocument
        report_at = UnitDocument.objects.filter(inspection_id=record['public_id']).values_list(
            'created_at', flat=True).first() if record['status'] == 'reviewed' else None
        base = store.baseline(record, report_at=report_at)
        photos = base['photos'] if base and base['inspection_id'] != record['public_id'] and base['template_id'] == str(record['template_id']) and base['template_version'] == record['template_version'] else []
    if request.GET.get('comparison'):
        comparison = next((c for c in record['comparisons'] if c['id'] == request.GET['comparison']), None)
        photos = [comparison['baseline_photo'], comparison['current_photo']] if comparison else []
    evidence = next((p for p in photos if p['id'] == photo_id and p['state'] == 'ready'), None)
    if not evidence:
        return missing()
    response = HttpResponse(media.retrieve(evidence['ref']), content_type='image/jpeg')
    response['Cache-Control'] = 'private, no-store'
    response['X-Content-Type-Options'] = 'nosniff'
    return response


@endpoint(['POST'])
def action(request, inspection_id, action):
    record = record_for(request, inspection_id)
    if not record:
        return missing()
    data = body(request)
    actor = request.user.pk
    landlord = role(request) == 'landlord'
    if action == 'notes':
        store.check_revision(record, data.get('revision'))
        kind = data.get('kind', 'observation')
        if role(request) != 'tenant' or kind != 'observation':
            return JsonResponse({'detail': 'Tenant observations only.'}, status=403)
        record = store.annotate(record, data.get('photo_id'), data.get('note'), kind, actor)
    elif action == 'maintenance-draft' and role(request) == 'tenant':
        if record['status'] not in {'submitted', 'reviewed'}:
            raise Conflict('Submit the inspection before creating maintenance follow-up.')
        comparison = next((c for c in record['comparisons'] if c['id'] == data.get('comparison_id') and c.get('decision') == 'confirmed'), None)
        if not comparison:
            raise Conflict('A confirmed finding is required.')
        key = hashlib.sha256(f"guided-maintenance:{record['public_id']}:{comparison['id']}".encode()).hexdigest()
        # Reuse private references, preserving their original retention metadata.
        # Deduplicate identical bytes to preserve maintenance photo semantics.
        references = {p['ref']['sha256']: p for p in store.active(record)}
        photos = [dict(id=digest, state='ready', ref=p['ref']) for digest, p in references.items()]
        current = comparison['current_photo']
        step = next(s for s in record['steps'] if s['id'] == current['step_id'])
        draft, _ = MaintenanceRequest.objects.get_or_create(creation_key=key, defaults=dict(
            tenant=request.user, unit_id=record['unit_id'], area=step['room'],
            description='Follow-up for a confirmed inspection finding. Please describe the requested repair.',
            photos=photos, history=[dict(action='inspection-follow-up', inspection_id=record['public_id'], comparison_id=comparison['id'], at=timezone.now().isoformat())]))
        if draft.status == 'discarded':
            raise Conflict('This follow-up draft was discarded. Start a new maintenance request.')
        return JsonResponse({'maintenance_id': draft.public_id})
    elif action == 'discard-draft' and role(request) == 'tenant':
        store.check_revision(record, data.get('revision'))
        record = store.discard_move_in_draft(record, actor)
    elif action == 'submit' and role(request) == 'tenant':
        if record['status'] not in {'submitted', 'reviewed'}:
            store.check_revision(record, data.get('revision'))
        record = store.submit(record, actor)
        notify(record, 'An inspection is ready for review.', record['landlord_id'], 'submitted-event:' + next(h['at'] for h in reversed(record['history']) if h['action'] == 'submitted'))
    elif landlord and action == 'approve-baseline':
        store.check_revision(record, data.get('revision'))
        record = store.approve(record, actor, data.get('supersedes', ''))
        notify(record, 'Your move-in baseline has been approved.', record['tenant_id'], 'baseline-approved:' + next(h['at'] for h in reversed(record['history']) if h['action'] in {'baseline-approved', 'review-completed'}))
    elif landlord and action == 'compare':
        if record.get('report_job'):
            raise Conflict('Retry the prepared report before running another comparison.')
        store.check_revision(record, data.get('revision'))
        record = store.compare(record, data.get('photo_id'), actor)
        notify_high_severity(record)
    elif landlord and action in {'finalize', 'finalize-report'}:
        from maintenance.models import UnitDocument
        if not UnitDocument.objects.filter(inspection_id=record['public_id']).exists():
            store.check_revision(record, data.get('revision'))
            record = reports.finalize(record, request.user, data.get('observations', ''),
                                      data.get('shared_notes', ''), review_complete)
        review = next((entry for entry in reversed(record['history'])
                       if entry['action'] in {'review-completed', 'report-finalized'}), None)
        if review:
            notify(record, 'Your inspection report is available.', record['tenant_id'],
                   'review-completed:' + review['at'])
    elif landlord and action in {'retake', 'decision', 'maintenance'}:
        store.check_revision(record, data.get('revision'))
        if record.get('report_job'):
            raise Conflict('Retry the prepared report before changing this review.')
        if record['status'] != 'submitted' and not (action == 'decision' and data.get('decision') == 'resolved' and record['status'] == 'reviewed'):
            raise Conflict('Review requires a submitted inspection.')
        if any(c['status'] == 'pending' for c in record['comparisons']) and action == 'retake':
            raise Conflict('Analysis is pending. Refresh before requesting a retake.')
        if action == 'retake':
            reason = data.get('reason', '').strip()
            if not 1 <= len(reason) <= 1000:
                raise ValueError
            record = store.change(record, dict(status='retake', history=store.audit(record, 'retake-requested', actor, reason=reason)))
            notify(record, 'A retake has been requested. Open the inspection for details.', record['tenant_id'], 'retake-requested:' + record['history'][-1]['at'])
        else:
            comparison = next((c for c in record['comparisons'] if c['id'] == data.get('comparison_id')), None)
            if not comparison or comparison['status'] != 'completed':
                raise Conflict('Completed comparison required.')
            if action == 'decision':
                decision = data.get('decision')
                if decision not in {'confirmed', 'dismissed', 'manual-review', 'resolved'}:
                    raise ValueError
                count = len((comparison.get('result') or {}).get('findings', []))
                decisions = comparison.get('finding_decisions', [comparison.get('decision')] * count)
                index = data.get('finding_index')
                if index is not None and (type(index) is not int or not 0 <= index < count):
                    raise ValueError('Invalid finding index.')
                previous = decisions[index] if index is not None else comparison.get('decision')
                if decision == 'resolved' and previous not in {'confirmed', 'resolved'}:
                    raise Conflict('Only a confirmed finding can be marked resolved.')
                if index is None:
                    decisions = [decision] * count
                    aggregate = decision
                else:
                    decisions = list(decisions)
                    decisions[index] = decision
                    aggregate = decisions[0] if len(set(decisions)) == 1 else None
                comparisons = [{**c, 'decision': aggregate, 'finding_decisions': decisions}
                               if c['id'] == comparison['id'] else c for c in record['comparisons']]
                record = store.change(record, dict(comparisons=comparisons, history=store.audit(
                    record, decision, actor, comparison_id=comparison['id'], finding_index=index)))
            else:
                # Link an existing tenant-submitted request; never bypass its
                # ownership, submission validation or 5–20-photo requirement.
                maintenance = MaintenanceRequest.objects.filter(public_id=data.get('maintenance_id'), unit_id=record['unit_id'], tenant_id=record['tenant_id']).first()
                if not maintenance or maintenance.status in {'draft', 'discarded'} or comparison.get('decision') != 'confirmed':
                    raise Conflict('Choose a submitted maintenance request from this tenant and unit for a confirmed finding.')
                comparisons = [{**c, 'maintenance_id': maintenance.public_id} if c['id'] == comparison['id'] else c for c in record['comparisons']]
                record = store.change(record, dict(comparisons=comparisons, history=store.audit(record, 'maintenance-linked', actor, comparison_id=comparison['id'], maintenance_id=maintenance.public_id)))
    else:
        return missing()
    return JsonResponse({'inspection': serialize(record, landlord=role(request) == 'landlord')})


@endpoint(['GET', 'POST'])
def notifications(request):
    allowed_units = list(units(request).values_list('pk', flat=True))
    guided_scope = Q(inspection__unit_id__in=allowed_units)
    if role(request) == 'tenant':
        guided_scope &= Q(inspection__tenant=request.user)
    allowed = guided_scope
    # Older native clients only understand inspection links. New clients opt in
    # explicitly; never give an old APK an empty inspection target.
    if role(request) == 'landlord' and request.GET.get('include_maintenance') == '1':
        allowed |= Q(maintenance_request__unit_id__in=allowed_units)
    authorized = InspectionNotification.objects.filter(recipient=request.user).filter(allowed)
    if request.method == 'GET' and request.GET.get('count_only') == '1':
        return JsonResponse({'unread_count': authorized.filter(read_at__isnull=True).count()})
    if request.method == 'POST':
        data = body(request)
        target = authorized.filter(event_key=data.get('id')).first()
        if target is None:
            return missing()
        if target.read_at is None:
            # MongoDB update cannot use a joined filter; authorize first, then
            # update the recipient-scoped document by its primary key.
            InspectionNotification.objects.filter(pk=target.pk, recipient=request.user, read_at__isnull=True).update(read_at=timezone.now())
    records = authorized.order_by('-created_at')[:100]
    return JsonResponse({'unread_count': authorized.filter(read_at__isnull=True).count(),
                        'notifications': [dict(id=n.event_key, inspection_id=n.inspection.public_id if n.inspection_id else '',
                                                maintenance_request_id=n.maintenance_request.public_id if n.maintenance_request_id else '', message=n.message,
                                                created_at=n.created_at.isoformat(), read=n.read_at is not None) for n in records]})


def notify_high_severity(record):
    for comparison in record['comparisons']:
        result = comparison.get('result') or {}
        if (comparison['status'] == 'completed' and result.get('analysis_status') == 'completed'
                and result.get('classification') == 'damage' and result.get('severity') == 'high'
                and result.get('confidence') in {'medium', 'high'} and result.get('same_area') is True
                and result.get('photo_quality') == 'good'):
            unit = Unit.objects.select_related('property').get(pk=record['unit_id'])
            managers = unit.property.managers.filter(account_profile__role='landlord')
            for manager in managers:
                notify(record, 'Unverified high-severity AI finding requires landlord review.',
                       manager.pk, 'ai-high:' + comparison['id'])


def review_complete(comparison):
    count = len((comparison.get('result') or {}).get('findings', []))
    decisions = comparison.get('finding_decisions', [])
    return comparison.get('decision') is not None or (
        count > 0 and len(decisions) == count and all(d in {'confirmed', 'dismissed', 'manual-review', 'resolved'} for d in decisions))
