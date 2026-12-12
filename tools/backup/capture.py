"""One PostgreSQL snapshot and the corresponding object bodies, all read-only."""
from contextlib import closing
from datetime import timezone
import json
import os
import re
import subprocess

import boto3
from botocore.config import Config
import psycopg

from envelope import add_stream, encrypted_zip, check

SCHEMAS = ('public', 'private', 'rc_hn_prod_private', 'auth', 'storage', 'supabase_migrations')
BUCKETS = {'resident-case-media', 'resident-round-cme-qr', 'student-avatars'}
SERVICE = 'service=rcbackup sslmode=verify-full connect_timeout=20'


def inventory(db):
    buckets = [v[0] for v in db.execute('SELECT id FROM storage.buckets ORDER BY id')]
    check(set(buckets) == BUCKETS, 'Review bucket scope')
    objects = db.execute("""
        SELECT bucket_id, name, id::text, version, (metadata->>'size')::bigint,
               coalesce(metadata->>'eTag', metadata->>'etag'), updated_at::text
        FROM storage.objects ORDER BY bucket_id, name
    """).fetchall()
    check(all(b in BUCKETS and n and size is not None and size >= 0
              for b, n, _, _, size, _, _ in objects), 'Incomplete Storage metadata')
    return buckets, objects


def stream_db(bundle, dsn, snapshot):
    # pg_dump joins the very same snapshot as the Storage manifest.
    cmd = ['pg_dump', '-Fc', '--no-password', '--strict-names', '--snapshot', snapshot,
           '--dbname', dsn, *('--schema=' + s for s in SCHEMAS)]
    env = {k: v for k, v in os.environ.items() if k.startswith('PG') or k in
           ('HOME', 'PATH', 'SYSTEMROOT', 'SystemRoot', 'USERPROFILE', 'APPDATA', 'TEMP', 'TMP')}
    env['PGOPTIONS'] = '-c default_transaction_read_only=on'
    with subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, env=env) as proc:
        try:
            entry = add_stream(bundle, 'database.dump', proc.stdout)
        except BaseException:
            proc.kill()
            raise
        check(proc.wait() == 0 and entry['size'] > 0, 'pg_dump failed')
    return entry


def capture(dest, public, dsn, get_object, project, live=True):
    with psycopg.connect(dsn, autocommit=True) as db:
        db.execute("SET SESSION CHARACTERISTICS AS TRANSACTION READ ONLY")
        db.execute("SET TIME ZONE 'UTC'")
        if live:
            direct = db.info.host == f'db.{project}.supabase.co'
            pooler = (db.info.host.endswith('.pooler.supabase.com')
                      and db.info.user.endswith('.' + project))
            check((direct or pooler) and db.info.port == 5432 and db.info.dbname == 'postgres'
                  and db.pgconn.ssl_in_use, 'Unexpected PostgreSQL connection')
        with encrypted_zip(dest, public) as bundle:
            with db.transaction():
                db.execute('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY')
                snap, instant = db.execute('SELECT pg_export_snapshot(), transaction_timestamp()').fetchone()
                buckets, rows = inventory(db)
                check(db.execute('SELECT EXISTS (SELECT 1 FROM public.resident_profiles)').fetchone()[0],
                      'No profiles visible')
                db.execute('SELECT 1 FROM rc_hn_prod_private.records LIMIT 1')
                database = stream_db(bundle, dsn, snap)
            info = {'version': 1, 'as_of': instant.astimezone(timezone.utc).isoformat(),
                    'source': project, 'schemas': SCHEMAS, 'postgres': db.info.server_version,
                    'database': database, 'buckets': buckets, 'objects': []}
            for i, (bucket, name, uid, version, size, etag, _) in enumerate(rows):
                obj = get_object(Bucket=bucket, Key=name)
                with closing(obj['Body']) as stream:
                    if etag:
                        check(obj['ETag'].strip('"') == etag.strip('"'), 'Storage version changed')
                    entry = add_stream(bundle, f'objects/{i:08d}', stream)
                    check(entry['size'] == size == obj['ContentLength'], 'Storage size mismatch')
                    info['objects'].append(dict(entry, bucket=bucket, key=name, id=uid, version=version))
            with db.transaction():
                db.execute('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY')
                check(inventory(db) == (buckets, rows), 'Storage changed during capture')
            bundle.writestr('manifest.json', json.dumps(info, separators=(',', ':')))
    return info['as_of']


def capture_supabase(dest, public, ref, region):
    check(re.fullmatch('[a-z0-9]{20}', ref) and re.fullmatch('[a-z0-9-]+', region),
          'Invalid Supabase configuration')
    session = boto3.Session(profile_name='rcbackup', region_name=region)
    client = session.client('s3', endpoint_url=f'https://{ref}.storage.supabase.co/storage/v1/s3',
                            config=Config(s3={'addressing_style': 'path'}, retries={'max_attempts': 3}))
    with closing(client):
        return capture(dest, public, SERVICE, client.get_object, ref)
