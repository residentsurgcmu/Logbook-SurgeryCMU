"""Capture, upload and read back a fresh encrypted file. No sync, delete or automatic restore."""
import argparse
from datetime import datetime, timedelta, timezone
from getpass import getpass
from hashlib import sha256
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
from uuid import uuid4

from capture import capture_supabase
from envelope import BackupError, check, extract_verified, file_sha, keygen

BKK = timezone(timedelta(hours=7))
REMOTE = 'rcbackup:ResidentCorner'
NAME = re.compile(r'rc-[0-9]{8}T[0-9]{6}Z-[0-9a-f]{32}\.rcb')
PROBE = re.compile(r'probe-[0-9a-f]{32}\.bin')


def rclone(config, *args):
    # A dedicated remote. Do not inherit backend, log, filter or dry-run overrides.
    clean = {k: v for k, v in os.environ.items()
             if k in ('PATH', 'HOME', 'SystemRoot', 'SYSTEMROOT', 'USERPROFILE', 'APPDATA',
                      'LOCALAPPDATA', 'TEMP', 'TMP', 'RCLONE_CONFIG_PASS', 'SSL_CERT_FILE')}
    return subprocess.run(['rclone', '--config', str(config), '--ask-password=false',
                           '--retries=2', '--timeout=2m', *args], stdout=subprocess.PIPE,
                          stderr=subprocess.DEVNULL, env=clean, check=True).stdout


def onedrive(settings):
    # The root folder's stable ID is pinned independently of rclone's remote name.
    cfg = Path(settings['rclone_config'])
    check(cfg.is_absolute() and cfg.is_file(), 'Missing rclone config')
    remotes = rclone(cfg, 'listremotes', '--long').decode().splitlines()
    check([row.split() for row in remotes] == [['rcbackup:', 'onedrive']], 'Unexpected remote')
    root = json.loads(rclone(cfg, 'lsjson', REMOTE, '--stat'))
    check(root.get('IsDir') and root.get('ID') and root['ID'] == settings['folder_id'],
          'OneDrive destination mismatch')
    return cfg


def send_verified(src, remote_dir, cfg, tmp, expected, folder=None):
    # Unique name, immutable upload and independent full download. No plaintext here.
    check(NAME.fullmatch(src.name) or PROBE.fullmatch(src.name), 'Invalid transfer name')
    # Use the confirmed folder ID for both transfers, even if a folder is renamed.
    flags = ['--onedrive-root-folder-id=' + folder] if folder else []
    target = 'rcbackup:' + src.name if folder else remote_dir + '/' + src.name
    rclone(cfg, 'copyto', str(src), target, '--immutable', '--no-traverse', *flags)
    downloaded = tmp / 'download.rcb'
    rclone(cfg, 'copyto', target, str(downloaded), '--immutable', *flags)
    check(file_sha(downloaded) == expected, 'Remote verification failed')


def probe(config):
    # A separate, explicit transport test. Never call PostgreSQL or S3, even if enabled.
    settings = json.loads(config.read_text(encoding='utf8'))
    cfg = onedrive(settings)
    with tempfile.TemporaryDirectory(dir=config.resolve().parent) as scratch:
        tmp = Path(scratch)
        payload = tmp / ('probe-' + uuid4().hex + '.bin')
        payload.write_bytes(os.urandom(65536))
        send_verified(payload, REMOTE, cfg, tmp, file_sha(payload), settings['folder_id'])
        return payload.name


def run(config):
    settings = json.loads(config.read_text(encoding='utf8'))
    check(settings.get('enabled') is True, 'Disabled by default')
    work = config.resolve().parent
    public = (work / 'backup-public.pem').read_bytes()
    check(sha256(public).hexdigest() == settings['public_sha256'], 'Recovery key mismatch')
    check(not (work / 'recovery.pem').exists(), 'Keep the private recovery key offline')
    cfg = onedrive(settings)
    name = datetime.now(timezone.utc).strftime('rc-%Y%m%dT%H%M%SZ-') + uuid4().hex + '.rcb'
    receipts = work / 'receipts'
    receipts.mkdir(mode=0o700, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=work) as scratch:
        tmp = Path(scratch)
        archive = tmp / name
        moment = capture_supabase(archive, public, settings['project'], settings['region'])
        digest = file_sha(archive)
        send_verified(archive, REMOTE, cfg, tmp, digest, settings['folder_id'])
        # Preserve this local receipt separately from the remote object.
        with (receipts / (name + '.receipt')).open('x', encoding='utf8') as f:
            json.dump({'file': name, 'as_of': moment, 'sha256': digest, 'size': archive.stat().st_size,
                       'key': settings['public_sha256'], 'read_back': True}, f)
    return name


def retention(receipts):
    dates = {}
    for path in receipts.glob('*.rcb.receipt'):
        r = json.loads(path.read_text(encoding='utf8'))
        check(r['file'] + '.receipt' == path.name and NAME.fullmatch(r['file'])
              and r['read_back'] is True and re.fullmatch('[0-9a-f]{64}', r['sha256']), 'Invalid receipt')
        dates[r['file']] = datetime.fromisoformat(r['as_of']).astimezone(BKK)
    ordered = sorted(dates, key=dates.get, reverse=True)
    keep = set()
    for limit, group in ((7, lambda t: t.date()), (4, lambda t: t.isocalendar()[:2]),
                         (3, lambda t: (t.year, t.month))):
        seen = set()
        for file in ordered:
            category = group(dates[file])
            if category not in seen and len(seen) < limit:
                seen.add(category)
                keep.add(file)
    return {'keep': [x for x in ordered if x in keep], 'review_only': [x for x in ordered if x not in keep]}


def prepare_empty_restore(directory):
    # Operators must reconcile managed schemas, extensions, grants and roles separately.
    toc = subprocess.check_output(['pg_restore', '--list', str(directory/'database.dump')],
                                  stderr=subprocess.DEVNULL)
    with (directory/'restore.list').open('xb') as out:
        for row in toc.splitlines(keepends=True):
            if not re.match(rb"^\d+; \d+ \d+ SCHEMA - public ", row):
                out.write(row)


def main():
    os.umask(0o077)
    args = argparse.ArgumentParser(description=__doc__)
    cmd = args.add_subparsers(dest='command', required=True)
    cmd.add_parser('keygen').add_argument('new_directory', type=Path)
    cmd.add_parser('probe', help='Send only 64 KiB of random bytes to the pinned folder').add_argument('config', type=Path)
    cmd.add_parser('backup').add_argument('config', type=Path)
    cmd.add_parser('plan').add_argument('receipts', type=Path)
    unpack = cmd.add_parser('unpack')
    for field in ('archive', 'receipt', 'private_key', 'new_directory'):
        unpack.add_argument(field, type=Path)
    opts = args.parse_args()
    if opts.command == 'keygen':
        check(sys.stdin.isatty(), 'Use an interactive terminal for key generation')
        phrase = getpass('New recovery passphrase: ')
        check(phrase == getpass('Repeat: '), 'Passphrases differ')
        keygen(opts.new_directory, phrase.encode())
        print('Public file SHA-256', file_sha(opts.new_directory / 'backup-public.pem'))
    elif opts.command == 'probe':
        print('Random test file verified:', probe(opts.config))
    elif opts.command == 'backup':
        print('Uploaded and read back:', run(opts.config))
    elif opts.command == 'plan':
        check(opts.receipts.is_dir(), 'Missing receipts')
        print(json.dumps(retention(opts.receipts), indent=2))
    else:
        check(sys.stdin.isatty(), 'Use an interactive terminal for recovery')
        rec = json.loads(opts.receipt.read_text(encoding='utf8'))
        check(opts.archive.name == rec['file'] and rec['read_back'] is True, 'Incorrect receipt')
        count = extract_verified(opts.archive, rec['sha256'], opts.private_key.read_bytes(),
                                 getpass('Recovery passphrase: ').encode(), opts.new_directory)
        prepare_empty_restore(opts.new_directory)
        print(f'Verified dump and {count} objects. No database has been modified.')


if __name__ == '__main__':
    try:
        main()
    except Exception as exc:
        # Driver errors can include object names, SQL or endpoints.
        msg = str(exc) if isinstance(exc, BackupError) else type(exc).__name__
        print('RC backup failed:', msg, file=sys.stderr)
        sys.exit(1)
