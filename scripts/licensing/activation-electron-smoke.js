import assert from 'node:assert/strict';
import console from 'node:console';
import { createPrivateKey, sign } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, URL } from 'node:url';
import { app, BrowserWindow } from 'electron';
import { registerLicensingIpc } from '../../electron/ipc/licensingHandlers.js';
import {
	encodeActivationCode,
	publicKeyId,
	serializeLicensePayload,
} from '../../electron/licensing/protocol.js';
import { loadTrustedPublicKeys } from '../../electron/licensing/trustedKeys.js';

const directory = mkdtempSync(path.join(os.tmpdir(), 'sgio-activation-ipc-'));
app.setPath('userData', directory);

app.whenReady().then(async () => {
	let window;
	try {
		const publicKeys = loadTrustedPublicKeys(
			fileURLToPath(
				new URL('../../electron/licensing/debug-trusted-public-keys.json', import.meta.url)
			)
		);
		registerLicensingIpc({ profile: 'debug', publicKeys });
		window = new BrowserWindow({
			show: false,
			webPreferences: {
				contextIsolation: true,
				preload: fileURLToPath(new URL('../../electron/preload.js', import.meta.url)),
			},
		});
		await window.loadURL('data:text/html,<html><body>activation IPC smoke</body></html>');
		const serialNumber = 'DEBUG-IPC-SMOKE';
		const deviceId = await window.webContents.executeJavaScript(
			'window.electronAPI.getLicenseDeviceId()'
		);
		const requestJson = await window.webContents.executeJavaScript(
			`window.electronAPI.createActivationRequest(${JSON.stringify(serialNumber)})`
		);
		assert.deepEqual(JSON.parse(requestJson), {
			version: 1,
			product: 'sgio-desktop',
			serialNumber,
			deviceId,
		});
		assert.deepEqual(
			await window.webContents.executeJavaScript('window.electronAPI.getLicenseStatus()'),
			{ state: 'inactive' }
		);
		const privateKey = createPrivateKey(
			readFileSync(
				fileURLToPath(new URL('./fixtures/debug-test-private-key.pem', import.meta.url)),
				'utf8'
			)
		);
		const payload = serializeLicensePayload({
			serialNumber,
			deviceId,
			issuedAt: '2026-01-01T00:00:00.000Z',
			keyId: publicKeyId(privateKey),
		});
		const code = encodeActivationCode(payload, sign(null, payload, privateKey));
		const activated = await window.webContents.executeJavaScript(
			`window.electronAPI.activateLicense(${JSON.stringify(serialNumber)}, ${JSON.stringify(code)})`
		);
		assert.equal(activated.state, 'active');
		assert.equal(activated.serialNumber, serialNumber);
		assert.equal(
			(await window.webContents.executeJavaScript('window.electronAPI.getLicenseStatus()'))
				.state,
			'active'
		);
		assert.deepEqual(
			await window.webContents.executeJavaScript(
				'window.electronAPI.resetLicenseActivation()'
			),
			{ state: 'inactive' }
		);
		assert.deepEqual(
			await window.webContents.executeJavaScript('window.electronAPI.getLicenseStatus()'),
			{ state: 'inactive' }
		);
		assert.equal(
			(
				await window.webContents.executeJavaScript(
					`window.electronAPI.activateLicense(${JSON.stringify(serialNumber)}, ${JSON.stringify(code)})`
				)
			).state,
			'active'
		);
		console.log('Electron renderer → preload → licensing IPC smoke test passed.');
		window.close();
		rmSync(directory, { recursive: true, force: true });
		app.quit();
	} catch (error) {
		console.error(error);
		window?.close();
		rmSync(directory, { recursive: true, force: true });
		app.exit(1);
	}
});
