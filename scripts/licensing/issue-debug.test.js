import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import test from 'node:test';
import { fileURLToPath, URL } from 'node:url';
import {
	createActivationRequest,
	verifyActivationCode,
} from '../../electron/licensing/protocol.js';
import { loadTrustedPublicKeys } from '../../electron/licensing/trustedKeys.js';

test('debug issuer creates a code accepted by the debug key only', t => {
	const directory = mkdtempSync(path.join(os.tmpdir(), 'sgio-debug-code-'));
	t.after(() => rmSync(directory, { recursive: true, force: true }));
	const serialNumber = 'DEBUG-1234567890';
	const deviceId = 'SGIO-PC-1234-5678-9ABC-DEF0-1234-5678';
	const requestFile = path.join(directory, 'request.json');
	writeFileSync(requestFile, JSON.stringify(createActivationRequest(serialNumber, deviceId)));
	const result = spawnSync(
		process.execPath,
		[fileURLToPath(new URL('./issue-debug.js', import.meta.url)), requestFile],
		{ encoding: 'utf8' }
	);
	assert.equal(result.status, 0, result.stderr);
	const publicKeys = loadTrustedPublicKeys(
		fileURLToPath(
			new URL('../../electron/licensing/debug-trusted-public-keys.json', import.meta.url)
		)
	);
	verifyActivationCode(result.stdout.trim(), { serialNumber, deviceId, publicKeys });
	assert.throws(() =>
		verifyActivationCode(result.stdout.trim(), { serialNumber, deviceId, publicKeys: {} })
	);
});
