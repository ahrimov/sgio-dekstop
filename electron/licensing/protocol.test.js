import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import test from 'node:test';
import {
	createActivationRequest,
	encodeActivationCode,
	serializeLicensePayload,
	verifyActivationCode,
} from './protocol.js';

const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const details = {
	serialNumber: 'EXAMPLE-1234567890',
	deviceId: 'SGIO-PC-1234-5678-9ABC-DEF0-1234-5678',
	issuedAt: '2026-12-06T00:00:00.000Z',
	keyId: 'test-key',
};

function issueCode(values = details) {
	const payload = serializeLicensePayload(values);
	return encodeActivationCode(payload, sign(null, payload, privateKey));
}

test('activation request contains only public fields', () => {
	assert.deepEqual(createActivationRequest(details.serialNumber, details.deviceId), {
		version: 1,
		product: 'sgio-desktop',
		serialNumber: details.serialNumber,
		deviceId: details.deviceId,
	});
});

test('valid signed code verifies for its serial and computer', () => {
	const payload = verifyActivationCode(issueCode(), {
		serialNumber: details.serialNumber,
		deviceId: details.deviceId,
		publicKeys: { 'test-key': publicKey },
	});
	assert.equal(payload.issuedAt, details.issuedAt);
});

test('a valid code does not work with another serial number or computer', () => {
	for (const binding of [
		{ serialNumber: 'OTHER', deviceId: details.deviceId },
		{ serialNumber: details.serialNumber, deviceId: 'OTHER' },
	]) {
		assert.throws(() =>
			verifyActivationCode(issueCode(), {
				...binding,
				publicKeys: { 'test-key': publicKey },
			})
		);
	}
});

test('tampering and unknown signing keys are rejected', () => {
	const code = issueCode();
	const [prefix, payload, signature] = code.split('.');
	const tamperedPayload = Buffer.from(payload, 'base64url')
		.toString('utf8')
		.replace('EXAMPLE', 'CHANGED');
	assert.throws(() =>
		verifyActivationCode(
			`${prefix}.${Buffer.from(tamperedPayload).toString('base64url')}.${signature}`,
			{
				serialNumber: details.serialNumber,
				deviceId: details.deviceId,
				publicKeys: { 'test-key': publicKey },
			}
		)
	);
	assert.throws(() =>
		verifyActivationCode(code, {
			serialNumber: details.serialNumber,
			deviceId: details.deviceId,
			publicKeys: {},
		})
	);
});

test('malformed public request and payload fields are rejected', () => {
	assert.throws(() => createActivationRequest(' EXAMPLE', details.deviceId));
	assert.throws(() => serializeLicensePayload({ ...details, issuedAt: 'yesterday' }));
});
