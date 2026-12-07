import { app, clipboard, ipcMain } from 'electron';
import path from 'node:path';
import { createActivationStore } from '../licensing/activationStore.js';
import { getDeviceId } from '../licensing/deviceId.js';
import { createActivationRequest } from '../licensing/protocol.js';

let cachedDeviceId;

function currentDeviceId() {
	cachedDeviceId ??= getDeviceId();
	return cachedDeviceId;
}

export function registerLicensingIpc({ profile, publicKeys }) {
	const activation = createActivationStore({
		file: path.join(app.getPath('userData'), 'licensing', `${profile}.json`),
		publicKeys,
		getDeviceId: currentDeviceId,
		allowReset: profile === 'debug',
	});
	ipcMain.handle('licensing-get-device-id', () => currentDeviceId());
	ipcMain.handle('licensing-get-status', () => activation.getStatus());
	ipcMain.handle('licensing-activate', (_event, serialNumber, code) =>
		activation.activate(serialNumber, code)
	);
	ipcMain.handle('licensing-reset', () => activation.reset());
	ipcMain.handle('licensing-create-request', (_event, serialNumber) => {
		const request = createActivationRequest(serialNumber, currentDeviceId());
		return JSON.stringify(request, null, 2);
	});
	ipcMain.handle('licensing-copy-text', (_event, value) => {
		if (typeof value !== 'string' || value.length === 0 || value.length > 4096) {
			throw new Error('Invalid text to copy');
		}
		clipboard.writeText(value);
	});
	return { getStatus: () => activation.getStatus() };
}
