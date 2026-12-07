import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { createActivationRequest, LICENSE_VERSION, verifyActivationCode } from './protocol.js';

function readSavedActivation(file) {
	const saved = JSON.parse(readFileSync(file, 'utf8'));
	if (
		saved === null ||
		typeof saved !== 'object' ||
		Array.isArray(saved) ||
		Object.keys(saved).length !== 3 ||
		saved.version !== LICENSE_VERSION ||
		typeof saved.serialNumber !== 'string' ||
		typeof saved.code !== 'string'
	) {
		throw new Error('Invalid saved activation');
	}
	return saved;
}

function saveActivation(file, value) {
	mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
	const temporaryFile = `${file}.${process.pid}.${randomBytes(8).toString('hex')}.tmp`;
	try {
		writeFileSync(temporaryFile, `${JSON.stringify(value, null, 2)}\n`, {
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

export function createActivationStore({ file, publicKeys, getDeviceId, allowReset = false }) {
	function getStatus() {
		let saved;
		try {
			saved = readSavedActivation(file);
		} catch (error) {
			if (error.code === 'ENOENT') return { state: 'inactive' };
			if (error instanceof SyntaxError || error.message === 'Invalid saved activation') {
				return { state: 'invalid' };
			}
			throw error;
		}
		const deviceId = getDeviceId();
		try {
			const payload = verifyActivationCode(saved.code, {
				serialNumber: saved.serialNumber,
				deviceId,
				publicKeys,
			});
			return {
				state: 'active',
				serialNumber: saved.serialNumber,
				issuedAt: payload.issuedAt,
			};
		} catch {
			return { state: 'invalid', serialNumber: saved.serialNumber };
		}
	}

	function activate(serialNumber, code) {
		const deviceId = getDeviceId();
		createActivationRequest(serialNumber, deviceId);
		if (typeof code !== 'string') throw new Error('Invalid activation code');
		const normalizedCode = code.trim();
		const payload = verifyActivationCode(normalizedCode, {
			serialNumber,
			deviceId,
			publicKeys,
		});
		saveActivation(file, { version: LICENSE_VERSION, serialNumber, code: normalizedCode });
		return { state: 'active', serialNumber, issuedAt: payload.issuedAt };
	}

	function reset() {
		if (!allowReset) throw new Error('Activation reset is available only in debug builds');
		try {
			unlinkSync(file);
		} catch (error) {
			if (error.code !== 'ENOENT') throw error;
		}
		return { state: 'inactive' };
	}

	return { getStatus, activate, reset };
}
