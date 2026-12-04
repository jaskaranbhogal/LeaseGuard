"""Synthetic migration safety tests; no network or production credentials needed."""
import copy
import importlib.util
from pathlib import Path
from datetime import datetime
import unittest
from bson import ObjectId

spec = importlib.util.spec_from_file_location('preservation', Path(__file__).parents[1] / 'scripts' / 'data_preservation.py')
m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)


def user(key, email='synthetic@example.invalid'):
    return {'_id': key, 'username': str(key), 'email': email, 'password': 'preserved-hash',
            'first_name':'', 'last_name':'', 'is_staff':False, 'is_superuser':False,
            'is_active':True, 'last_login':None, 'date_joined':datetime(2026,1,1)}


class PreservationTests(unittest.TestCase):
    def setUp(self):
        self.pk=ObjectId(); self.source={'auth_user':[user(self.pk)]}; self.destination={'auth_user':[]}

    def plan(self, source=None, destination=None, indexes=None):
        return m.plan(source or self.source, destination or self.destination, 'source', 'destination', indexes or {})

    def test_id_bson_password_and_timestamp_are_preserved(self):
        report=self.plan();self.assertFalse(report['conflicts'])
        self.assertEqual(report['insertions']['auth_user'],self.source['auth_user'])
        self.assertIsInstance(report['insertions']['auth_user'][0]['_id'],ObjectId)

    def test_repeat_is_idempotent_and_does_not_replace_newer_record(self):
        report=self.plan(destination=copy.deepcopy(self.source))
        self.assertEqual(report['insertions'],{})
        dest=copy.deepcopy(self.source);dest['auth_user'][0]['first_name']='newer destination'
        report=self.plan(destination=dest)
        self.assertEqual(report['conflicts'][0]['reason'],'different_document_same_id')
        self.assertEqual(dest['auth_user'][0]['first_name'],'newer destination')

    def test_email_alone_never_links_accounts(self):
        report=self.plan(destination={'auth_user':[user(ObjectId())]})
        self.assertIn('account_email_conflict',[c['reason'] for c in report['conflicts']])

    def test_uid_collision_with_different_database_ids_blocks(self):
        src=copy.deepcopy(self.source);src['accounts_firebaseidentity']=[{'_id':ObjectId(),'uid':'same-uid','email':'synthetic@example.invalid','user_id':self.pk,'created_at':datetime(2026,1,1)}]
        dest={'auth_user':[user(ObjectId(),'other@example.invalid')]};dest['accounts_firebaseidentity']=[{'_id':ObjectId(),'uid':'same-uid','email':'other@example.invalid','user_id':dest['auth_user'][0]['_id'],'created_at':datetime(2026,1,1)}]
        report=self.plan(src,dest)
        self.assertIn('identity_conflict',[c['reason'] for c in report['conflicts']])

    def test_missing_foreign_key_blocks(self):
        src={'accounts_accountprofile':[{'_id':ObjectId(),'user_id':ObjectId(),'role':'tenant'}]}
        self.assertIn('missing_reference',[c['reason'] for c in self.plan(src)['conflicts']])

    def test_temporary_and_migration_history_are_not_inserted(self):
        src=copy.deepcopy(self.source);src.update({'django_session':[{'_id':ObjectId()}],'django_migrations':[{'_id':ObjectId()}]})
        report=self.plan(src)
        self.assertEqual(set(report['insertions']),{'auth_user'})

    def test_partial_unique_constraints_are_checked(self):
        src=copy.deepcopy(self.source);src['auth_user'][0]['username']='duplicate'
        dest={'auth_user':[user(ObjectId(),'different@example.invalid')]};dest['auth_user'][0]['username']='duplicate'
        report=self.plan(src,dest,{'auth_user':[{'name':'unique_username','key':{'username':1},'unique':True,'partialFilterExpression':{'username':{'$type':'string'}}}]})
        self.assertIn('unique_index_collision',[c['reason'] for c in report['conflicts']])

    def test_unknown_collection_is_blocked(self):
        self.assertIn('unknown_collection_requires_review',[c['reason'] for c in self.plan({'unknown_private_data':[{'_id':ObjectId()}]})['conflicts']])

class CanonicalMappingTests(unittest.TestCase):
    def setUp(self):
        import hashlib
        self.old,self.new=ObjectId(),ObjectId()
        self.a,self.b=ObjectId(),ObjectId()
        self.profile_a,self.profile_b=ObjectId(),ObjectId()
        def data(user_id, identity_id, profile_id):
            account=user(user_id);account['password']='!unusable'
            return {'auth_user':[account], 'accounts_firebaseidentity':[{'_id':identity_id,'user_id':user_id,'uid':'same-verified-uid','email':account['email'],'created_at':datetime(2026,1,1)}], 'accounts_accountprofile':[{'_id':profile_id,'user_id':user_id,'role':'landlord'}]}
        self.source=data(self.old,self.a,self.profile_a)
        self.destination=data(self.new,self.b,self.profile_b)
        self.mapping={'source_database':'original','approved_at':datetime(2026,12,1),'aliases':[{'source_user_id':self.old,'destination_user_id':self.new,'firebase_uid_sha256':hashlib.sha256(b'same-verified-uid').hexdigest()}]}

    def test_explicit_mapping_preserves_destination_and_original_document_ids(self):
        original=copy.deepcopy(self.source);destination=copy.deepcopy(self.destination)
        property_id,relation_id=ObjectId(),ObjectId()
        self.source['maintenance_property']=[{'_id':property_id,'name':'Synthetic property','city':'','creation_key':None}]
        self.source['maintenance_property_managers']=[{'_id':relation_id,'property_id':property_id,'user_id':self.old}]
        mapped=m.remap_accounts(self.source,self.destination,self.mapping)
        self.assertEqual(self.destination,destination)
        self.assertEqual(mapped['auth_user'],[])
        self.assertEqual(mapped['maintenance_property_managers'][0],{'_id':relation_id,'property_id':property_id,'user_id':self.new})
        ledger=mapped['leaseguard_identity_aliases'][0]
        self.assertEqual(ledger['_id'],self.old)
        self.assertEqual(ledger['source_identity_id'],self.a)
        self.assertEqual(ledger['source_profile_id'],self.profile_a)
        self.assertEqual(self.source['auth_user'],original['auth_user'])
        report=m.plan(mapped,self.destination,'source','target',{})
        self.assertFalse(report['conflicts'])
        for name,docs in report['insertions'].items():self.destination.setdefault(name,[]).extend(docs)
        repeat=m.plan(m.remap_accounts(self.source,self.destination,self.mapping),self.destination,'source','target',{})
        self.assertEqual(repeat['insertions'],{})
        self.assertFalse(repeat['conflicts'])

    def test_distinct_usable_password_is_never_discarded(self):
        self.source['auth_user'][0]['password']='preserve-distinct-working-hash'
        with self.assertRaisesRegex(ValueError,'password'):m.remap_accounts(self.source,self.destination,self.mapping)

    def test_different_uid_or_role_requires_review(self):
        self.destination['accounts_firebaseidentity'][0]['uid']='different-uid'
        with self.assertRaisesRegex(ValueError,'identity proof'):m.remap_accounts(self.source,self.destination,self.mapping)
        self.destination['accounts_firebaseidentity'][0]['uid']='same-verified-uid'
        self.destination['accounts_accountprofile'][0]['role']='tenant'
        with self.assertRaisesRegex(ValueError,'roles'):m.remap_accounts(self.source,self.destination,self.mapping)

    def test_unknown_embedded_reference_blocks_instead_of_rewriting_content(self):
        self.source['maintenance_property']=[{'_id':ObjectId(),'unknown_reference':str(self.old)}]
        with self.assertRaisesRegex(ValueError,'Unclassified'):m.remap_accounts(self.source,self.destination,self.mapping)

    def test_explicit_permission_grants_cannot_be_silently_combined(self):
        self.source['auth_user_groups']=[{'_id':ObjectId(),'user_id':self.old,'group_id':ObjectId()}]
        with self.assertRaisesRegex(ValueError,'grants'):m.remap_accounts(self.source,self.destination,self.mapping)

from django.test import SimpleTestCase, RequestFactory, override_settings
from django.http import HttpResponse
from backend.migration_pause import MigrationWritePause


class CutoverPauseTests(SimpleTestCase):
    def test_normal_operation_is_unchanged(self):
        with override_settings(DATA_MIGRATION_WRITE_PAUSED=False):
            response=MigrationWritePause(lambda r:HttpResponse(status=204))(RequestFactory().post('/api/landlord/properties/'))
        self.assertEqual(response.status_code,204)

    def test_approved_pause_blocks_mutations_including_admin(self):
        with override_settings(DATA_MIGRATION_WRITE_PAUSED=True):
            for path in ['/api/landlord/properties/','/api/auth/firebase/session/','/admin/accounts/']:
                response=MigrationWritePause(lambda r:HttpResponse(status=204))(RequestFactory().post(path))
                self.assertEqual(response.status_code,503)
                self.assertEqual(response['Retry-After'],'60')

    def test_reads_and_health_remain_available(self):
        with override_settings(DATA_MIGRATION_WRITE_PAUSED=True):
            response=MigrationWritePause(lambda r:HttpResponse(status=204))(RequestFactory().get('/api/health/'))
        self.assertEqual(response.status_code,204)


class OperationalDriftTests(unittest.TestCase):
    def test_sessions_and_ttl_counters_do_not_change_approved_application_plan(self):
        source = {'auth_user': [user(ObjectId())]}
        destination = {'auth_user': []}
        before = m.plan(source, destination, 'source', 'target', {})
        source['django_session'] = [{'_id': ObjectId(), 'session_data': 'synthetic-session'}]
        destination['maintenance_api_usage'] = [{'_id': 'synthetic-counter', 'calls': 3}]
        after = m.plan(source, destination, 'source', 'target', {})
        self.assertEqual(before['digest'], after['digest'])
        self.assertEqual(before['insertions'], after['insertions'])
        self.assertEqual(set(after['insertions']), {'auth_user'})
        self.assertIn('maintenance_api_usage', after['collections'])

    def test_durable_destination_changes_still_invalidate_review(self):
        source = {'auth_user': [user(ObjectId())]}
        before = m.plan(source, {'auth_user': []}, 'source', 'target', {})
        after = m.plan(source, {'auth_user': [user(ObjectId(), 'other@example.invalid')]}, 'source', 'target', {})
        self.assertNotEqual(before['digest'], after['digest'])
        self.assertNotEqual(before['destination_fingerprint'], after['destination_fingerprint'])


class CatalogReviewTests(unittest.TestCase):
    def test_document_and_index_enumeration_order_is_deterministic(self):
        rows = [user(ObjectId(), 'a@example.invalid'), user(ObjectId(), 'b@example.invalid')]
        indexes = [{'name': 'a', 'key': {'email': 1}}, {'name': 'b', 'key': {'username': 1}}]
        a = m.plan({'auth_user': rows}, {}, 's', 'd', {'auth_user': indexes})
        b = m.plan({'auth_user': list(reversed(rows))}, {}, 's', 'd', {'auth_user': list(reversed(indexes))})
        self.assertEqual(a['digest'], b['digest'])

    def test_source_and_destination_index_or_validator_drift_invalidates_review(self):
        rows = {'auth_user': [user(ObjectId())]}
        indexes = {'auth_user': [{'name': 'compound', 'key': {'email': 1, 'username': 1}}]}
        original = m.plan(rows, {}, 's', 'd', indexes, indexes)
        reversed_keys = copy.deepcopy(indexes)
        reversed_keys['auth_user'][0]['key'] = {'username': 1, 'email': 1}
        self.assertNotEqual(original['digest'], m.plan(rows, {}, 's', 'd', reversed_keys, indexes)['digest'])
        self.assertNotEqual(original['digest'], m.plan(rows, {}, 's', 'd', indexes, reversed_keys)['digest'])
        self.assertNotEqual(original['digest'], m.plan(rows, {}, 's', 'd', indexes, indexes,
            destination_options={'auth_user': {'validator': {'is_active': True}}})['digest'])

    def test_alias_collection_creation_is_explicit_in_review(self):
        report = m.plan({'leaseguard_identity_aliases': []}, {}, 's', 'd', {})
        self.assertEqual(report['create_collections'], [])
        report = m.plan({'leaseguard_identity_aliases': [{'_id': ObjectId(), 'canonical_user_id': ObjectId()}]}, {}, 's', 'd', {})
        self.assertEqual(report['create_collections'], ['leaseguard_identity_aliases'])


class TransactionSafetyTests(SimpleTestCase):
    def setUp(self):
        from pymongo import MongoClient
        from django.conf import settings
        self.client = MongoClient(settings.MONGODB_URI)
        self.db = self.client['test_leaseguard_cutover_atomicity']
        self.db.drop_collection('auth_user')
        self.db.drop_collection('leaseguard_identity_aliases')
        self.db.create_collection('auth_user')
        self.pk = ObjectId()
        self.report = m.plan({'auth_user': [user(self.pk)]}, {'auth_user': []}, 's', 'd', {})

    def tearDown(self):
        self.db.drop_collection('auth_user')
        self.db.drop_collection('leaseguard_identity_aliases')
        self.client.close()

    def test_failure_after_first_insert_aborts_all_application_writes(self):
        with self.assertRaisesRegex(RuntimeError, 'synthetic failure'):
            with self.client.start_session() as session, session.start_transaction():
                m.apply(self.db, self.report, session, ['auth_user'])
                raise RuntimeError('synthetic failure')
        self.assertEqual(self.db.auth_user.count_documents({}), 0)

    def test_implicit_alias_creation_is_atomic_with_snapshot_transaction(self):
        from pymongo.read_concern import ReadConcern
        with self.assertRaises(RuntimeError):
            with self.client.start_session() as session, session.start_transaction(read_concern=ReadConcern('snapshot')):
                m.apply(self.db, self.report, session, ['auth_user'])
                self.db.leaseguard_identity_aliases.insert_one({'_id': ObjectId()}, session=session)
                raise RuntimeError('synthetic failure')
        self.assertEqual(self.db.auth_user.count_documents({}), 0)
        self.assertEqual(self.db.leaseguard_identity_aliases.count_documents({}), 0)


class BSONReviewTypeTests(unittest.TestCase):
    def test_equal_numeric_values_with_different_bson_types_invalidate_review(self):
        from bson import Int64
        self.assertNotEqual(m.fingerprint({'value': 1}), m.fingerprint({'value': Int64(1)}))
        pk = ObjectId()
        src = {'auth_user': [user(pk)]}
        target = copy.deepcopy(src)
        src['auth_user'][0]['audit_number'] = Int64(1)
        target['auth_user'][0]['audit_number'] = 1
        report = m.plan(src, target, 's', 'd', {})
        self.assertIn('different_document_same_id', [c['reason'] for c in report['conflicts']])

    def test_private_plan_roundtrip_preserves_int64_bson_type(self):
        import tempfile
        from bson import Int64, json_util
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'plan.json'
            m.private_json(path, {'value': Int64(1)}, canonical=True)
            self.assertIsInstance(json_util.loads(path.read_text())['value'], Int64)
            self.assertEqual(path.stat().st_mode & 0o777, 0o600)
