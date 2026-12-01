#!/usr/bin/env python3
"""Create a dedicated local signing key without exposing passwords in argv/output."""
import json
import os
from pathlib import Path
import secrets
import subprocess

root = Path(__file__).resolve().parents[2]
folder = root / 'secrets' / 'android-release'
folder.mkdir(parents=True, exist_ok=True, mode=0o700)
folder.chmod(0o700)
config = folder / 'signing.json'
keystore = folder / 'leaseguard-release.jks'
if config.exists() or keystore.exists():
    raise SystemExit('Signing material already exists; preserve it and use the existing configuration.')
password = secrets.token_urlsafe(48)
env = dict(os.environ, LEASEGUARD_NEW_KEY_PASSWORD=password)
keytool = os.environ.get('KEYTOOL', '/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home/bin/keytool')
subprocess.run([keytool, '-genkeypair', '-noprompt', '-keystore', str(keystore),
                '-storetype', 'PKCS12', '-storepass:env', 'LEASEGUARD_NEW_KEY_PASSWORD',
                '-keypass:env', 'LEASEGUARD_NEW_KEY_PASSWORD', '-alias', 'leaseguard-release',
                '-keyalg', 'RSA', '-keysize', '3072', '-validity', '10000',
                '-dname', 'CN=LeaseGuard Capstone, OU=Educational Project, O=LeaseGuard'],
               env=env, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
keystore.chmod(0o600)
with config.open('x') as output:
    json.dump({'LEASEGUARD_KEYSTORE_PATH': str(keystore), 'LEASEGUARD_STORE_PASSWORD': password,
               'LEASEGUARD_KEY_ALIAS': 'leaseguard-release', 'LEASEGUARD_KEY_PASSWORD': password}, output)
config.chmod(0o600)
print('Created private Android release signing configuration under secrets/android-release (Git ignored).')
