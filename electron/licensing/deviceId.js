import { execFileSync } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { LICENSE_PRODUCT } from './protocol.js';

// Fixed application-specific derivation key. This is not a license-signing secret.
const DERIVATION_KEY = Buffer.from(
	'9abe7a8c18abbb5e994fc030a8f86c1278b51632b787197c0883acfb40adc76a',
	'hex'
);
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MACHINE_ID_PATTERN = /^[0-9a-f]{32}$/i;

function normalizeId(value, allowUnhyphenated = false) {
	if (typeof value !== 'string') return null;
	const trimmed = value.trim();
	if (!UUID_PATTERN.test(trimmed) && !(allowUnhyphenated && MACHINE_ID_PATTERN.test(trimmed))) {
		return null;
	}
	const normalized = trimmed.replaceAll('-', '').toLowerCase();
	if (/^([0-9a-f])\1{31}$/.test(normalized)) return null;
	return normalized;
}

function runCommand(execute, file, args) {
	try {
		return execute(file, args, {
			encoding: 'utf8',
			timeout: 5000,
			maxBuffer: 16 * 1024,
			windowsHide: true,
		});
	} catch {
		return null;
	}
}

function readText(readFile, file) {
	try {
		return readFile(file, 'utf8');
	} catch {
		return null;
	}
}

function getWindowsIdentity(execute) {
	const output = runCommand(execute, 'powershell.exe', [
		'-NoProfile',
		'-NonInteractive',
		'-Command',
		'(Get-CimInstance -ClassName Win32_ComputerSystemProduct).UUID',
	]);
	const hardwareId = normalizeId(output);
	if (hardwareId) return { source: 'hardware-uuid', value: hardwareId };

	const registry = runCommand(execute, 'reg.exe', [
		'query',
		'HKLM\\SOFTWARE\\Microsoft\\Cryptography',
		'/v',
		'MachineGuid',
	]);
	const machineGuid = registry?.match(/MachineGuid\s+REG_\w+\s+([^\s]+)/i)?.[1];
	const osId = normalizeId(machineGuid, true);
	return osId ? { source: 'os-id', value: osId } : null;
}

function getMacIdentity(execute) {
	const output = runCommand(execute, 'ioreg', ['-rd1', '-c', 'IOPlatformExpertDevice']);
	const platformUuid = output?.match(/"IOPlatformUUID"\s*=\s*"([^"]+)"/)?.[1];
	const hardwareId = normalizeId(platformUuid);
	return hardwareId ? { source: 'hardware-uuid', value: hardwareId } : null;
}

function getLinuxIdentity(readFile) {
	for (const file of ['/etc/machine-id', '/var/lib/dbus/machine-id']) {
		const osId = normalizeId(readText(readFile, file), true);
		if (osId) return { source: 'os-id', value: osId };
	}
	return null;
}

/** Returns a stable, application-specific ID without exposing raw OS or hardware identifiers. */
export function getDeviceId({
	platform = process.platform,
	execute = execFileSync,
	readFile = readFileSync,
} = {}) {
	let identity;
	if (platform === 'win32') identity = getWindowsIdentity(execute);
	else if (platform === 'darwin') identity = getMacIdentity(execute);
	else if (platform === 'linux') identity = getLinuxIdentity(readFile);
	else throw new Error('Unsupported platform for activation');

	if (!identity) throw new Error('Unable to determine computer identifier');

	const digest = createHmac('sha256', DERIVATION_KEY)
		.update(`${LICENSE_PRODUCT}\0device-v1\0${platform}\0${identity.source}\0${identity.value}`)
		.digest('hex')
		.slice(0, 24)
		.toUpperCase();
	return `SGIO-PC-${digest.match(/.{4}/g).join('-')}`;
}
