import { createHash, createPublicKey, verify } from 'node:crypto';

export const LICENSE_PRODUCT = 'sgio-desktop';
export const LICENSE_VERSION = 1;
export const ACTIVATION_CODE_PREFIX = 'SGIO-LIC1';

/** Stable identifier shared by the issuer registry and the application's trusted key list. */
export function publicKeyId(key) {
	const publicKey = key.type === 'public' ? key : createPublicKey(key);
	if (publicKey.asymmetricKeyType !== 'ed25519') {
		throw new Error('Public key must be Ed25519');
	}
	return createHash('sha256')
		.update(publicKey.export({ format: 'der', type: 'spki' }))
		.digest('hex')
		.slice(0, 16);
}

const MAX_SERIAL_LENGTH = 128;
const MAX_DEVICE_ID_LENGTH = 128;
const MAX_CODE_LENGTH = 2048;
const PAYLOAD_FIELDS = ['version', 'product', 'serialNumber', 'deviceId', 'issuedAt', 'keyId'];

function requireIdentifier(value, name, maxLength) {
	if (
		typeof value !== 'string' ||
		value.length === 0 ||
		value.length > maxLength ||
		value.trim() !== value ||
		/[^\x21-\x7e]/.test(value)
	) {
		throw new Error(`Invalid ${name}`);
	}
	return value;
}

function requireIssuedAt(value) {
	if (
		typeof value !== 'string' ||
		!/^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{3}Z$/.test(value) ||
		new Date(value).toISOString() !== value
	) {
		throw new Error('Invalid issuedAt');
	}
	return value;
}

/** Public request data that can be copied to an email or saved as JSON. */
export function createActivationRequest(serialNumber, deviceId) {
	return {
		version: LICENSE_VERSION,
		product: LICENSE_PRODUCT,
		serialNumber: requireIdentifier(serialNumber, 'serialNumber', MAX_SERIAL_LENGTH),
		deviceId: requireIdentifier(deviceId, 'deviceId', MAX_DEVICE_ID_LENGTH),
	};
}

/** Canonical bytes to sign with an Ed25519 private key held outside the application. */
export function serializeLicensePayload({ serialNumber, deviceId, issuedAt, keyId }) {
	return Buffer.from(
		JSON.stringify({
			version: LICENSE_VERSION,
			product: LICENSE_PRODUCT,
			serialNumber: requireIdentifier(serialNumber, 'serialNumber', MAX_SERIAL_LENGTH),
			deviceId: requireIdentifier(deviceId, 'deviceId', MAX_DEVICE_ID_LENGTH),
			issuedAt: requireIssuedAt(issuedAt),
			keyId: requireIdentifier(keyId, 'keyId', 64),
		}),
		'utf8'
	);
}

/** Encodes a payload and its Ed25519 signature as a copyable activation code. */
export function encodeActivationCode(payloadBytes, signature) {
	if (!Buffer.isBuffer(payloadBytes) || !Buffer.isBuffer(signature) || signature.length !== 64) {
		throw new Error('Invalid activation code input');
	}
	return `${ACTIVATION_CODE_PREFIX}.${payloadBytes.toString('base64url')}.${signature.toString('base64url')}`;
}

function decodeBase64Url(value) {
	if (!/^[A-Za-z0-9_-]+$/.test(value)) {
		throw new Error('Invalid activation code encoding');
	}
	const bytes = Buffer.from(value, 'base64url');
	if (bytes.toString('base64url') !== value) {
		throw new Error('Invalid activation code encoding');
	}
	return bytes;
}

function parseLicensePayload(payloadBytes) {
	const payload = JSON.parse(payloadBytes.toString('utf8'));
	if (
		payload === null ||
		typeof payload !== 'object' ||
		Array.isArray(payload) ||
		Object.keys(payload).length !== PAYLOAD_FIELDS.length ||
		PAYLOAD_FIELDS.some(field => !Object.hasOwn(payload, field)) ||
		payload.version !== LICENSE_VERSION ||
		payload.product !== LICENSE_PRODUCT
	) {
		throw new Error('Unsupported activation code');
	}
	serializeLicensePayload(payload);
	return payload;
}

/** Verifies the signature and binding to the current serial number and device. */
export function verifyActivationCode(code, { serialNumber, deviceId, publicKeys }) {
	if (typeof code !== 'string' || code.length > MAX_CODE_LENGTH) {
		throw new Error('Invalid activation code');
	}
	const parts = code.trim().split('.');
	if (parts.length !== 3 || parts[0] !== ACTIVATION_CODE_PREFIX) {
		throw new Error('Invalid activation code');
	}
	const payloadBytes = decodeBase64Url(parts[1]);
	const signature = decodeBase64Url(parts[2]);
	if (signature.length !== 64) {
		throw new Error('Invalid activation code signature');
	}
	const payload = parseLicensePayload(payloadBytes);
	const publicKey = Object.hasOwn(publicKeys, payload.keyId) ? publicKeys[payload.keyId] : null;
	if (!publicKey || !verify(null, payloadBytes, publicKey, signature)) {
		throw new Error('Invalid activation code signature');
	}
	if (payload.serialNumber !== serialNumber || payload.deviceId !== deviceId) {
		throw new Error('Activation code belongs to another serial number or computer');
	}
	return payload;
}
