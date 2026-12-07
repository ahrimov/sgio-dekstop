import { createPublicKey } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { publicKeyId } from './protocol.js';

export const TRUSTED_KEYS_FILE = fileURLToPath(
	new URL('./trusted-public-keys.json', import.meta.url)
);

export function parsePublicKeyPem(pem) {
	if (
		typeof pem !== 'string' ||
		!/^-----BEGIN PUBLIC KEY-----\r?\n(?:[A-Za-z0-9+/=]+\r?\n)+-----END PUBLIC KEY-----\s*$/.test(
			pem
		)
	) {
		throw new Error('Expected a public-key.pem file');
	}
	const key = createPublicKey(pem);
	publicKeyId(key);
	return key;
}

export function parseTrustedPublicKeys(record) {
	if (record === null || typeof record !== 'object' || Array.isArray(record)) {
		throw new Error('Invalid trusted public keys');
	}
	const publicKeys = Object.create(null);
	for (const [id, pem] of Object.entries(record)) {
		const key = parsePublicKeyPem(pem);
		if (publicKeyId(key) !== id) throw new Error('Trusted public key ID mismatch');
		publicKeys[id] = key;
	}
	return publicKeys;
}

export function loadTrustedPublicKeys(file = TRUSTED_KEYS_FILE) {
	return parseTrustedPublicKeys(JSON.parse(readFileSync(file, 'utf8')));
}

export function installTrustedPublicKey(pem, file = TRUSTED_KEYS_FILE) {
	const key = parsePublicKeyPem(pem);
	const id = publicKeyId(key);
	loadTrustedPublicKeys(file);
	const existing = JSON.parse(readFileSync(file, 'utf8'));
	const publicPem = key.export({ format: 'pem', type: 'spki' });
	writeFileSync(file, `${JSON.stringify({ ...existing, [id]: publicPem }, null, 2)}\n`);
	return id;
}
