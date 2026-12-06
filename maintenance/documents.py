"""Private unit PDFs. Client uploads are always delivered as attachments."""
import re
import uuid
from pathlib import PurePath

from bson import ObjectId
from django.core import signing
from django.contrib.auth import get_user_model
from django.http import HttpResponse, JsonResponse
from django.urls import reverse
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_GET
from django.utils.http import content_disposition_header

from inspections import media
from inspections.media import MAX_BYTES
from .housing import manager_unit, require_consent
from .models import UnitAssignment, UnitDocument
from .views import endpoint, role, units


def not_found():
    return JsonResponse({'detail': 'Document not found.'}, status=404)


def available(request):
    visible = UnitDocument.objects.filter(unit__in=units(request))
    if role(request) == 'tenant':
        visible = visible.filter(tenant=request.user)
    return visible


def metadata(document):
    return {
        'id': document.public_id, 'unit_id': str(document.unit_id),
        'unit': document.unit.label, 'property': document.unit.property.name,
        'name': document.name, 'kind': document.kind, 'inspection_id': document.inspection_id,
        'property_id': str(document.unit.property_id), 'file_size': document.file_size,
        'inspection_date': document.inspection_date.isoformat() if document.inspection_date else None,
        'mime_type': document.mime_type, 'status': 'available',
        'created_at': document.created_at.isoformat(),
    }


@endpoint(['GET', 'POST'])
def documents(request):
    if request.method == 'GET':
        query = available(request)
        if request.GET.get('unit'):
            query = query.filter(unit_id=ObjectId(request.GET['unit']))
        if request.GET.get('before'):
            query = query.filter(pk__lt=ObjectId(request.GET['before']))
        rows = list(query.defer('content').select_related('unit__property').order_by('-pk')[:51])
        return JsonResponse({'documents': [metadata(row) for row in rows[:50]],
                             'next': str(rows[49].pk) if len(rows) > 50 else None})
    if role(request) != 'landlord':
        return not_found()
    require_consent(request)
    fields = request.POST
    if getattr(request, 'upload_limit_exceeded', False):
        return JsonResponse({'detail': 'Choose a PDF up to 8 MB.'}, status=413)
    unit_id = fields.get('unit_id')
    if not unit_id:
        return JsonResponse({'detail': 'Select a rental unit.'}, status=400)
    unit = manager_unit(request, unit_id)
    if unit is None:
        return not_found()
    upload = request.FILES.get('pdf')
    kind = fields.get('kind')
    if not upload or kind not in {'lease', 'condition-report'}:
        return JsonResponse({'detail': 'Select a PDF and document type.'}, status=400)
    payload = upload.read(MAX_BYTES + 1)
    # Format check only. Treat PDFs as untrusted even when the signature looks valid.
    if not (0 < len(payload) <= MAX_BYTES and re.match(rb'%PDF-[12]\.\d[\r\n]', payload)
            and payload.rstrip().endswith(b'%%EOF')):
        return JsonResponse({'detail': 'Choose a complete PDF up to 8 MB.'}, status=400)
    title = PurePath(upload.name.replace('\\', '/')).stem
    title = ''.join(char for char in title if char.isprintable()).strip()
    assignment = UnitAssignment.objects.filter(unit=unit, active=True).first()
    document = UnitDocument.objects.create(
        public_id=uuid.uuid4().hex, unit=unit, tenant_id=assignment.tenant_id if assignment else None,
        created_by=request.user, content=payload, kind=kind, name=(title[:150] or 'Document') + '.pdf',
    )
    return JsonResponse({'document': metadata(document)}, status=201)


@endpoint(['GET'])
def download(request, document_id):
    document = available(request).filter(public_id=document_id).first()
    if not document:
        return not_found()
    attachment = request.GET.get('download') == '1'
    if request.GET.get('open') == '1':
        # System PDF viewers do not share the native app's session cookie.
        grant = signing.dumps([str(request.user.pk), document_id, attachment], salt='unit-document')
        path = reverse('private-document-open', kwargs={'grant': grant})
        return JsonResponse({'url': path})
    return pdf_response(document, attachment)


@never_cache
@require_GET
def open_document(request, grant):
    try:
        user_id, document_id, attachment = signing.loads(grant, salt='unit-document', max_age=60)
        request.user = get_user_model().objects.get(pk=ObjectId(user_id), is_active=True)
    except (signing.BadSignature, ValueError, get_user_model().DoesNotExist):
        return not_found()
    document = available(request).filter(public_id=document_id).first()
    if not document:
        return not_found()
    try:
        return pdf_response(document, attachment)
    except media.StorageError:
        return JsonResponse({'detail': 'Document unavailable. Open it again from LeaseGuard.'}, status=503)


def pdf_response(document, attachment):
    if document.storage_ref:
        payload = media.retrieve_report(document.storage_ref)
        if len(payload) != document.file_size or not payload.startswith(b'%PDF-'):
            raise media.StorageError('Stored report is incomplete')
    elif document.content:
        payload = bytes(document.content)
    else:
        return not_found()
    response = HttpResponse(payload, content_type='application/pdf')
    response['Content-Disposition'] = content_disposition_header(
        attachment or document.kind != 'inspection-report', document.name,
    )
    response['Cache-Control'] = 'private, no-store'
    response['Referrer-Policy'] = 'no-referrer'
    response['X-Content-Type-Options'] = 'nosniff'
    return response
