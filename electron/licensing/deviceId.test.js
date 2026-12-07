import assert from 'node:assert/strict';
import test from 'node:test';
import { getDeviceId } from './deviceId.js';

const HARDWARE_UUID = '12345678-9abc-4def-8123-456789abcdef';
const SECOND_UUID = 'fedcba98-7654-4def-8123-456789abcdef';

test('macOS uses a stable platform UUID and never displays the raw UUID', () => {
	const execute = () => `    "IOPlatformUUID" = "${HARDWARE_UUID.toUpperCase()}"`;
	const first = getDeviceId({ platform: 'darwin', execute });
	const second = getDeviceId({ platform: 'darwin', execute });
	assert.match(first, /^SGIO-PC-(?:[0-9A-F]{4}-){5}[0-9A-F]{4}$/);
	assert.equal(first, second);
	assert.ok(!first.includes('12345678'));
});

test('Windows uses hardware UUID, and a different UUID produces a different ID', () => {
	const first = getDeviceId({ platform: 'win32', execute: () => HARDWARE_UUID });
	const second = getDeviceId({ platform: 'win32', execute: () => SECOND_UUID });
	assert.notEqual(first, second);
});

test('Windows falls back to MachineGuid when the hardware UUID is missing', () => {
	const execute = file =>
		file === 'powershell.exe'
			? '00000000-0000-0000-0000-000000000000'
			: `    MachineGuid    REG_SZ    ${HARDWARE_UUID}`;
	assert.match(getDeviceId({ platform: 'win32', execute }), /^SGIO-PC-/);
});

test('Linux reads machine-id without accessing root-only DMI data', () => {
	const paths = [];
	const id = getDeviceId({
		platform: 'linux',
		readFile: file => {
			paths.push(file);
			return file === '/etc/machine-id' ? '0123456789abcdef0123456789abcdef\n' : '';
		},
	});
	assert.deepEqual(paths, ['/etc/machine-id']);
	assert.match(id, /^SGIO-PC-/);
});

test('Linux falls back to the D-Bus machine-id when needed', () => {
	const id = getDeviceId({
		platform: 'linux',
		readFile: file =>
			file === '/var/lib/dbus/machine-id' ? '0123456789abcdef0123456789abcdef\n' : '',
	});
	assert.match(id, /^SGIO-PC-/);
});

test('unavailable or placeholder identifiers fail closed', () => {
	assert.throws(() => getDeviceId({ platform: 'darwin', execute: () => '' }));
	assert.throws(() => getDeviceId({ platform: 'linux', readFile: () => '0'.repeat(32) }));
	assert.throws(() => getDeviceId({ platform: 'win32', execute: () => 'not-a-uuid' }));
});
