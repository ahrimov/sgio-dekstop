import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createPublicKey } from 'node:crypto';
import {
	mkdirSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	rmSync,
	statSync,
	unlinkSync,
	writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import test from 'node:test';
import { fileURLToPath, URL } from 'node:url';
import { strFromU8, unzipSync } from 'fflate';
import {
	createActivationRequest,
	verifyActivationCode,
} from '../../electron/licensing/protocol.js';
import {
	exportRegistryWorkbook,
	initializeIssuer,
	issueActivation,
	registerSerial,
	revokeSerial,
} from './issuer.js';

const DEVICE_ID = 'SGIO-PC-1234-5678-9ABC-DEF0-1234-5678';

function makeIssuer(t) {
	const parent = mkdtempSync(path.join(os.tmpdir(), 'sgio-issuer-test-'));
	t.after(() => rmSync(parent, { recursive: true, force: true }));
	const directory = path.join(parent, 'author');
	const { keyId } = initializeIssuer(directory);
	return { directory, keyId };
}

function workbookSheets(directory) {
	const parts = unzipSync(readFileSync(path.join(directory, 'registry.xlsx')));
	return [
		strFromU8(parts['xl/worksheets/sheet1.xml']),
		strFromU8(parts['xl/worksheets/sheet2.xml']),
	];
}

test('issuer creates private state outside Git with restricted permissions', t => {
	const { directory, keyId } = makeIssuer(t);
	assert.match(keyId, /^[0-9a-f]{16}$/);
	for (const name of ['private-key.pem', 'public-key.pem', 'registry.json', 'registry.xlsx']) {
		assert.equal(statSync(path.join(directory, name)).mode & 0o777, 0o600);
	}
	assert.match(workbookSheets(directory)[0], /Серийный номер/);
	assert.equal(statSync(directory).mode & 0o777, 0o700);
	assert.throws(() => initializeIssuer(directory));
	assert.throws(
		() =>
			initializeIssuer(
				fileURLToPath(new URL('../../issuer-inside-project', import.meta.url))
			),
		/outside a Git working tree/
	);
});

test('spreadsheet mirrors register, issue, and revoke and can be rebuilt from JSON', t => {
	const { directory, keyId } = makeIssuer(t);
	const serialNumber = registerSerial(directory, '00001234');
	let [licenses, details] = workbookSheets(directory);
	assert.match(licenses, /<c r="A2" t="inlineStr"><is><t xml:space="preserve">00001234<\/t>/);
	assert.match(licenses, /Не выдан/);
	assert.match(details, new RegExp(keyId));
	const code = issueActivation(directory, createActivationRequest(serialNumber, DEVICE_ID));
	[licenses] = workbookSheets(directory);
	assert.match(licenses, /Выдан/);
	assert.ok(licenses.includes(code));
	assert.ok(licenses.includes(DEVICE_ID));
	const revokedAt = revokeSerial(directory, serialNumber);
	[licenses] = workbookSheets(directory);
	assert.match(licenses, /Отозван/);
	assert.ok(licenses.includes(revokedAt));
	const jsonBefore = readFileSync(path.join(directory, 'registry.json'), 'utf8');
	unlinkSync(path.join(directory, 'registry.xlsx'));
	assert.equal(
		exportRegistryWorkbook(directory),
		realpathSync(path.join(directory, 'registry.xlsx'))
	);
	assert.equal(readFileSync(path.join(directory, 'registry.json'), 'utf8'), jsonBefore);
	assert.match(workbookSheets(directory)[0], /Отозван/);
	registerSerial(directory, '=1+1');
	assert.match(
		workbookSheets(directory)[0],
		/<c r="A3" t="inlineStr"><is><t xml:space="preserve">=1\+1<\/t>/
	);
});

test('registered serial gets a signed code that the application can verify', t => {
	const { directory, keyId } = makeIssuer(t);
	const serialNumber = registerSerial(directory, 'EXAMPLE-1234567890');
	const request = createActivationRequest(serialNumber, DEVICE_ID);
	const code = issueActivation(directory, request);
	const publicKey = createPublicKey(readFileSync(path.join(directory, 'public-key.pem'), 'utf8'));
	const payload = verifyActivationCode(code, {
		serialNumber,
		deviceId: DEVICE_ID,
		publicKeys: { [keyId]: publicKey },
	});
	assert.equal(payload.keyId, keyId);
	assert.equal(issueActivation(directory, request), code);
	assert.equal(JSON.parse(readFileSync(path.join(directory, 'registry.json'))).serials.length, 1);
});

test('one serial cannot activate a second computer', t => {
	const { directory } = makeIssuer(t);
	registerSerial(directory, 'EXAMPLE-1234567890');
	issueActivation(directory, createActivationRequest('EXAMPLE-1234567890', DEVICE_ID));
	assert.throws(
		() => issueActivation(directory, createActivationRequest('EXAMPLE-1234567890', 'OTHER')),
		/already activated/
	);
	assert.throws(
		() => issueActivation(directory, createActivationRequest('UNKNOWN', DEVICE_ID)),
		/not registered/
	);
});

test('revocation blocks future issuance and preserves an already issued code', t => {
	const { directory, keyId } = makeIssuer(t);
	const serialNumber = registerSerial(directory, 'EXAMPLE-1234567890');
	const request = createActivationRequest(serialNumber, DEVICE_ID);
	const code = issueActivation(directory, request);
	const revokedAt = revokeSerial(directory, serialNumber);
	assert.match(revokedAt, /^\d{4}-\d{2}-\d{2}T/);
	assert.equal(revokeSerial(directory, serialNumber), revokedAt);
	const registry = JSON.parse(readFileSync(path.join(directory, 'registry.json'), 'utf8'));
	assert.equal(registry.serials[0].revokedAt, revokedAt);
	assert.equal(registry.serials[0].activation.code, code);
	assert.throws(() => issueActivation(directory, request), /revoked/);
	assert.throws(() => registerSerial(directory, serialNumber), /already registered/);
	const publicKey = createPublicKey(readFileSync(path.join(directory, 'public-key.pem'), 'utf8'));
	assert.doesNotThrow(() =>
		verifyActivationCode(code, {
			serialNumber,
			deviceId: DEVICE_ID,
			publicKeys: { [keyId]: publicKey },
		})
	);
});

test('revocation of an unused serial blocks its first issuance', t => {
	const { directory } = makeIssuer(t);
	const serialNumber = registerSerial(directory);
	assert.throws(() => revokeSerial(directory, 'UNKNOWN'), /not registered/);
	revokeSerial(directory, serialNumber);
	assert.throws(
		() => issueActivation(directory, createActivationRequest(serialNumber, DEVICE_ID)),
		/revoked/
	);
});

test('random serials are registered and malformed requests are rejected', t => {
	const { directory } = makeIssuer(t);
	const serial = registerSerial(directory);
	assert.match(serial, /^[0-9A-F]{32}$/);
	assert.throws(() => registerSerial(directory, serial), /already registered/);
	assert.throws(() =>
		issueActivation(directory, {
			...createActivationRequest(serial, DEVICE_ID),
			product: 'another-app',
		})
	);
});

test('CLI completes the author workflow using a request JSON file', t => {
	const parent = mkdtempSync(path.join(os.tmpdir(), 'sgio-issuer-cli-test-'));
	t.after(() => rmSync(parent, { recursive: true, force: true }));
	const directory = path.join(parent, 'author');
	const cli = fileURLToPath(new URL('./cli.js', import.meta.url));
	const run = (...args) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });
	assert.equal(run('init', directory).status, 0);
	const serial = run('new-serial', directory).stdout.trim();
	assert.match(serial, /^[0-9A-F]{32}$/);
	const requestFile = path.join(parent, 'request.json');
	writeFileSync(requestFile, JSON.stringify(createActivationRequest(serial, DEVICE_ID)));
	const first = run('issue', directory, requestFile);
	const second = run('issue', directory, requestFile);
	assert.equal(first.status, 0, first.stderr);
	assert.equal(second.status, 0, second.stderr);
	assert.equal(first.stdout, second.stdout);
	const revoked = run('revoke', directory, serial);
	assert.equal(revoked.status, 0, revoked.stderr);
	assert.match(revoked.stdout, /Previously issued offline activation codes remain valid/);
	const afterRevoke = run('issue', directory, requestFile);
	assert.equal(afterRevoke.status, 1);
	assert.match(afterRevoke.stderr, /revoked/);
	assert.equal(run('export-xlsx', directory).status, 0);
	const workbookFile = path.join(directory, 'registry.xlsx');
	unlinkSync(workbookFile);
	mkdirSync(workbookFile);
	const nextSerial = run('new-serial', directory);
	assert.equal(nextSerial.status, 0, nextSerial.stderr);
	assert.match(nextSerial.stderr, /Registry saved, but registry.xlsx could not be updated/);
	assert.ok(
		JSON.parse(readFileSync(path.join(directory, 'registry.json'), 'utf8')).serials.some(
			item => item.serialNumber === nextSerial.stdout.trim()
		)
	);
	rmSync(workbookFile, { recursive: true });
	assert.equal(run('export-xlsx', directory).status, 0);
	assert.match(workbookSheets(directory)[0], new RegExp(nextSerial.stdout.trim()));
});
