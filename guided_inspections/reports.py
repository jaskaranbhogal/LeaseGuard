"""Finalize a reviewed inspection and its immutable private PDF together."""
import io
import re
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from itertools import zip_longest

from bson import Binary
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
        image.thumbnail((376, 475))
        return image.convert('RGB')


class PDF:
    size = (880, 1120)
    ink = '#142c3f'
    muted = '#4c6577'

    def __init__(self, name):
        self.pages = []
        self.name = name
        self.fonts = {size: ImageFont.load_default(size=size) for size in (16, 20, 28, 38)}
        self.new_page()

    def new_page(self):
        self.page = Image.new('RGB', self.size, 'white')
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
                if font.getlength(current + word) > 770 and current:
                    yield current.strip()
                    current = word.lstrip()
                else:
                    current += word
            yield current.strip()

    def text(self, value, size=20, color=None):
        for line in self.lines(value, size):
            if self.y + size + 24 > self.size[1]:
                self.new_page()
            self.draw.text((48, self.y), line, fill=color or self.ink, font=self.fonts[size])
            self.y += size + 9
        self.y += 7

    def evidence(self, label, baseline, current):
        self.new_page()
        self.text(label, 28)
        top = self.y
        for x, title, photo in [(48, 'Move-in baseline', baseline), (456, 'Submitted evidence', current)]:
            self.draw.text((x, top), title, fill=self.ink, font=self.fonts[20])
            self.draw.rectangle((x, top + 36, x + 376, top + 511), fill='#f3f6f8')
            if photo:
                self.page.paste(photo, (x + (376 - photo.width) // 2, top + 36 + (475 - photo.height) // 2))
            else:
                self.draw.text((x + 18, top + 53), 'No matching photo', fill=self.muted, font=self.fonts[16])
        self.y = top + 534

    def render(self):
        stream = io.BytesIO()
        try:
            self.pages[0].save(stream, 'PDF', save_all=True, append_images=self.pages[1:],
                               title=self.name, resolution=100, quality=65)
            if stream.tell() > media.MAX_BYTES:
                raise Conflict('The PDF exceeded the document size limit. No report was saved.')
            return stream.getvalue()
        finally:
            for page in self.pages:
                page.close()


def build_pdf(record, unit, reviewer, observations, reviewed_at):
    base = store.baseline(record)
    compatible = base and base['inspection_id'] != record['public_id'] and (
        base['template_id'], base['template_version']
    ) == (str(record['template_id']), record['template_version'])
    baseline = {(p['step_id'], p['slot']): p for p in base['photos']} if compatible else {}
    comparisons = {c['photo_id']: c for c in record['comparisons']}
    current = {(p['step_id'], p['slot']): p for p in store.active(record)}
    name = f"{record['inspection_type'].capitalize()} inspection report"
    pdf = PDF(name)
    pdf.text(name, 38)
    locality = ' '.join(filter(None, (unit.property.city, unit.property.state, unit.property.postal_code)))
    pdf.text(' · '.join(filter(None, (unit.property.name, locality, unit.label))), 28)
    pdf.text(f"Inspection submitted {date(record.get('submitted_at'))}")
    pdf.text(f"Final review {date(reviewed_at)} · {reviewer}")
    pdf.text(f"Active baseline approved {date(base['approved_at'] if base else None)}")
    pdf.text('Confirmed findings record observed condition. They do not establish tenant responsibility.', 16, PDF.muted)
    if observations:
        pdf.text('Landlord observations', 28)
        pdf.text(observations)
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
                    pdf.evidence(f"{step['room']} · Photo {slot + 1}", before.result(), after.result())
                    result = (comparison or {}).get('result') or {}
                    findings = result.get('findings', [])
                    decisions = (comparison or {}).get('finding_decisions') or [(comparison or {}).get('decision')] * len(findings)
                    confirmed = [item for item, decision in zip_longest(findings, decisions)
                                 if item and decision in {'confirmed', 'resolved'}]
                    for finding in confirmed:
                        severity = result.get('severity')
                        pdf.text(f"Confirmed: {finding.get('description') or 'Observed change'}")
                        if severity in {'low', 'medium', 'high'}:
                            pdf.text(f"Suggested severity: {severity}", 16, PDF.muted)
                    if comparison and result.get('analysis_status') == 'completed' and result.get('classification') == 'none':
                        pdf.text('No change suggested by AI.', 16, PDF.muted)
                    elif not confirmed:
                        pdf.text('No findings confirmed for this photo.', 16, PDF.muted)
        return pdf.render()
    except (OSError, media.StorageError) as exc:
        raise media.StorageError('Report generation could not retrieve private evidence.') from exc
    finally:
        for page in pdf.pages:
            page.close()


def finalize(record, actor, observations, review_complete):
    if record['status'] != 'submitted':
        raise Conflict('Report finalization requires an inspection ready for review.')
    if any(c['status'] != 'completed' or not review_complete(c) for c in record['comparisons']):
        raise Conflict('Finish all pending analyses and human decisions before finalizing.')
    if not isinstance(observations, str) or len(observations) > 2000:
        raise ValueError('Observations must be at most 2000 characters.')
    if not store.active(record):
        raise Conflict('No submitted photos are available for this report.')
    unit = Unit.objects.select_related('property').get(pk=record['unit_id'])
    at = timezone.now()
    reviewer = actor.get_full_name() or 'Property manager'
    payload = build_pdf(record, unit, reviewer, observations.strip(), at)
    data = dict(status='reviewed', reviewed_at=at, updated_at=at,
                history=store.audit(record, 'review-completed', actor.pk, observations=observations.strip(), reviewer=reviewer))
    name = f"{record['inspection_type'].capitalize()} inspection report.pdf"

    def save(session):
        # Lock the source revision and store the PDF in the same transaction.
        matched = store.collection().update_one(
            {'_id': record['_id'], 'revision': record['revision'], 'status': 'submitted'},
            {'$set': data, '$inc': {'revision': 1}}, session=session,
        )
        if not matched.matched_count:
            raise Conflict('Inspection changed. Refresh before finalizing again.')
        coll(UnitDocument).insert_one({
            'public_id': record['public_id'], 'inspection_id': record['public_id'],
            'unit_id': unit.pk, 'tenant_id': record['tenant_id'],
            'created_by_id': actor.pk, 'created_at': at, 'name': name,
            'kind': 'inspection-report', 'content': Binary(payload),
        }, session=session)

    transaction(save)
    return {**record, **data, 'revision': record['revision'] + 1}
