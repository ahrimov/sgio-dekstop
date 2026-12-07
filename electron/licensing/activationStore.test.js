import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { encodeActivationCode, publicKeyId, serializeLicensePayload } from './protocol.js';
import { createActivationStore } from './activationStore.js';

const SERIAL = 'EXAMPLE-1234567890';
const DEVICE = 'SGIO-PC-1234-5678-9ABC-DEF0-1234-5678';

function makeCode(privateKey, deviceId = DEVICE) {
	const payload = serializeLicensePayload({
		serialNumber: SERIAL,
		deviceId,
		issuedAt: '2026-01-01T00:00:00.000Z',
		keyId: publicKeyId(privateKey),
	});
	return encodeActivationCode(payload, sign(null, payload, privateKey));
}

test('valid activation is saved and rechecked after restart', t => {
	const directory = mkdtempSync(path.join(os.tmpdir(), 'sgio-activation-test-'));
	t.after(() => rmSync(directory, { recursive: true, force: true }));
	const file = path.join(directory, 'user-data', 'activation.json');
	const { publicKey, privateKey } = generateKeyPairSync('ed25519');
	const publicKeys = { [publicKeyId(publicKey)]: publicKey };
	const store = createActivationStore({ file, publicKeys, getDeviceId: () => DEVICE });
	assert.deepEqual(store.getStatus(), { state: 'inactive' });
	const code = makeCode(privateKey);
	assert.deepEqual(store.activate(SERIAL, code), {
		state: 'active',
		serialNumber: SERIAL,
		issuedAt: '2026-01-01T00:00:00.000Z',
	});
	assert.equal(JSON.parse(readFileSync(file, 'utf8')).code, code);
	assert.equal(
		createActivationStore({ file, publicKeys, getDeviceId: () => DEVICE }).getStatus().state,
		'active'
	);
	assert.equal(
		createActivationStore({ file, publicKeys, getDeviceId: () => 'OTHER' }).getStatus().state,
		'invalid'
	);
});

test('invalid codes never replace a saved activation', t => {
	const directory = mkdtempSync(path.join(os.tmpdir(), 'sgio-activation-test-'));
	t.after(() => rmSync(directory, { recursive: true, force: true }));
	const file = path.join(directory, 'activation.json');
	const { publicKey, privateKey } = generateKeyPairSync('ed25519');
	const store = createActivationStore({
		file,
		publicKeys: { [publicKeyId(publicKey)]: publicKey },
		getDeviceId: () => DEVICE,
	});
	store.activate(SERIAL, makeCode(privateKey));
	const before = readFileSync(file, 'utf8');
	assert.throws(() => store.activate(SERIAL, 'BAD-CODE'), /Invalid activation code/);
	assert.throws(() => store.activate('OTHER-SERIAL', makeCode(privateKey)), /another serial/);
	assert.equal(readFileSync(file, 'utf8'), before);
	writeFileSync(file, '{broken');
	assert.deepEqual(store.getStatus(), { state: 'invalid' });
});

test('only a debug store can reset its local activation and activate again', t => {
	const directory = mkdtempSync(path.join(os.tmpdir(), 'sgio-activation-reset-test-'));
	t.after(() => rmSync(directory, { recursive: true, force: true }));
	const file = path.join(directory, 'debug.json');
	const { publicKey, privateKey } = generateKeyPairSync('ed25519');
	const options = {
		file,
		publicKeys: { [publicKeyId(publicKey)]: publicKey },
		getDeviceId: () => DEVICE,
	};
	const debugStore = createActivationStore({ ...options, allowReset: true });
	debugStore.activate(SERIAL, makeCode(privateKey));
	assert.throws(() => createActivationStore(options).reset(), /only in debug builds/);
	assert.equal(debugStore.getStatus().state, 'active');
	assert.deepEqual(debugStore.reset(), { state: 'inactive' });
	assert.deepEqual(debugStore.reset(), { state: 'inactive' });
	assert.deepEqual(debugStore.getStatus(), { state: 'inactive' });
	assert.equal(debugStore.activate(SERIAL, makeCode(privateKey)).state, 'active');
});
