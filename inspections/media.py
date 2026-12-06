"""Private provider operations. Only trusted, server-stored references enter here."""
import hashlib
import io
import re
import time
from datetime import datetime, timedelta, timezone
from urllib.parse import urlsplit, unquote

import requests
from django.conf import settings

MAX_BYTES = 8 * 1024 * 1024


class StorageError(Exception):
    """Sanitized storage failure; never return provider exceptions to clients."""


def configuration():
    try:
        url = urlsplit(settings.CLOUDINARY_URL)
        if (url.scheme != 'cloudinary' or not url.username or not url.password
                or not re.fullmatch(r'[a-zA-Z0-9_-]+', url.hostname or '')
                or url.port or url.path or url.query or url.fragment):
            raise ValueError
        return dict(cloud_name=url.hostname, api_key=unquote(url.username),
                    api_secret=unquote(url.password), secure=True)
    except (ValueError, AttributeError):
        raise StorageError('Private image storage is not configured') from None


def _options(ref):
    if (ref.get('provider') != 'cloudinary' or ref.get('resource_type') != 'image'
            or ref.get('delivery_type') != 'authenticated'
            or not re.fullmatch(r'leaseguard/(?:inspections/[a-f0-9]{32}/(?:baseline|current)|maintenance/[a-f0-9]{32}/[a-f0-9]{64}|guided/[a-f0-9]{32}/[a-f0-9]{64})', ref.get('public_id', ''))):
        raise StorageError('Invalid image reference')
    return dict(configuration(), resource_type='image', type='authenticated')


def upload(ref, data):
    options = _options(ref)
    try:
        import cloudinary.uploader
        result = cloudinary.uploader.upload(
            io.BytesIO(data), public_id=ref['public_id'], overwrite=False,
            unique_filename=False, timeout=20, **options,
        )
        if (result.get('public_id') != ref['public_id'] or not result.get('asset_id')
                or result.get('resource_type') != 'image' or result.get('type') != 'authenticated'
                or result.get('format') != 'jpg'):
            raise StorageError('Unexpected storage response')
        return {**ref, 'asset_id': result['asset_id'], 'format': 'jpg'}
    except Exception:
        raise StorageError('Private photo upload failed') from None


def retrieve(ref):
    options = _options(ref)
    return _retrieve(ref['public_id'], 'jpg', options, MAX_BYTES)


def _retrieve(public_id, extension, options, limit):
    try:
        import cloudinary.utils
        url = cloudinary.utils.private_download_url(
            public_id, extension, expires_at=int(time.time()) + 60, **options,
        )
        parsed = urlsplit(url)
        if parsed.scheme != 'https' or parsed.netloc != 'api.cloudinary.com':
            raise StorageError('Unexpected download origin')
        with requests.Session() as session:
            session.trust_env = False
            with session.get(url, timeout=(5, 20), stream=True, allow_redirects=False) as response:
                if response.status_code != 200:
                    raise StorageError('Private file retrieval failed')
                data = bytearray()
                for chunk in response.iter_content(65536):
                    data.extend(chunk)
                    if len(data) > limit:
                        raise StorageError('Stored file exceeds size limit')
                if not data:
                    raise StorageError('Stored file is empty')
                return bytes(data)
    except Exception:
        raise StorageError('Private file retrieval failed') from None


REPORT_MAX_BYTES = 8_000_000


def _report_options(public_id):
    if not re.fullmatch(r'leaseguard/inspection-reports/[a-f0-9]{32}\.pdf', public_id):
        raise StorageError('Invalid report reference')
    return dict(configuration(), resource_type='raw', type='authenticated')


def _report_reference(asset, public_id, size):
    if (asset.get('public_id') != public_id or not asset.get('asset_id')
            or asset.get('resource_type') != 'raw' or asset.get('type') != 'authenticated'
            or asset.get('bytes') != size):
        raise StorageError('Unexpected report storage response')
    return dict(public_id=public_id, asset_id=asset['asset_id'],
                resource_type='raw', delivery_type='authenticated')


def recover_report(public_id, digest, size):
    options = _report_options(public_id)
    try:
        import cloudinary.api
        from cloudinary.exceptions import NotFound
        try:
            asset = cloudinary.api.resource(public_id, timeout=20, **options)
        except NotFound:
            return None
        reference = _report_reference(asset, public_id, size)
        stored = _retrieve(public_id, '', options, REPORT_MAX_BYTES)
        if hashlib.sha256(stored).hexdigest() != digest:
            raise StorageError('Stored report does not match the prepared report')
        return reference
    except Exception:
        raise StorageError('Private report recovery failed. Retry finalizing the review.') from None


def upload_report(public_id, payload):
    if not 0 < len(payload) <= REPORT_MAX_BYTES:
        raise StorageError('Invalid report size')
    options = _report_options(public_id)
    try:
        import cloudinary.uploader
        asset = cloudinary.uploader.upload(
            io.BytesIO(payload), public_id=public_id, overwrite=False,
            unique_filename=False, timeout=25, **options,
        )
        if asset.get('existing'):
            reference = recover_report(public_id, hashlib.sha256(payload).hexdigest(), len(payload))
            if not reference:
                raise StorageError('Unable to confirm existing report')
            return reference
        return _report_reference(asset, public_id, len(payload))
    except Exception:
        raise StorageError('Private report storage failed. Retry finalizing the review.') from None


def retrieve_report(ref):
    if ref.get('resource_type') != 'raw' or ref.get('delivery_type') != 'authenticated':
        raise StorageError('Invalid report reference')
    public_id = ref['public_id']
    return _retrieve(public_id, '', _report_options(public_id), REPORT_MAX_BYTES)


def delete(ref):
    if ref.get('public_id', '').startswith('leaseguard/guided/'):
        raise StorageError('Guided evidence requires an explicit retention review')
    options = _options(ref)
    try:
        import cloudinary.uploader
        if not ref.get('asset_id') or ref['public_id'].startswith('leaseguard/maintenance/'):
            # Maintenance assets and ambiguous inspection timeouts use provider
            # time, not the intent's clock, before destruction. A delayed provider write cannot shorten
            # the minimum evidence retention period.
            import cloudinary.api
            from cloudinary.exceptions import NotFound
            try:
                asset = cloudinary.api.resource(ref['public_id'], timeout=20, **options)
            except NotFound:
                asset = None
            if asset is not None:
                created = datetime.fromisoformat(asset['created_at'].replace('Z', '+00:00'))
                if created.tzinfo is None or datetime.now(timezone.utc) < created + timedelta(days=90):
                    raise StorageError('Unconfirmed upload has not reached minimum retention')
        result = cloudinary.uploader.destroy(ref['public_id'], invalidate=True, timeout=20, **options)
        if result.get('result') not in {'ok', 'not found'}:
            raise StorageError('Deletion not confirmed')
    except Exception:
        raise StorageError('Private photo deletion failed') from None


def upload_or_recover(ref, data):
    """Recover a timed-out maintenance write at its deterministic content address.

    Never overwrite an existing asset; provider metadata confirms private storage.
    Provider URLs never leave this module.
    """
    options = _options(ref)
    try:
        import cloudinary.api
        from cloudinary.exceptions import NotFound
        try:
            asset = cloudinary.api.resource(ref['public_id'], timeout=20, **options)
        except NotFound:
            return upload(ref, data)
        if (asset.get('public_id') != ref['public_id'] or not asset.get('asset_id')
                or asset.get('resource_type') != 'image' or asset.get('type') != 'authenticated'
                or asset.get('format') != 'jpg'):
            raise StorageError('Invalid recovered asset')
        return {**ref, 'asset_id': asset['asset_id'], 'format': 'jpg'}
    except Exception:
        raise StorageError('Private photo upload failed; retry this photo') from None
