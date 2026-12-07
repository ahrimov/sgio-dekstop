import {
	createPrivateKey,
	createPublicKey,
	generateKeyPairSync,
	randomBytes,
	sign,
} from 'node:crypto';
import console from 'node:console';
import {
	closeSync,
	existsSync,
	mkdirSync,
	openSync,
	readFileSync,
	realpathSync,
	renameSync,
	rmdirSync,
	unlinkSync,
	writeFileSync,
} from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import {
	createActivationRequest,
	encodeActivationCode,
	LICENSE_PRODUCT,
	LICENSE_VERSION,
	publicKeyId,
	serializeLicensePayload,
	verifyActivationCode,
} from '../../electron/licensing/protocol.js';
import { createRegistryWorkbook } from './registryWorkbook.js';

const PRIVATE_KEY_FILE = 'private-key.pem';
const PUBLIC_KEY_FILE = 'public-key.pem';
const REGISTRY_FILE = 'registry.json';
const WORKBOOK_FILE = 'registry.xlsx';
const LOCK_FILE = 'registry.lock';

function resolveIssuerDirectory(directory) {
	if (typeof directory !== 'string' || !directory.trim()) {
		throw new Error('Issuer directory is required');
	}
	const requested = path.resolve(directory);
	let resolved;
	try {
		resolved = realpathSync(requested);
	} catch (error) {
		if (error.code !== 'ENOENT') throw error;
		resolved = path.join(realpathSync(path.dirname(requested)), path.basename(requested));
	}
	for (let current = resolved; ; current = path.dirname(current)) {
		if (existsSync(path.join(current, '.git'))) {
			throw new Error('Issuer directory must be outside a Git working tree');
		}
		if (path.dirname(current) === current) break;
	}
	return resolved;
}

function filePath(directory, name) {
	return path.join(resolveIssuerDirectory(directory), name);
}

function readRegistry(directory) {
	const registry = JSON.parse(readFileSync(filePath(directory, REGISTRY_FILE), 'utf8'));
	if (
		registry?.version !== LICENSE_VERSION ||
		registry.product !== LICENSE_PRODUCT ||
		typeof registry.keyId !== 'string' ||
		!Array.isArray(registry.serials)
	) {
		throw new Error('Invalid issuer registry');
	}
	const seen = new Set();
	for (const item of registry.serials) {
		if (
			typeof item?.serialNumber !== 'string' ||
			seen.has(item.serialNumber) ||
			(item.revokedAt !== undefined && typeof item.revokedAt !== 'string')
		) {
			throw new Error('Invalid issuer registry');
		}
		seen.add(item.serialNumber);
	}
	return registry;
}

function writeRegistry(directory, registry) {
	const temporaryFile = filePath(
		directory,
		`${REGISTRY_FILE}.${randomBytes(8).toString('hex')}.tmp`
	);
	try {
		writeFileSync(temporaryFile, `${JSON.stringify(registry, null, 2)}\n`, {
			flag: 'wx',
			mode: 0o600,
		});
		renameSync(temporaryFile, filePath(directory, REGISTRY_FILE));
	} catch (error) {
		try {
			unlinkSync(temporaryFile);
		} catch {
			// The temporary file may not have been created.
		}
		throw error;
	}
	try {
		writeRegistryWorkbook(directory, registry);
	} catch (error) {
		console.warn(`Registry saved, but registry.xlsx could not be updated: ${error.message}`);
	}
}

function writeRegistryWorkbook(directory, registry) {
	const file = filePath(directory, WORKBOOK_FILE);
	const temporaryFile = `${file}.${randomBytes(8).toString('hex')}.tmp`;
	try {
		writeFileSync(temporaryFile, createRegistryWorkbook(registry), {
			flag: 'wx',
			mode: 0o600,
		});
		renameSync(temporaryFile, file);
	} catch (error) {
		try {
			unlinkSync(temporaryFile);
		} catch {
			// The temporary file may not have been created.
		}
		throw error;
	}
}

function withRegistryLock(directory, operation) {
	const lockFile = filePath(directory, LOCK_FILE);
	let descriptor;
	try {
		descriptor = openSync(lockFile, 'wx', 0o600);
	} catch (error) {
		if (error.code === 'EEXIST') {
			throw new Error('Issuer registry is locked; check for another issuer process');
		}
		throw error;
	}
	try {
		writeFileSync(descriptor, `${process.pid}\n`);
		return operation(readRegistry(directory));
	} finally {
		closeSync(descriptor);
		unlinkSync(lockFile);
	}
}

function validateRequest(request) {
	if (
		request === null ||
		typeof request !== 'object' ||
		Array.isArray(request) ||
		Object.keys(request).length !== 4 ||
		request.version !== LICENSE_VERSION ||
		request.product !== LICENSE_PRODUCT
	) {
		throw new Error('Invalid activation request');
	}
	return createActivationRequest(request.serialNumber, request.deviceId);
}

/** Creates the author's private key, public key and empty registry outside the app project. */
export function initializeIssuer(directory) {
	const resolved = resolveIssuerDirectory(directory);
	const { privateKey, publicKey } = generateKeyPairSync('ed25519');
	const keyId = publicKeyId(publicKey);
	mkdirSync(resolved, { mode: 0o700 });
	try {
		writeFileSync(
			filePath(resolved, PRIVATE_KEY_FILE),
			privateKey.export({ format: 'pem', type: 'pkcs8' }),
			{ flag: 'wx', mode: 0o600 }
		);
		writeFileSync(
			filePath(resolved, PUBLIC_KEY_FILE),
			publicKey.export({ format: 'pem', type: 'spki' }),
			{ flag: 'wx', mode: 0o600 }
		);
		writeFileSync(
			filePath(resolved, REGISTRY_FILE),
			`${JSON.stringify({ version: LICENSE_VERSION, product: LICENSE_PRODUCT, keyId, serials: [] }, null, 2)}\n`,
			{ flag: 'wx', mode: 0o600 }
		);
		writeRegistryWorkbook(resolved, {
			version: LICENSE_VERSION,
			product: LICENSE_PRODUCT,
			keyId,
			serials: [],
		});
	} catch (error) {
		for (const name of [PRIVATE_KEY_FILE, PUBLIC_KEY_FILE, REGISTRY_FILE, WORKBOOK_FILE]) {
			try {
				unlinkSync(filePath(resolved, name));
			} catch {
				// The file may not have been created.
			}
		}
		try {
			rmdirSync(resolved);
		} catch {
			// Preserve unexpected files if the directory is no longer empty.
		}
		throw error;
	}
	return { directory: resolved, keyId };
}

/** Rebuilds the spreadsheet copy for a registry created by an earlier issuer version. */
export function exportRegistryWorkbook(directory) {
	return withRegistryLock(directory, registry => {
		writeRegistryWorkbook(directory, registry);
		return filePath(directory, WORKBOOK_FILE);
	});
}

/** Registers an existing serial or creates a random one for a single computer. */
export function registerSerial(
	directory,
	serialNumber = randomBytes(16).toString('hex').toUpperCase()
) {
	createActivationRequest(serialNumber, 'SGIO-PC-ISSUER-VALIDATION');
	return withRegistryLock(directory, registry => {
		if (registry.serials.some(item => item.serialNumber === serialNumber)) {
			throw new Error('Serial number is already registered');
		}
		registry.serials.push({ serialNumber, activation: null });
		writeRegistry(directory, registry);
		return serialNumber;
	});
}

/** Stops future code issuance for a serial while preserving its issuance history. */
export function revokeSerial(directory, serialNumber) {
	createActivationRequest(serialNumber, 'SGIO-PC-ISSUER-VALIDATION');
	return withRegistryLock(directory, registry => {
		const record = registry.serials.find(item => item.serialNumber === serialNumber);
		if (!record) throw new Error('Serial number is not registered');
		if (record.revokedAt !== undefined) return record.revokedAt;
		record.revokedAt = new Date().toISOString();
		writeRegistry(directory, registry);
		return record.revokedAt;
	});
}

/** Issues once per serial; identical requests return exactly the previously issued code. */
export function issueActivation(directory, request) {
	const { serialNumber, deviceId } = validateRequest(request);
	return withRegistryLock(directory, registry => {
		const record = registry.serials.find(item => item.serialNumber === serialNumber);
		if (!record) throw new Error('Serial number is not registered');
		if (record.revokedAt !== undefined) throw new Error('Serial number is revoked');

		const publicKey = createPublicKey(
			readFileSync(filePath(directory, PUBLIC_KEY_FILE), 'utf8')
		);
		if (publicKeyId(publicKey) !== registry.keyId)
			throw new Error('Issuer public key does not match registry');
		const publicKeys = { [registry.keyId]: publicKey };

		if (record.activation) {
			if (record.activation.deviceId !== deviceId) {
				throw new Error('Serial number is already activated for another computer');
			}
			verifyActivationCode(record.activation.code, { serialNumber, deviceId, publicKeys });
			return record.activation.code;
		}

		const privateKey = createPrivateKey(
			readFileSync(filePath(directory, PRIVATE_KEY_FILE), 'utf8')
		);
		if (publicKeyId(privateKey) !== registry.keyId)
			throw new Error('Issuer private key does not match registry');
		const issuedAt = new Date().toISOString();
		const payload = serializeLicensePayload({
			serialNumber,
			deviceId,
			issuedAt,
			keyId: registry.keyId,
		});
		const code = encodeActivationCode(payload, sign(null, payload, privateKey));
		verifyActivationCode(code, { serialNumber, deviceId, publicKeys });
		record.activation = { deviceId, issuedAt, code };
		writeRegistry(directory, registry);
		return code;
	});
}

export function readActivationRequest(file) {
	return validateRequest(JSON.parse(readFileSync(file, 'utf8')));
}
