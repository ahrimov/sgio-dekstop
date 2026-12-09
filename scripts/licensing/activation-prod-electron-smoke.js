import assert from 'node:assert/strict';
import console from 'node:console';
import { generateKeyPairSync, sign } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, URL } from 'node:url';
import { app, BrowserWindow, dialog, ipcMain, net, protocol } from 'electron';
import { registerFsIpc } from '../../electron/ipc/fsHandlers.js';
import { createGuardedIpcMain } from '../../electron/ipc/guardedIpcMain.js';
import { registerLicensingIpc } from '../../electron/ipc/licensingHandlers.js';
import { registerPathIpc } from '../../electron/ipc/pathHandlers.js';
import {
	encodeActivationCode,
	publicKeyId,
	serializeLicensePayload,
} from '../../electron/licensing/protocol.js';
import {
	registerTileProtocol,
	registerTileSchemePrivileges,
} from '../../electron/tiles/tileProtocol.js';
import { TILE_SCHEME } from '../../electron/tiles/tilePathResolver.js';

const directory = mkdtempSync(path.join(os.tmpdir(), 'sgio-activation-prod-ipc-'));
app.setPath('userData', directory);
registerTileSchemePrivileges();

app.whenReady().then(async () => {
	let window;
	try {
		const { publicKey, privateKey } = generateKeyPairSync('ed25519');
		const license = registerLicensingIpc({
			profile: 'prod',
			publicKeys: { [publicKeyId(publicKey)]: publicKey },
		});
		const canUseApp = () => license.getStatus().state === 'active';
		const guarded = createGuardedIpcMain(ipcMain, canUseApp);
		registerFsIpc(guarded);
		registerPathIpc(guarded);
		registerTileProtocol(undefined, undefined, canUseApp);
		const dataFile = path.join(directory, 'protected.txt');
		writeFileSync(dataFile, 'protected app data');
		window = new BrowserWindow({
			show: false,
			webPreferences: {
				contextIsolation: true,
				nodeIntegration: false,
				preload: fileURLToPath(new URL('../../electron/preload.js', import.meta.url)),
			},
		});
		await window.loadFile(
			fileURLToPath(new URL('../../public/dist/prod/index.html', import.meta.url))
		);
		const firstScreen = await window.webContents.executeJavaScript(`new Promise(resolve => {
			const started = Date.now();
			const timer = setInterval(() => {
				const serialInput = document.getElementById('sgio-serial-number');
				if (serialInput || Date.now() - started > 5000) {
					clearInterval(timer);
					resolve({
						activationVisible: Boolean(serialInput),
						appVisible: Boolean(document.querySelector('.app-container')),
					});
				}
			}, 20);
		})`);
		assert.deepEqual(firstScreen, { activationVisible: true, appVisible: false });
		await window.loadURL(
			'data:text/html,<html><body>production activation smoke</body></html>'
		);
		const invoke = code => window.webContents.executeJavaScript(code);
		assert.deepEqual(await invoke('window.electronAPI.getLicenseStatus()'), {
			state: 'inactive',
		});
		await assert.rejects(invoke('window.electronAPI.getAppDataPath()'), /Активация/);
		await assert.rejects(
			invoke(`window.electronAPI.readFile(${JSON.stringify(dataFile)})`),
			/Активация/
		);
		assert.equal((await net.fetch('sgio-tile://tiles/yand_map/10/666/708.png')).status, 403);
		const serialNumber = 'PROD-IPC-SMOKE';
		const deviceId = await invoke('window.electronAPI.getLicenseDeviceId()');
		const payload = serializeLicensePayload({
			serialNumber,
			deviceId,
			issuedAt: '2026-01-01T00:00:00.000Z',
			keyId: publicKeyId(privateKey),
		});
		const code = encodeActivationCode(payload, sign(null, payload, privateKey));
		assert.equal(
			(
				await invoke(
					`window.electronAPI.activateLicense(${JSON.stringify(serialNumber)}, ${JSON.stringify(code)})`
				)
			).state,
			'active'
		);
		assert.equal(
			await invoke(`window.electronAPI.readFile(${JSON.stringify(dataFile)})`),
			'protected app data'
		);
		assert.equal((await net.fetch('sgio-tile://tiles/yand_map/10/666/708.png')).status, 200);
		await assert.rejects(invoke('window.electronAPI.resetLicenseActivation()'), /debug builds/);
		const savedFile = path.join(directory, 'licensing', 'prod.json');
		mkdirSync(path.dirname(savedFile), { recursive: true });
		writeFileSync(savedFile, '{broken');
		assert.equal((await invoke('window.electronAPI.getLicenseStatus()')).state, 'invalid');
		await assert.rejects(invoke('window.electronAPI.getAppDataPath()'), /Активация/);
		await window.loadFile(
			fileURLToPath(new URL('../../public/dist/prod/index.html', import.meta.url))
		);
		assert.equal(
			await invoke(`new Promise(resolve => {
				const started = Date.now();
				const timer = setInterval(() => {
					if (document.getElementById('sgio-serial-number') || Date.now() - started > 5000) {
						clearInterval(timer);
						resolve(Boolean(document.getElementById('sgio-serial-number')));
						}
				}, 20);
			})`),
			true
		);
		assert.equal(
			await invoke(`(() => {
				const input = document.getElementById('sgio-serial-number');
				Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, ${JSON.stringify(serialNumber)});
				input.dispatchEvent(new Event('input', { bubbles: true }));
				return input.value;
			})()`),
			serialNumber
		);
		assert.equal(
			await invoke(`new Promise(resolve => {
				const started = Date.now();
				const timer = setInterval(() => {
					const button = [...document.querySelectorAll('button')].find(item => item.textContent.trim() === 'Продолжить');
					if (button && !button.disabled) {
						clearInterval(timer);
						button.click();
						resolve(true);
					} else if (Date.now() - started > 5000) {
						clearInterval(timer);
						resolve(false);
					}
				}, 20);
			})`),
			true
		);
		assert.equal(
			await invoke(`new Promise(resolve => {
				const started = Date.now();
				const timer = setInterval(() => {
					const input = document.getElementById('sgio-activation-code');
					if (input || Date.now() - started > 5000) {
						clearInterval(timer);
						resolve(Boolean(input));
					}
				}, 20);
			})`),
			true
		);
		const requestFile = path.join(directory, 'sgio-activation-request.json');
		dialog.showSaveDialog = async (_window, options) => {
			assert.equal(path.basename(options.defaultPath), 'sgio-activation-request.json');
			return { canceled: false, filePath: requestFile };
		};
		assert.equal(
			await invoke(`(() => {
				const button = [...document.querySelectorAll('button')].find(item => item.textContent.trim() === 'Скачать запрос JSON');
				button?.click();
				return Boolean(button);
			})()`),
			true
		);
		assert.equal(
			await invoke(`new Promise(resolve => {
				const started = Date.now();
				const timer = setInterval(() => {
					if (document.body.textContent.includes('Файл сохранён:') || Date.now() - started > 5000) {
						clearInterval(timer);
						resolve(document.body.textContent.includes('Файл сохранён:'));
					}
				}, 20);
			})`),
			true
		);
		assert.deepEqual(JSON.parse(readFileSync(requestFile, 'utf8')), {
			version: 1,
			product: 'sgio-desktop',
			serialNumber,
			deviceId,
		});
		await invoke(`(() => {
			const input = document.getElementById('sgio-activation-code');
			Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(input, ${JSON.stringify(code)});
			input.dispatchEvent(new Event('input', { bubbles: true }));
		})()`);
		assert.equal(
			await invoke(`new Promise(resolve => {
				const started = Date.now();
				const timer = setInterval(() => {
					const button = [...document.querySelectorAll('button')].find(item => item.textContent.trim() === 'Активировать');
					if (button && !button.disabled) {
						clearInterval(timer);
						button.click();
						resolve(true);
					} else if (Date.now() - started > 5000) {
						clearInterval(timer);
						resolve(false);
					}
				}, 20);
			})`),
			true
		);
		assert.equal(
			await invoke(`new Promise(resolve => {
				const started = Date.now();
				const timer = setInterval(() => {
					const unlocked = Boolean(document.querySelector('.app')) && !document.getElementById('sgio-serial-number');
					if (unlocked || Date.now() - started > 5000) {
						clearInterval(timer);
						resolve(unlocked);
					}
				}, 20);
			})`),
			true
		);
		console.log('Production renderer → preload → guarded IPC and tile smoke test passed.');
		window.close();
		protocol.unhandle(TILE_SCHEME);
		rmSync(directory, { recursive: true, force: true });
		app.quit();
	} catch (error) {
		console.error(error);
		window?.close();
		protocol.unhandle(TILE_SCHEME);
		rmSync(directory, { recursive: true, force: true });
		app.exit(1);
	}
});
