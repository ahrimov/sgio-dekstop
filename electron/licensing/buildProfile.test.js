import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { getBuildProfile, loadBuildPublicKeys } from './buildProfile.js';
import { publicKeyId } from './protocol.js';

test('unpackaged development selects the debug key, while start selects production', () => {
	assert.equal(getBuildProfile({ isPackaged: false, args: ['electron', '.', '--dev'] }), 'debug');
	assert.equal(getBuildProfile({ isPackaged: false, args: ['electron', '.'] }), 'prod');
	assert.equal(Object.keys(loadBuildPublicKeys({ isPackaged: false }, 'debug')).length, 1);
});

test('packaged profile ignores command line and uses only its bundled key file', t => {
	const resourcesPath = mkdtempSync(path.join(os.tmpdir(), 'sgio-build-profile-'));
	t.after(() => rmSync(resourcesPath, { recursive: true, force: true }));
	const licensingPath = path.join(resourcesPath, 'licensing');
	mkdirSync(licensingPath);
	writeFileSync(path.join(licensingPath, 'build-profile.json'), '{"profile":"prod"}');
	const profile = getBuildProfile({
		isPackaged: true,
		resourcesPath,
		args: ['sgio-desktop', '--dev'],
	});
	assert.equal(profile, 'prod');
	assert.throws(
		() => loadBuildPublicKeys({ isPackaged: true, resourcesPath }, profile),
		/ENOENT/
	);
	copyFileSync(
		fileURLToPath(new URL('./debug-trusted-public-keys.json', import.meta.url)),
		path.join(licensingPath, 'trusted-public-keys.json')
	);
	assert.throws(
		() => loadBuildPublicKeys({ isPackaged: true, resourcesPath }, profile),
		/must not trust the debug public key/
	);
	const { publicKey } = generateKeyPairSync('ed25519');
	const realId = publicKeyId(publicKey);
	writeFileSync(
		path.join(licensingPath, 'trusted-public-keys.json'),
		JSON.stringify({ [realId]: publicKey.export({ format: 'pem', type: 'spki' }) })
	);
	assert.deepEqual(
		Object.keys(loadBuildPublicKeys({ isPackaged: true, resourcesPath }, profile)),
		[realId]
	);
	writeFileSync(path.join(licensingPath, 'trusted-public-keys.json'), '{}');
	assert.throws(
		() => loadBuildPublicKeys({ isPackaged: true, resourcesPath }, profile),
		/no trusted license public keys/
	);
});
