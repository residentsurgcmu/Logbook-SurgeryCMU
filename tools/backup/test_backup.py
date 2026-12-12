"""No hosted connection, credentials, or real records. Run in tools/backup with Python 3.12."""
from datetime import timedelta, datetime, timezone
from io import BytesIO
import json
import os
from hashlib import sha256
from pathlib import Path
import secrets
import socket
import subprocess
import tempfile
import unittest
from unittest.mock import patch
from uuid import uuid4

import psycopg
from tink.core import TinkError

import capture
from envelope import BackupError, extract_verified, file_sha, keygen
import rc_backup as rc

FIXTURE = b'Synthetic RC object' + os.urandom(2200000)
TEST_PHRASE = b'test keys discarded immediately'
BUCKET = 'resident-case-media'
OBJECT = 'synthetic/unit/sample.jpg'


def get_object(**kwargs):
    if kwargs != {'Bucket': BUCKET, 'Key': OBJECT}:
        raise ValueError('Unexpected lookup')
    return {'ETag': '"test"', 'Body': BytesIO(FIXTURE), 'ContentLength': len(FIXTURE)}


def postgres_fixture(tmp):
    """Private throwaway cluster on loopback, independently generated password."""
    with socket.socket() as sock:
        sock.bind(('127.0.0.1', 0))
        port = sock.getsockname()[1]
    password = secrets.token_hex(32)
    initpw = tmp / 'initpw'
    initpw.write_text(password)
    auth = tmp / 'pass'
    auth.write_text(f'127.0.0.1:{port}:*:tester:{password}\n')
    auth.chmod(0o600)
    dsn = f'host=127.0.0.1 port={port} user=tester passfile={auth} sslmode=disable dbname=postgres'
    subprocess.run(['initdb', '--no-sync', '--username=tester', '--auth=scram-sha-256',
                    '--pwfile=' + str(initpw), '-E', 'UTF8', '--locale=C', '-D', str(tmp/'pg')],
                   check=True, stdout=subprocess.DEVNULL)
    initpw.unlink()
    ctl = ['pg_ctl', '-s', '-w', '-D', str(tmp/'pg')]
    subprocess.run(ctl + ['-l', str(tmp/'server.log'), '-o',
                   f"-p {port} -c unix_socket_directories='' -c listen_addresses=127.0.0.1", 'start'], check=True)
    return ctl, dsn


class Recovery(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        tmp = tempfile.TemporaryDirectory()
        cls.addClassCleanup(tmp.cleanup)
        cls.root = Path(tmp.name)
        ctl, cls.dsn = postgres_fixture(cls.root)
        cls.addClassCleanup(subprocess.run, ctl + ['-m', 'fast', 'stop'], check=True)
        keygen(cls.root / 'keys', TEST_PHRASE)
        cls.private = (cls.root / 'keys/recovery.pem').read_bytes()
        cls.public = (cls.root / 'keys/backup-public.pem').read_bytes()
        with psycopg.connect(cls.dsn, autocommit=True) as db:
            for name in capture.SCHEMAS[1:]:
                db.execute('CREATE SCHEMA ' + name)
            db.execute('''
                CREATE TABLE public.resident_profiles(id int);
                INSERT INTO public.resident_profiles VALUES (77);
                CREATE TABLE rc_hn_prod_private.records(ciphertext bytea);
                INSERT INTO rc_hn_prod_private.records VALUES ('synthetic ciphertext');
                CREATE TABLE auth.users(id int);
                INSERT INTO auth.users VALUES (77);
                CREATE TABLE private.demo(v int);
                INSERT INTO private.demo VALUES (8);
                CREATE TABLE supabase_migrations.schema_migrations(version text);
                CREATE TABLE storage.buckets(id text PRIMARY KEY);
                CREATE TABLE storage.objects(bucket_id text,name text,id text,version text,metadata jsonb,updated_at timestamptz);
            ''')
            for bucket in capture.BUCKETS:
                db.execute('INSERT INTO storage.buckets VALUES (%s)', [bucket])
            db.execute("INSERT INTO storage.objects VALUES (%s,%s,'a','v1',%s,now())",
                       [BUCKET, OBJECT, json.dumps({'eTag': 'test', 'size': len(FIXTURE)})])
        cls.source = cls.root / ('rc-20261212T010000Z-' + uuid4().hex + '.rcb')
        capture.capture(cls.source, cls.public, cls.dsn, get_object, 'fixture', live=False)

    def setUp(self):
        d = tempfile.TemporaryDirectory(dir=self.root)
        self.addCleanup(d.cleanup)
        self.work = Path(d.name)
        self.config = self.work / 'local.conf'
        self.config.write_text('[rcbackup]\ntype = local\n')
        self.remote = str(self.work / 'destination')

    def test_01_real_postgres_restore_and_remote_readback(self):
        digest = file_sha(self.source)
        rc.send_verified(self.source, self.remote, self.config, self.work, digest)
        copy = self.work / 'download.rcb'
        for secret in (b'PGDMP', b'synthetic ciphertext', OBJECT.encode(), FIXTURE[:64], b'manifest.json'):
            self.assertNotIn(secret, copy.read_bytes())
        out = self.work / 'restore'
        self.assertEqual(extract_verified(copy, digest, self.private, TEST_PHRASE, out), 1)
        self.assertEqual((out/'objects/00000000').read_bytes(), FIXTURE)
        self.assertEqual(json.loads((out/'manifest.json').read_text())['objects'][0]['key'], OBJECT)
        with psycopg.connect(self.dsn, autocommit=True) as dst:
            dst.execute('CREATE DATABASE recovered')
        target = self.dsn.replace('dbname=postgres', 'dbname=recovered')
        # A fresh PostgreSQL database already owns the public schema.
        rc.prepare_empty_restore(out)
        subprocess.run(['pg_restore', '--no-owner', '--no-acl', '--exit-on-error', '--single-transaction',
                        '--use-list', str(out/'restore.list'), '--dbname', target, str(out/'database.dump')],
                       check=True)
        with psycopg.connect(target) as restored:
            self.assertEqual(restored.execute('SELECT * FROM public.resident_profiles').fetchone(), (77,))
            self.assertEqual(restored.execute('SELECT * FROM auth.users').fetchone(), (77,))
            self.assertEqual(restored.execute('SELECT * FROM private.demo').fetchone(), (8,))
            self.assertEqual(restored.execute('SELECT * FROM rc_hn_prod_private.records').fetchone(),
                             (b'synthetic ciphertext',))
            self.assertEqual(restored.execute('SELECT name FROM storage.objects').fetchone(), (OBJECT,))

    def test_02_tampering_and_truncation(self):
        for index in (4, 98, 1024000, -1):
            data = bytearray(self.source.read_bytes())
            if index == -1:
                data.pop()
            else:
                data[index] ^= 1
            bad = self.work / 'bad'
            bad.write_bytes(data)
            with self.assertRaises((ValueError, TinkError, OSError)):
                # Recompute the outer checksum to exercise cryptographic validation as well.
                extract_verified(bad, file_sha(bad), self.private, TEST_PHRASE, self.work/'restore')
            self.assertFalse((self.work/'restore').exists())

    def test_03_wrong_phrase_and_key(self):
        keygen(self.work/'other', TEST_PHRASE)
        for key, phrase in ((self.private, b'wrong'), ((self.work/'other/recovery.pem').read_bytes(), TEST_PHRASE)):
            with self.assertRaises(ValueError):
                extract_verified(self.source, file_sha(self.source), key, phrase, self.work/'restore')
            self.assertFalse((self.work/'restore').exists())

    def test_04_wrong_remote_or_disabled(self):
        with self.assertRaisesRegex(BackupError, 'Unexpected remote'):
            rc.onedrive({'rclone_config': str(self.config)})
        with patch('rc_backup.rclone') as remote:
            with self.assertRaisesRegex(BackupError, 'Disabled'):
                rc.run(Path(__file__).with_name('pilot.example.json'))
            remote.assert_not_called()

    def test_05_bucket_changed_mid_capture(self):
        def change(**kwargs):
            with psycopg.connect(self.dsn) as db:
                db.execute("UPDATE storage.objects SET version='v2'")
            return get_object(**kwargs)
        with self.assertRaisesRegex(BackupError, 'changed during capture'):
            capture.capture(self.work/'test', self.public, self.dsn, change, 'fixture', live=False)

    def test_06_incomplete_storage(self):
        for update in ({'ETag': 'foreign'}, {'Body': BytesIO(b'short')}):
            with self.assertRaises(BackupError):
                capture.capture(self.work/uuid4().hex, self.public, self.dsn,
                                lambda **kwargs: dict(get_object(**kwargs), **update), 'fixture', live=False)

    def test_07_destination_mismatch(self):
        with patch('rc_backup.rclone', side_effect=[b'rcbackup: onedrive', b'{"ID":"wrong","IsDir":true}']):
            with self.assertRaisesRegex(BackupError, 'destination mismatch'):
                rc.onedrive({'rclone_config': str(self.config), 'folder_id': 'correct'})

    def test_08_retention_is_review_only(self):
        start = datetime(2026, 12, 12, 18, tzinfo=timezone.utc)
        for i in range(100):
            t = start - timedelta(days=i)
            name = t.strftime('rc-%Y%m%dT%H%M%SZ-') + uuid4().hex + '.rcb'
            (self.work/(name+'.receipt')).write_text(json.dumps(
                {'file': name, 'as_of': t.isoformat(), 'sha256': 'a'*64, 'read_back': True}))
        result = rc.retention(self.work)
        self.assertEqual(len(list(self.work.glob('*.receipt'))), 100)
        self.assertEqual(len(result['keep'])+len(result['review_only']), 100)
        # Newest 7 local dates, 4 ISO weeks and 3 calendar months, taking their union.
        self.assertEqual([f[3:11] for f in result['keep']], [
            '20261212', '20261211', '20261210', '20261209', '20261208', '20261207', '20261206',
            '20261205', '20261129', '20261128', '20261121', '20261030'])

    def test_09_corrupt_download_rejected(self):
        def corrupt(*args):
            (self.work/'download.rcb').write_bytes(b'bad copy')
        with patch('rc_backup.rclone', side_effect=corrupt):
            with self.assertRaisesRegex(BackupError, 'verification failed'):
                rc.send_verified(self.source, self.remote, self.config, self.work, file_sha(self.source))

    def test_10_public_key_pin_checked_before_any_connection(self):
        cfg = self.work/'settings.json'
        cfg.write_text(json.dumps({'enabled': True, 'public_sha256': '0' * 64}))
        (self.work/'backup-public.pem').write_bytes(self.public)
        with patch('rc_backup.onedrive') as remote, patch('rc_backup.capture_supabase') as source:
            with self.assertRaisesRegex(BackupError, 'key mismatch'):
                rc.run(cfg)
            remote.assert_not_called()
            source.assert_not_called()

    def test_11_missing_blob_produces_no_success_receipt(self):
        cfg = self.work/'settings.json'
        cfg.write_text(json.dumps({'enabled': True, 'public_sha256': sha256(self.public).hexdigest(),
                                   'folder_id': 'fixture', 'project': 'synthetic', 'region': 'local'}))
        (self.work/'backup-public.pem').write_bytes(self.public)
        def missing(**kwargs):
            raise FileNotFoundError()
        def simulate(dest, public, *args):
            return capture.capture(dest, public, self.dsn, missing, 'fixture', live=False)
        with patch('rc_backup.onedrive', return_value=self.config), patch(
                'rc_backup.capture_supabase', side_effect=simulate), patch('rc_backup.rclone') as remote:
            with self.assertRaises(FileNotFoundError):
                rc.run(cfg)
            remote.assert_not_called()
        self.assertEqual(list((self.work/'receipts').iterdir()), [])
        self.assertEqual(list(self.work.rglob('*.rcb')), [])

    def test_12_pinned_folder_is_used_for_upload_and_download(self):
        calls = []
        def fake(cfg, *params):
            calls.append(params)
            if len(calls) == 2:
                (self.work/'download.rcb').write_bytes(self.source.read_bytes())
        with patch('rc_backup.rclone', side_effect=fake):
            rc.send_verified(self.source, rc.REMOTE, self.config, self.work, file_sha(self.source), 'testID')
        self.assertEqual(len(calls), 2)
        for args in calls:
            self.assertEqual(args[0], 'copyto')
            self.assertIn('--immutable', args)
            self.assertIn('--onedrive-root-folder-id=testID', args)
            self.assertIn('rcbackup:' + self.source.name, args)

    def test_13_probe_sends_only_random_data(self):
        cfg = self.work/'settings.json'
        cfg.write_text(json.dumps({'enabled': False, 'folder_id': 'fixture'}))
        def check_payload(src, remote, profile, tmp, expected, folder):
            self.assertRegex(src.name, rc.PROBE)
            self.assertEqual(src.stat().st_size, 65536)
            self.assertEqual(file_sha(src), expected)
            self.assertEqual(folder, 'fixture')
        with patch('rc_backup.onedrive', return_value=self.config), patch(
                'rc_backup.capture_supabase') as db, patch('rc_backup.send_verified', side_effect=check_payload):
            rc.probe(cfg)
            db.assert_not_called()
        self.assertFalse((self.work/'receipts').exists())

    def test_14_verify_receipt_end_to_end(self):
        cfg = self.work/'settings.json'
        cfg.write_text(json.dumps({'enabled': True, 'public_sha256': sha256(self.public).hexdigest(),
                                   'folder_id': 'fixture', 'project': 'synthetic', 'region': 'local'}))
        (self.work/'backup-public.pem').write_bytes(self.public)
        send = rc.send_verified
        def local_send(src, remote, profile, tmp, expected, folder):
            send(src, self.remote, self.config, tmp, expected)
        def local_source(dest, public, *args):
            return capture.capture(dest, public, self.dsn, get_object, 'fixture', live=False)
        with patch('rc_backup.onedrive', return_value=self.config), patch(
                'rc_backup.capture_supabase', side_effect=local_source), patch(
                'rc_backup.send_verified', side_effect=local_send):
            name = rc.run(cfg)
        receipts = self.work/'receipts'
        self.assertEqual(rc.retention(receipts), {'keep': [name], 'review_only': []})
        row = json.loads((receipts/(name+'.receipt')).read_text())
        self.assertEqual(file_sha(Path(self.remote)/name), row['sha256'])
        self.assertTrue(row['read_back'])
