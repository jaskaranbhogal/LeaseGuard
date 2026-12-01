"""Insert-only MongoDB preservation; reports and BSON backups are private artifacts.

Run with venv/bin/python scripts/data_preservation.py --help. No command drops,
replaces or updates an application record. Live apply requires a reviewed plan
fingerprint and explicit --approved-live-cutover; stop application writes first.
"""
import argparse
import hashlib
import json
import os
import re
from datetime import datetime, timezone
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'backend.settings')
import django
django.setup()
from bson import BSON, ObjectId, decode_all, json_util
from django.apps import apps
from django.conf import settings
from django.db.models import NOT_PROVIDED
from pymongo import MongoClient
from pymongo.read_concern import ReadConcern
from pymongo.write_concern import WriteConcern

TEMPORARY = {'django_session', 'accounts_passwordresetrequest', 'maintenance_api_usage',
             'inspection_ai_usage', 'leaseguard_deployment_locks', 'invitation_email_usage'}
METADATA = {'django_migrations', 'django_content_type', 'auth_permission', 'django_admin_log'}
MODELS = {m._meta.db_table: m for m in apps.get_models(include_auto_created=True)}
DURABLE = set(MODELS) - TEMPORARY - METADATA | {'inspection_comparisons'}


def fingerprint(value):
    return hashlib.sha256(json_util.dumps(value, sort_keys=True).encode()).hexdigest()


def private_json(path, value):
    path = Path(path)
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    with os.fdopen(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), 'w') as f:
        f.write(json_util.dumps(value, indent=2, sort_keys=True))


def snapshot(db, session=None, names=None):
    if names is None:
        names = db.list_collection_names()
    return {n: list(db[n].find({}, session=session)) for n in sorted(names)}


def backup(db, root, session, catalog):
    folder = root / db.name
    folder.mkdir(mode=0o700)
    manifest = {'database': db.name, 'created_at': datetime.now(timezone.utc), 'collections': {}}
    for n in sorted(catalog):
        if not re.fullmatch(r'[A-Za-z0-9_.-]+', n): raise ValueError('Unsupported collection name in backup.')
        raw = b''.join(BSON.encode(d) for d in db[n].find({}, session=session))
        with os.fdopen(os.open(folder / (n + '.bson'), os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), 'wb') as f:
            f.write(raw)
        manifest['collections'][n] = {'count': len(decode_all(raw)), 'sha256': hashlib.sha256(raw).hexdigest(),
                                      'indexes': catalog[n]}
    private_json(folder / 'manifest.json', manifest)
    return manifest


def read_backup(folder):
    meta = json_util.loads((folder / 'manifest.json').read_text())
    data = {}
    for n, info in meta['collections'].items():
        if not re.fullmatch(r'[A-Za-z0-9_.-]+', n): raise ValueError('Unsupported collection name in backup manifest.')
        raw = (folder / (n + '.bson')).read_bytes()
        if hashlib.sha256(raw).hexdigest() != info['sha256']:
            raise ValueError('Backup checksum mismatch.')
        data[n] = decode_all(raw)
        if len(data[n]) != info['count']:
            raise ValueError('Backup count mismatch.')
    return meta, data


def normalized(name, doc):
    # Only deterministic, additive Django defaults. Never rewrite IDs, identity,
    # passwords, dates or application content. Missing required fields block.
    doc = dict(doc)
    missing = []
    model = MODELS.get(name)
    if model:
        for field in model._meta.local_fields:
            key = '_id' if field.primary_key else field.column
            if key in doc: continue
            if field.default is not NOT_PROVIDED and (not callable(field.default) or field.default in (list, dict)):
                doc[key] = field.get_default()
            elif field.null:
                doc[key] = None
            else:
                missing.append(key)
    return doc, missing


def plan(source, destination, source_name, destination_name, indexes):
    proposed = {n: list(rows) for n, rows in destination.items()}
    report = {'source': source_name, 'destination': destination_name, 'collections': {}, 'conflicts': [],
              'insertions': {}, 'source_fingerprint': fingerprint(source), 'destination_fingerprint': fingerprint(destination)}
    for name in sorted(source.keys() | destination.keys()):
        rows = source.get(name, [])
        dest = {fingerprint(d['_id']): d for d in destination.get(name, [])}
        info = {'source': len(rows), 'destination': len(dest), 'missing': 0, 'identical': 0, 'conflicting': 0,
                'classification': 'temporary' if name in TEMPORARY else 'metadata' if name in METADATA else 'durable' if name in DURABLE else 'unknown'}
        report['collections'][name] = info
        if info['classification'] != 'durable':
            if rows and info['classification'] == 'unknown': report['conflicts'].append({'collection': name, 'reason': 'unknown_collection_requires_review'})
            continue
        for raw in rows:
            old = dest.get(fingerprint(raw['_id']))
            doc, missing = normalized(name, raw)
            if missing:
                report['conflicts'].append({'collection': name, 'id': raw['_id'], 'reason': 'missing_required_fields', 'fields': missing})
            if old is not None:
                if fingerprint(doc) == fingerprint(old): info['identical'] += 1
                else:
                    info['conflicting'] += 1
                    report['conflicts'].append({'collection': name, 'id': raw['_id'], 'reason': 'different_document_same_id'})
            else:
                info['missing'] += 1
                report['insertions'].setdefault(name, []).append(doc)
                proposed.setdefault(name, []).append(doc)
    # Validate every FK, including M2M tables, against the resulting union.
    ids = {n: {fingerprint(d['_id']) for d in rows} for n, rows in proposed.items()}
    for name, rows in proposed.items():
        model = MODELS.get(name)
        if not model: continue
        for field in model._meta.local_fields:
            if not field.is_relation or not field.related_model: continue
            target = field.related_model._meta.db_table
            for doc in rows:
                value = doc.get(field.column)
                if value is not None and fingerprint(value) not in ids.get(target, set()):
                    report['conflicts'].append({'collection': name, 'id': doc['_id'], 'reason': 'missing_reference', 'field': field.column, 'target': target})
    # Validate actual unique indexes; never deduplicate by email alone.
    for name, rows in proposed.items():
        for index in indexes.get(name, []):
            if not index.get('unique'): continue
            partial = index.get('partialFilterExpression', {})
            types = {'string': str, 'objectId': ObjectId, 'bool': bool, 'int': int, 'long': int}
            if any(not isinstance(rule, dict) or set(rule) != {'$type'} or rule['$type'] not in types for rule in partial.values()):
                if report['insertions'].get(name):
                    report['conflicts'].append({'collection': name, 'reason': 'unsupported_partial_unique_index', 'index': index['name']})
                continue
            fields = list(index['key'])
            seen = {}
            for doc in rows:
                if any(not isinstance(doc.get(k), types[rule['$type']]) for k, rule in partial.items()): continue
                values = [doc.get(k) for k in fields]
                if index.get('sparse') and all(k not in doc for k in fields): continue
                key = fingerprint(values)
                if key in seen and seen[key] != doc['_id']:
                    report['conflicts'].append({'collection': name, 'id': doc['_id'], 'other_id': seen[key], 'reason': 'unique_index_collision', 'index': index['name']})
                seen[key] = doc['_id']
    user_ids = {str(d['_id']) for d in proposed.get('auth_user', [])}
    for doc in proposed.get('inspection_comparisons', []):
        if doc.get('owner_id') not in user_ids:
            report['conflicts'].append({'collection': 'inspection_comparisons', 'id': doc['_id'], 'reason': 'missing_comparison_owner'})
    for field in ['uid', 'user_id', 'email']:
        seen = {}
        for doc in proposed.get('accounts_firebaseidentity', []):
            value = doc.get(field)
            if field == 'email' and isinstance(value, str): value = value.casefold()
            if value in seen and seen[value] != doc['_id']:
                report['conflicts'].append({'collection': 'accounts_firebaseidentity', 'id': doc['_id'], 'other_id': seen[value], 'reason': 'identity_conflict', 'field': field})
            seen[value] = doc['_id']
    # Case-insensitive legacy account collisions also require human review;
    # preserve all password hashes and do not silently link by mailbox.
    emails = {}
    for doc in proposed.get('auth_user', []):
        value = doc.get('email', '').casefold()
        if value and value in emails and emails[value] != doc['_id']:
            report['conflicts'].append({'collection': 'auth_user', 'id': doc['_id'], 'other_id': emails[value], 'reason': 'account_email_conflict'})
        if value: emails[value] = doc['_id']
    report['digest'] = fingerprint(report)
    return report


def summary(report):
    return {k: report[k] for k in ['source', 'destination', 'collections', 'digest']} | {
        'conflict_count': len(report['conflicts']),
        'conflict_categories': {reason: sum(c['reason'] == reason for c in report['conflicts']) for reason in sorted({c['reason'] for c in report['conflicts']})},
        'proposed_insertions': sum(map(len, report['insertions'].values()))}


def apply(db, report, session, names):
    if report['conflicts']: raise ValueError('Conflicts require explicit review; apply is blocked.')
    if fingerprint(snapshot(db, session, names)) != report['destination_fingerprint']:
        raise ValueError('Destination changed; take fresh backups and regenerate the reviewed plan.')
    for name, rows in report['insertions'].items():
        if rows: db[name].insert_many(rows, ordered=True, session=session)
    for name, rows in report['insertions'].items():
        for doc in rows:
            if fingerprint(db[name].find_one({'_id': doc['_id']}, session=session)) != fingerprint(doc):
                raise ValueError('Post-insert verification failed; transaction will abort.')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('command', choices=['backup', 'plan', 'restore-validation', 'apply'])
    parser.add_argument('--source', required=True)
    parser.add_argument('--destination', required=True)
    parser.add_argument('--directory', type=Path, required=True)
    parser.add_argument('--reviewed-digest')
    parser.add_argument('--approved-live-cutover', action='store_true')
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[1]
    resolved = args.directory.resolve()
    if resolved.is_relative_to(root) and not resolved.is_relative_to(root / 'secrets'):
        parser.error('Database artifacts inside this checkout must be under ignored secrets/.')
    if args.source == args.destination: parser.error('Source and destination must differ.')
    client = MongoClient(settings.MONGODB_URI, serverSelectionTimeoutMS=15000)
    catalogs = {n: {c: list(client[n][c].list_indexes()) for c in client[n].list_collection_names()} for n in [args.source, args.destination]}
    if args.command == 'backup':
        args.directory.mkdir(mode=0o700, parents=True, exist_ok=False)
        with client.start_session() as session, session.start_transaction(read_concern=ReadConcern('snapshot')):
            metas = [backup(client[n], args.directory, session, catalogs[n]) for n in [args.source, args.destination]]
        print(json.dumps({'backed_up': [m['database'] for m in metas], 'checksum_verified': True}))
    elif args.command == 'restore-validation':
        if not args.destination.startswith('leaseguard_validation_') or args.destination in client.list_database_names():
            parser.error('Restore requires a new isolated leaseguard_validation_ database.')
        meta, data = read_backup(args.directory / args.source)
        db = client[args.destination]
        for name, rows in data.items():
            db.create_collection(name)
            if rows: db[name].insert_many(rows)
            for index in meta['collections'][name]['indexes']:
                if index['name'] != '_id_':
                    db[name].create_index(list(index['key'].items()), **{k: v for k, v in index.items() if k not in {'key', 'v', 'ns'}})
        assert fingerprint(snapshot(db)) == fingerprint(data), 'Restored documents differ.'
        clean = lambda indexes: sorted([{k:v for k,v in i.items() if k not in {'v','ns'}} for i in indexes], key=lambda i: i['name'])
        for name, info in meta['collections'].items():
            assert fingerprint(clean(list(db[name].list_indexes()))) == fingerprint(clean(info['indexes'])), 'Restored indexes differ.'
        print(json.dumps({'restored': args.destination, 'bson_documents_and_indexes_verified': True}))
    else:
        with client.start_session() as session, session.start_transaction(read_concern=ReadConcern('snapshot'), write_concern=WriteConcern('majority')):
            src, dest = snapshot(client[args.source], session, catalogs[args.source]), snapshot(client[args.destination], session, catalogs[args.destination])
            indexes = catalogs[args.destination]
            report = plan(src, dest, args.source, args.destination, indexes)
            if args.command == 'plan':
                private_json(args.directory / 'plan.json', report)
                private_json(args.directory / 'summary.json', summary(report))
            else:
                if not args.reviewed_digest or report['digest'] != args.reviewed_digest:
                    parser.error('The current plan does not match the reviewed digest.')
                if not args.destination.startswith('leaseguard_validation_') and not args.approved_live_cutover:
                    parser.error('Live apply requires owner approval and --approved-live-cutover.')
                # Re-read-only source is fingerprinted in this same snapshot.
                apply(client[args.destination], report, session, catalogs[args.destination])
        print(json.dumps(summary(report)))


if __name__ == '__main__':
    main()
