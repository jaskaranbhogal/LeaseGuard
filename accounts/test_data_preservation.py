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
