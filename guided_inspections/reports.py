"""Finalize a reviewed inspection and its immutable private PDF together."""
import hashlib
import io
import re
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime

from pymongo import ReturnDocument
from pymongo.errors import PyMongoError
from django.utils import timezone
from PIL import Image, ImageDraw, ImageFont

from inspections import media
from maintenance.housing import coll, transaction
from maintenance.models import Unit, UnitDocument
from maintenance.store import Conflict
from . import store


def date(value):
    if not value:
        return 'Not recorded'
    if isinstance(value, str):
        value = datetime.fromisoformat(value)
    return value.strftime('%b %d, %Y')


def photo_page(source):
    if not source:
        return None
    with Image.open(io.BytesIO(media.retrieve(source['ref']))) as image:
        image.thumbnail((752, 950))
        return image.convert('RGB')


class PDF:
    size = (880, 1120)
    ink = '#142c3f'
    muted = '#4c6577'

    def __init__(self, name):
        self.pages = []
        self.name = name
        self.fonts = {size: ImageFont.load_default(size=size * 2) for size in (16, 20, 28, 38)}
        self.new_page()

    def new_page(self):
        self.page = Image.new('RGB', (self.size[0] * 2, self.size[1] * 2), 'white')
        self.pages.append(self.page)
        self.draw = ImageDraw.Draw(self.page)
        self.y = 46
        self.text('LeaseGuard  /  Inspection report', 20, '#0d766e')
        self.y += 10

    def lines(self, value, size):
        font = self.fonts[size]
        for paragraph in str(value).splitlines():
            current = ''
            # Split long identifiers and unbroken observations as well as normal words.
            for word in re.findall(r'.{1,22}(?:\s+|$)|\S{1,22}|\s+', paragraph):
                if font.getlength(current + word) > 1540 and current:
                    yield current.strip()
                    current = word.lstrip()
                else:
                    current += word
            yield current.strip()

    def text(self, value, size=20, color=None):
        for line in self.lines(value, size):
            if self.y + size + 48 > self.size[1]:
                self.new_page()
            self.draw.text((96, self.y * 2), line, fill=color or self.ink, font=self.fonts[size])
            self.y += size + 9
        self.y += 7

    def evidence(self, label, baseline, current):
        self.new_page()
        self.text(label, 28)
        top = self.y
        for x, title, photo in [(48, 'Move-in baseline', baseline), (456, 'Submitted evidence', current)]:
            self.draw.text((x * 2, top * 2), title, fill=self.ink, font=self.fonts[20])
            self.draw.rectangle((x * 2, (top + 36) * 2, (x + 376) * 2, (top + 511) * 2), fill='#f3f6f8')
            if photo:
                self.page.paste(photo, (x * 2 + (752 - photo.width) // 2, (top + 36) * 2 + (950 - photo.height) // 2))
            else:
                self.draw.text(((x + 18) * 2, (top + 53) * 2), 'No matching photo', fill=self.muted, font=self.fonts[16])
        self.y = top + 534

    def render(self, at, quality=88, scale=1):
        stream = io.BytesIO()
        pages = []
        try:
            for index, original in enumerate(self.pages, 1):
                page = original.copy()
                ImageDraw.Draw(page).text((96, 2144), f'{index} / {len(self.pages)}',
                                           fill=self.muted, font=self.fonts[16])
                if scale != 1:
                    resized = page.resize(tuple(round(n * scale) for n in page.size), Image.Resampling.LANCZOS)
                    page.close()
                    page = resized
                pages.append(page)
            pages[0].save(stream, 'PDF', save_all=True, append_images=pages[1:],
                          title=self.name, resolution=200 * scale, quality=quality,
                          creationDate=at.utctimetuple(), modDate=at.utctimetuple())
            return stream.getvalue()
        finally:
            for page in pages:
                page.close()

    def optimized(self, at):
        # Every pass starts with the original rendered pages and retains all evidence.
        for quality, scale in ((88, 1), (72, 1), (60, 0.85), (48, 0.7)):
            payload = self.render(at, quality=quality, scale=scale)
            if len(payload) <= media.REPORT_MAX_BYTES:
                return payload
        raise ReportTooLarge('The report still exceeds 8 MB after optimization. Your findings and photos are intact. Contact support and retry finalization.')


class ReportTooLarge(Conflict):
    pass


def confirmed_findings(record):
    for comparison in record['comparisons']:
        result = comparison.get('result') or {}
        decisions = comparison.get('finding_decisions') or []
        for index, finding in enumerate(result.get('findings', [])):
            decision = decisions[index] if index < len(decisions) else comparison.get('decision')
            if decision in {'confirmed', 'resolved'} and finding.get('description'):
                yield comparison['photo_id'], finding['description']


def build_pdf(record, job, base):
    compatible = base and base['inspection_id'] != record['public_id'] and (
        base['template_id'], base['template_version']
    ) == (str(record['template_id']), record['template_version'])
    baseline = {(p['step_id'], p['slot']): p for p in base['photos']} if compatible else {}
    comparisons = {c['photo_id']: c for c in record['comparisons']}
    current = {(p['step_id'], p['slot']): p for p in store.active(record)}
    name = f"{record['inspection_type'].capitalize()} inspection report"
    pdf = PDF(name)
    pdf.text(name, 38)
    at = job['at']
    pdf.text(f"Report reference {record['public_id']}", 16, PDF.muted)
    pdf.text(job['address'], 28)
    pdf.text(f"Inspection submitted {date(record.get('submitted_at'))}")
    pdf.text(f"Report generated {date(at)} · {job['reviewer']}")
    pdf.text('Final status: Reviewed')
    pdf.text(f"Active baseline approved {date(base['approved_at'] if base else None)}")
    findings = list(confirmed_findings(record))
    pdf.text('Final inspection summary', 28)
    pdf.text(f'{len(current)} submitted photos · {len(findings)} landlord-confirmed findings')
    pdf.text('AI assists with comparisons. Confirmed findings describe observed condition and do not establish tenant responsibility.', 16, PDF.muted)
    if job['shared_notes']:
        pdf.text('Notes shared with tenant', 28)
        pdf.text(job['shared_notes'])
    try:
        with ThreadPoolExecutor(max_workers=3) as executor:
            for step in record['steps']:
                pairs = []
                for slot in range(step['count']):
                    photo = current.get((step['id'], slot))
                    if not photo:
                        continue
                    comparison = comparisons.get(photo['id'])
                    before = comparison['baseline_photo'] if comparison else baseline.get((step['id'], slot))
                    pairs.append((slot, comparison, executor.submit(photo_page, before), executor.submit(photo_page, photo)))
                for slot, comparison, before, after in pairs:
                    first, second = before.result(), after.result()
                    try:
                        pdf.evidence(f"{step['room']} · Photo {slot + 1}", first, second)
                    finally:
                        for image in (first, second):
                            if image:
                                image.close()
                    photo = current[(step['id'], slot)]
                    for note in photo.get('notes', []):
                        if note.get('kind') == 'observation' and note.get('text'):
                            pdf.text('Tenant observation: ' + note['text'], 16)
                    confirmed = [description for photo_id, description in findings if photo_id == photo['id']]
                    for description in confirmed:
                        pdf.text(f"Landlord-confirmed finding: {description}")
                    result = (comparison or {}).get('result') or {}
                    if not confirmed and result.get('analysis_status') == 'completed' and result.get('classification') == 'none':
                        pdf.text('AI comparison: no change suggested.', 16, PDF.muted)
                    elif not confirmed:
                        pdf.text('No findings confirmed for this photo.', 16, PDF.muted)
        return pdf.optimized(at)
    except (OSError, media.StorageError) as exc:
        raise media.StorageError('Report generation could not retrieve private evidence.') from exc
    finally:
        for page in pdf.pages:
            page.close()


def finalize(record, actor, observations, shared_notes, review_complete):
    if record['status'] not in {'submitted', 'reviewed'}:
        raise Conflict('Report finalization requires an inspection ready for review.')
    if any(c['status'] != 'completed' or not review_complete(c) for c in record['comparisons']):
        raise Conflict('Finish pending analyses and human decisions before finalizing.')
    if any(not isinstance(note, str) or len(note) > 2000 for note in (observations, shared_notes)):
        raise ValueError('Review notes must be at most 2000 characters.')
    if not store.active(record):
        raise Conflict('No submitted photos are available for this report.')

    unit = Unit.objects.select_related('property').get(pk=record['unit_id'])
    collection = store.collection()
    identifier = record['public_id']
    criteria = {'_id': record['_id'], 'revision': record['revision']}
    public_id = f'leaseguard/inspection-reports/{identifier}.pdf'
    payload = None
    job = record.get('report_job')
    if not job:
        base = store.baseline(record)
        at = timezone.now()
        # Mongo stores timestamps to millisecond precision. Use the same precision
        # before reserving the job so later PDF renders produce identical bytes.
        at = at.replace(microsecond=at.microsecond // 1000 * 1000)
        address = ', '.join(filter(None, (unit.property.name,
                            unit.property.city, unit.property.state, unit.property.postal_code)))
        prior_review = next((entry for entry in reversed(record['history'])
                             if entry['action'] == 'review-completed'), {})
        job = dict(at=at, actor=actor.pk, address=f'{address} · Unit {unit.label}',
                   reviewer=prior_review.get('reviewer') or actor.get_full_name() or 'Property manager',
                   observations=observations.strip() or prior_review.get('observations', ''),
                   shared_notes=shared_notes.strip(), baseline_id=base['id'] if base else '')
        # Generate before reserving the snapshot so validation and compression
        # failures leave the review editable.
        payload = render_or_fail(record, job, base)
        job.update(digest=hashlib.sha256(payload).hexdigest(), size=len(payload))
        reserved = collection.find_one_and_update(
            {**criteria, 'report_job': {'$exists': False}},
            {'$set': {'report_job': job}, '$unset': {'report_failed': ''}},
            return_document=ReturnDocument.AFTER,
        )
        if not reserved:
            raise Conflict('Inspection changed. Refresh to retrieve or retry its report.')

    def save(session):
        matched = collection.update_one(
            {**criteria, 'report_job': {'$exists': True}},
            {'$set': data, '$inc': {'revision': 1},
             '$unset': {'report_job': '', 'report_failed': ''}}, session=session,
        )
        if not matched.matched_count:
            raise Conflict('Inspection changed. Refresh to retrieve its finalized report.')
        coll(UnitDocument).insert_one({
            'public_id': identifier, 'inspection_id': identifier,
            'unit_id': unit.pk, 'tenant_id': record['tenant_id'],
            'created_by_id': job['actor'], 'created_at': job['at'],
            'name': f"{record['inspection_type'].capitalize()} inspection report.pdf",
            'kind': 'inspection-report', 'storage_ref': reference,
            'mime_type': 'application/pdf', 'file_size': job['size'],
            'inspection_date': record.get('submitted_at'),
        }, session=session)

    now = timezone.now()
    audit = store.audit(record, 'report-finalized' if record['status'] == 'reviewed' else 'review-completed',
                        job['actor'], observations=job['observations'], shared_notes=job['shared_notes'],
                        reviewer=job['reviewer'], baseline_id=job['baseline_id'])
    data = dict(status='reviewed', reviewed_at=record.get('reviewed_at') or now,
                updated_at=now, history=audit)
    try:
        reference = None
        if payload is None:
            reference = media.recover_report(public_id, job['digest'], job['size'])
            if reference is None:
                from .models import UnitBaseline
                head = store.collection(UnitBaseline).find_one({'unit_id': unit.pk})
                base = next((b for b in (head or {}).get('versions', []) if b['id'] == job['baseline_id']), None)
                payload = render_or_fail(record, job, base)
                if hashlib.sha256(payload).hexdigest() != job['digest']:
                    raise media.StorageError('Prepared report could not be reproduced.')
        if reference is None:
            reference = media.upload_report(public_id, payload)
        transaction(save)
    except (media.StorageError, Conflict, PyMongoError):
        # Keep a recoverable reservation and the deterministic provider address.
        # A lost commit result may already have published the report.
        collection.update_one({**criteria, 'report_job': {'$exists': True}},
                              {'$set': {'report_failed': True}})
        raise
    return {**record, **data, 'revision': record['revision'] + 1, 'report_failed': False}


def render_or_fail(record, job, base):
    try:
        return build_pdf(record, job, base)
    except (ReportTooLarge, media.StorageError):
        store.collection().update_one({'_id': record['_id'], 'revision': record['revision']},
                                      {'$set': {'report_failed': True}})
        raise
