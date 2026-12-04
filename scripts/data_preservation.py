"""Insert-only MongoDB preservation; reports and BSON backups are private artifacts.

Run with venv/bin/python scripts/data_preservation.py --help. No command drops,
replaces or updates an application record. Live apply requires a reviewed plan
fingerprint and explicit --approved-live-cutover; stop application writes first.
"""
import argparse
import copy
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
             'inspection_ai_usage', 'leaseguard_deployment_locks', 'invitation_email_usage', 'leaseguard_background_jobs'}
METADATA = {'django_migrations', 'django_content_type', 'auth_permission', 'django_admin_log'}
MODELS = {m._meta.db_table: m for m in apps.get_models(include_auto_created=True)}
DURABLE = set(MODELS) - TEMPORARY - METADATA | {'inspection_comparisons', 'leaseguard_identity_aliases'}


def fingerprint(value):
    return hashlib.sha256(json_util.dumps(value, sort_keys=True, json_options=json_util.CANONICAL_JSON_OPTIONS).encode()).hexdigest()



def legacy_audit_fingerprint(value):
    # Existing alias ledgers use the original JSON hash encoding. Retain that
    # audit format so an upgrade never rewrites a previously inserted ledger.
    # All current application/schema/approval comparisons use strict fingerprint.
    return hashlib.sha256(json_util.dumps(value, sort_keys=True).encode()).hexdigest()


def application_snapshot(data):
    # Live GET requests and TTL cleanup change counters/sessions even during a
    # mutation pause. They are never migrated or overwritten by this utility.
    return {name: sorted(rows, key=lambda row: fingerprint(row['_id']))
            for name, rows in sorted(data.items()) if name not in TEMPORARY}


def schema_snapshot(indexes, options=None):
    """Canonical catalog; compound index key order is semantically significant."""
    return {name: {
        'options': (options or {}).get(name, {}),
        'indexes': sorted([{**{k: v for k, v in item.items() if k not in {'key', 'ns', 'v'}},
                            'key': list(item['key'].items())} for item in definitions],
                          key=lambda item: item['name'])}
        for name, definitions in sorted(indexes.items()) if name not in TEMPORARY}


def catalog(db):
    collections = list(db.list_collections())
    return ({c['name']: list(db[c['name']].list_indexes()) for c in collections},
            {c['name']: c.get('options', {}) for c in collections})


def review_digest(report):
    reviewed = {key: value for key, value in report.items() if key != 'digest'}
    reviewed['collections'] = {name: info for name, info in report['collections'].items()
                               if info['classification'] != 'temporary'}
    return fingerprint(reviewed)


def private_json(path, value, canonical=False):
    path = Path(path)
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    with os.fdopen(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), 'w') as f:
        f.write(json_util.dumps(value, indent=2, sort_keys=True,
                                json_options=json_util.CANONICAL_JSON_OPTIONS if canonical else json_util.RELAXED_JSON_OPTIONS))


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
    private_json(folder / 'manifest.json', manifest, canonical=True)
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



def remap_accounts(source, destination, mapping):
    """Apply only the owner's explicit same-verified-UID canonical-account map.

    This is a pure transformation of proposed inserts, never a database update.
    Existing destination users/profiles/credentials are never replaced.
    """
    source = copy.deepcopy(source)
    reference_keys = {'user_id', 'owner_id', 'landlord_id', 'tenant_id', 'recipient_id',
                      'verified_by_id', 'invited_by_id', 'responded_by_id', 'ended_by_id', 'actor',
                      'actor_id', 'approved_by', 'approved_by_id', 'created_by', 'owner'}
    for alias in mapping['aliases']:
        old, new = alias['source_user_id'], alias['destination_user_id']
        src_ids = [d for d in source.get('accounts_firebaseidentity', []) if d['user_id'] == old]
        dst_ids = [d for d in destination.get('accounts_firebaseidentity', []) if d['user_id'] == new]
        if len(src_ids) != 1 or len(dst_ids) != 1:
            raise ValueError('Canonical mapping requires exactly one identity on each side.')
        a, b = src_ids[0], dst_ids[0]
        if a['uid'] != b['uid'] or hashlib.sha256(a['uid'].encode()).hexdigest() != alias['firebase_uid_sha256'] or a['email'].casefold() != b['email'].casefold():
            raise ValueError('Canonical mapping identity proof changed.')
        users = [next(d for d in rows if d['_id'] == pk) for rows, pk in [(source['auth_user'], old), (destination['auth_user'], new)]]
        profiles = [[d for d in db.get('accounts_accountprofile', []) if d['user_id'] == pk] for db, pk in [(source, old), (destination, new)]]
        if any(len(rows) != 1 for rows in profiles) or profiles[0][0]['role'] != profiles[1][0]['role']:
            raise ValueError('Canonical mapping roles require explicit review.')
        if any(u.get('is_staff') or u.get('is_superuser') or not u.get('is_active') for u in users):
            raise ValueError('Privileged or inactive account mapping requires explicit review.')
        if not users[0]['password'].startswith('!') and users[0]['password'] != users[1]['password']:
            raise ValueError('Mapping would discard a distinct usable legacy password hash.')
        for name in ['auth_user_groups', 'auth_user_user_permissions']:
            if any(d['user_id'] == old for d in source.get(name, [])):
                raise ValueError('Explicit source account grants require separate review.')
        ledger = {'_id': old, 'canonical_user_id': new, 'source_database': mapping['source_database'],
                  'firebase_uid_sha256': alias['firebase_uid_sha256'],
                  'source_identity_id': a['_id'], 'source_profile_id': profiles[0][0]['_id'],
                  'source_user_hash': legacy_audit_fingerprint(users[0]), 'source_identity_hash': legacy_audit_fingerprint(a),
                  'source_profile_hash': legacy_audit_fingerprint(profiles[0][0]), 'mapping_approved_at': mapping['approved_at']}
        source['auth_user'] = [d for d in source['auth_user'] if d['_id'] != old]
        source['accounts_firebaseidentity'] = [d for d in source['accounts_firebaseidentity'] if d['_id'] != a['_id']]
        source['accounts_accountprofile'] = [d for d in source['accounts_accountprofile'] if d['user_id'] != old]
        def transform(value, key=''):
            if isinstance(value, dict): return {k: (v if k == '_id' else transform(v, k)) for k, v in value.items()}
            if isinstance(value, list): return [transform(v, key) for v in value]
            if value == old or value == str(old):
                if key not in reference_keys: raise ValueError('Unclassified account reference requires explicit review: ' + key)
                return new if isinstance(value, ObjectId) else str(new)
            return value
        source = {name: [transform(d) for d in rows] for name, rows in source.items()}
        source.setdefault('leaseguard_identity_aliases', []).append(ledger)
    return source


def application_order(data):
    return {name: sorted(rows, key=lambda row: fingerprint(row['_id']))
            for name, rows in sorted(data.items())}


def plan(source, destination, source_name, destination_name, indexes, source_indexes=None, source_options=None, destination_options=None):
    source, destination = application_order(source), application_order(destination)
    proposed = {n: list(rows) for n, rows in destination.items()}
    report = {'source': source_name, 'destination': destination_name, 'collections': {}, 'conflicts': [],
              'source_schema': schema_snapshot(source_indexes or {}, source_options),
              'destination_schema': schema_snapshot(indexes, destination_options),
              'create_collections': sorted(name for name, rows in source.items() if rows and name in DURABLE and name not in destination),
              'insertions': {}, 'source_fingerprint': fingerprint(application_snapshot(source)), 'destination_fingerprint': fingerprint(application_snapshot(destination))}
    report['collection_creation_schema'] = {name: {'options': {}, 'indexes': [{'name': '_id_', 'key': [('_id', 1)]}]}
                                            for name in report['create_collections']}
    for name in report['create_collections']:
        if name != 'leaseguard_identity_aliases' and source_indexes is not None:
            report['conflicts'].append({'collection': name, 'reason': 'missing_destination_schema_requires_review'})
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
    for doc in proposed.get('leaseguard_identity_aliases', []):
        if fingerprint(doc.get('canonical_user_id')) not in ids.get('auth_user', set()):
            report['conflicts'].append({'collection': 'leaseguard_identity_aliases', 'id': doc['_id'], 'reason': 'missing_canonical_account'})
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
    report['digest'] = review_digest(report)
    return report


def summary(report):
    return {k: report[k] for k in ['source', 'destination', 'collections', 'digest']} | {
        'conflict_count': len(report['conflicts']),
        'conflict_categories': {reason: sum(c['reason'] == reason for c in report['conflicts']) for reason in sorted({c['reason'] for c in report['conflicts']})},
        'proposed_insertions': sum(map(len, report['insertions'].values()))}


def apply(db, report, session, names):
    if report['conflicts']: raise ValueError('Conflicts require explicit review; apply is blocked.')
    if fingerprint(application_snapshot(snapshot(db, session, names))) != report['destination_fingerprint']:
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
    parser.add_argument('--identity-map', type=Path, help='Private explicit canonical mapping, approved separately by the owner.')
    parser.add_argument('--approved-live-cutover', action='store_true')
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[1]
    resolved = args.directory.resolve()
    if resolved.is_relative_to(root) and not resolved.is_relative_to(root / 'secrets'):
        parser.error('Database artifacts inside this checkout must be under ignored secrets/.')
    if args.source == args.destination: parser.error('Source and destination must differ.')
    client = MongoClient(settings.MONGODB_URI, serverSelectionTimeoutMS=15000, connectTimeoutMS=10000, socketTimeoutMS=15000)
    schemas = {n: catalog(client[n]) for n in [args.source, args.destination]}
    catalogs = {n: schema[0] for n, schema in schemas.items()}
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
            original_source_fingerprint = fingerprint(application_snapshot(src))
            mapping = json_util.loads(args.identity_map.read_text()) if args.identity_map else None
            if mapping:
                src = remap_accounts(src, dest, mapping)
            report = plan(src, dest, args.source, args.destination, indexes, catalogs[args.source], schemas[args.source][1], schemas[args.destination][1])
            if mapping:
                report['original_source_fingerprint'] = original_source_fingerprint
                report['mapping_digest'] = fingerprint(mapping)
                report.pop('digest')
                report['digest'] = review_digest(report)
            if args.command == 'plan':
                private_json(args.directory / 'plan.json', report, canonical=True)
                private_json(args.directory / 'summary.json', summary(report))
            else:
                if not args.reviewed_digest or report['digest'] != args.reviewed_digest:
                    parser.error('The current plan does not match the reviewed digest.')
                if not args.destination.startswith('leaseguard_validation_') and not args.approved_live_cutover:
                    parser.error('Live apply requires owner approval and --approved-live-cutover.')
                # Re-read-only source is fingerprinted in this same snapshot.
                for database_name, expected in [(args.source, report['source_schema']), (args.destination, report['destination_schema'])]:
                    current_indexes, current_options = catalog(client[database_name])
                    if schema_snapshot(current_indexes, current_options) != expected:
                        parser.error('Database schema changed during review; regenerate the plan.')
                # insert_many implicitly creates reviewed missing collections
                # within this snapshot transaction (explicit createCollection
                # requires local read concern). No pre-approval DDL occurs.
                apply(client[args.destination], report, session, catalogs[args.destination])
        print(json.dumps(summary(report)))


if __name__ == '__main__':
    main()
