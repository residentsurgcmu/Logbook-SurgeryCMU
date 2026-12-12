"""Encrypt to an offline recovery key. No network, source credentials or HN keys."""
from contextlib import contextmanager
from hashlib import file_digest, sha256
from pathlib import Path
import hmac
import json
import os
import shutil
import tempfile
import zipfile

from cryptography.hazmat.primitives import hashes, serialization as pem
from cryptography.hazmat.primitives.asymmetric import padding, rsa
from tink import new_keyset_handle, proto_keyset_format, secret_key_access, streaming_aead

streaming_aead.register()
MAGIC = b'RC-BACKUP-1\n'
OAEP = padding.OAEP(mgf=padding.MGF1(hashes.SHA256()), algorithm=hashes.SHA256(), label=MAGIC)
BLOCK = 1024 * 1024


class BackupError(ValueError):
    """Operator-safe error without credentials or record identifiers."""


def check(ok, reason):
    if not ok:
        raise BackupError(reason)


def keygen(directory, password):
    """Run on the recovery machine, not on the scheduled backup host."""
    check(len(password) >= 16, 'Use a long, unique recovery passphrase')
    key = rsa.generate_private_key(public_exponent=65537, key_size=3072)
    directory.mkdir(mode=0o700, parents=False, exist_ok=False)
    with os.fdopen(os.open(directory / 'recovery.pem', os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), 'wb') as f:
        f.write(key.private_bytes(pem.Encoding.PEM, pem.PrivateFormat.PKCS8, pem.BestAvailableEncryption(password)))
    (directory / 'backup-public.pem').write_bytes(key.public_key().public_bytes(
        pem.Encoding.PEM, pem.PublicFormat.SubjectPublicKeyInfo))


def file_sha(path):
    with path.open('rb') as source:
        return file_digest(source, 'sha256').hexdigest()


@contextmanager
def encrypted_zip(dest, public_pem):
    pub = pem.load_pem_public_key(public_pem)
    check(isinstance(pub, rsa.RSAPublicKey) and pub.key_size == 3072, 'Invalid backup public key')
    keys = new_keyset_handle(streaming_aead.streaming_aead_key_templates.AES256_GCM_HKDF_1MB)
    wrapped = pub.encrypt(proto_keyset_format.serialize(keys, secret_key_access.TOKEN), OAEP)
    header = MAGIC + wrapped
    aead = keys.primitive(streaming_aead.StreamingAead)
    with dest.open('xb') as raw:
        raw.write(header)
        with aead.new_encrypting_stream(raw, header) as out:
            with zipfile.ZipFile(out, mode='w', allowZip64=True) as bundle:
                yield bundle


def add_stream(bundle, path, stream):
    digest, size = sha256(), 0
    with bundle.open(path, mode='w', force_zip64=True) as dst:
        while block := stream.read(BLOCK):
            dst.write(block)
            digest.update(block)
            size += len(block)
    return {'size': size, 'sha256': digest.hexdigest()}


def extract_verified(archive, expected_sha, recovery_pem, password, output):
    """Materialize only on an isolated recovery volume. No DB connection or automatic import."""
    check(not output.exists() and not output.is_symlink(), 'Restore directory already exists')
    check(hmac.compare_digest(file_sha(archive), expected_sha), 'Receipt mismatch')
    key = pem.load_pem_private_key(recovery_pem, password=password)
    check(isinstance(key, rsa.RSAPrivateKey) and key.key_size == 3072, 'Invalid recovery key')
    with tempfile.TemporaryDirectory(dir=output.parent) as tmp:
        stage = Path(tmp) / 'verified'
        stage.mkdir(mode=0o700)
        (stage / 'objects').mkdir(mode=0o700)
        with archive.open('rb') as raw, tempfile.TemporaryFile(dir=tmp) as plain:
            header = raw.read(len(MAGIC) + 384)
            check(header.startswith(MAGIC), 'Unknown backup format')
            secret = key.decrypt(header[len(MAGIC):], OAEP)
            keys = proto_keyset_format.parse(secret, secret_key_access.TOKEN)
            with keys.primitive(streaming_aead.StreamingAead).new_decrypting_stream(raw, header) as stream:
                shutil.copyfileobj(stream, plain, BLOCK)
            plain.seek(0)
            with zipfile.ZipFile(plain) as bundle:
                info = json.loads(bundle.read('manifest.json'))
                check(info['version'] == 1, 'Unknown manifest version')
                # Never turn a cloud object name or ZIP member path into a filesystem path.
                entries = [('database.dump', info['database'])]
                entries.extend((f'objects/{i:08d}', row) for i, row in enumerate(info['objects']))
                check(bundle.namelist() == [n for n, _ in entries] + ['manifest.json'], 'Invalid inventory')
                for name, meta in entries:
                    dest = stage / name
                    with bundle.open(name) as src, dest.open('xb') as dst:
                        shutil.copyfileobj(src, dst, BLOCK)
                    check(dest.stat().st_size == meta['size'] and file_sha(dest) == meta['sha256'],
                          'Invalid file in backup')
                (stage / 'manifest.json').write_text(json.dumps(info, ensure_ascii=False, indent=2), encoding='utf8')
        stage.rename(output)
    return len(info['objects'])
