import { app, BrowserWindow, dialog, ipcMain } from 'electron';
import { writeFile } from 'node:fs/promises';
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
	ipcMain.handle('licensing-save-request', async (event, serialNumber) => {
		const request = createActivationRequest(serialNumber, currentDeviceId());
		const window = BrowserWindow.fromWebContents(event.sender);
		const { canceled, filePath } = await dialog.showSaveDialog(window, {
			defaultPath: path.join(app.getPath('downloads'), 'sgio-activation-request.json'),
			filters: [{ name: 'JSON', extensions: ['json'] }],
		});
		if (canceled || !filePath) return null;
		await writeFile(filePath, `${JSON.stringify(request, null, 2)}\n`, 'utf8');
		return filePath;
	});
	return { getStatus: () => activation.getStatus() };
}
