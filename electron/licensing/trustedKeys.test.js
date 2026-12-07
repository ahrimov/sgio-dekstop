import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { publicKeyId } from './protocol.js';
import {
	installTrustedPublicKey,
	loadTrustedPublicKeys,
	parsePublicKeyPem,
	parseTrustedPublicKeys,
} from './trustedKeys.js';

test('trusted key list accepts an Ed25519 public key with its issuer ID', () => {
	const { publicKey } = generateKeyPairSync('ed25519');
	const pem = publicKey.export({ format: 'pem', type: 'spki' });
	const id = publicKeyId(publicKey);
	assert.equal(publicKeyId(parsePublicKeyPem(pem)), id);
	assert.equal(publicKeyId(parseTrustedPublicKeys({ [id]: pem })[id]), id);
});

test('trusted key list rejects private material and mismatched IDs', () => {
	const { privateKey, publicKey } = generateKeyPairSync('ed25519');
	const privatePem = privateKey.export({ format: 'pem', type: 'pkcs8' });
	const publicPem = publicKey.export({ format: 'pem', type: 'spki' });
	assert.throws(() => parsePublicKeyPem(privatePem), /public-key.pem/);
	assert.throws(() => parseTrustedPublicKeys({ wrong: publicPem }), /ID mismatch/);
});

test('installing a public key preserves the existing trusted key list', t => {
	const directory = mkdtempSync(path.join(os.tmpdir(), 'sgio-keys-test-'));
	t.after(() => rmSync(directory, { recursive: true, force: true }));
	const file = path.join(directory, 'trusted-public-keys.json');
	writeFileSync(file, '{}\n');
	const first = generateKeyPairSync('ed25519');
	const second = generateKeyPairSync('ed25519');
	const firstPem = first.publicKey.export({ format: 'pem', type: 'spki' });
	const secondPem = second.publicKey.export({ format: 'pem', type: 'spki' });
	const firstId = installTrustedPublicKey(firstPem, file);
	const secondId = installTrustedPublicKey(secondPem, file);
	assert.deepEqual(Object.keys(loadTrustedPublicKeys(file)).sort(), [firstId, secondId].sort());
	const before = readFileSync(file, 'utf8');
	assert.throws(
		() =>
			installTrustedPublicKey(
				first.privateKey.export({ format: 'pem', type: 'pkcs8' }),
				file
			),
		/public-key.pem/
	);
	assert.equal(readFileSync(file, 'utf8'), before);
});
