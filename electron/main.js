import { app, ipcMain } from 'electron';
import { registerOnlineTileIpc } from './ipc/onlineTileHandlers.js';
import { createMainWindow } from './mainWindow.js';
import { registerFsIpc } from './ipc/fsHandlers.js';
import { registerPathIpc } from './ipc/pathHandlers.js';
import { registerDbIpc, closeAllDatabases } from './ipc/dbHandlers.js';
import { ensureProjectResources } from './resources.js';
import { registerDialogIpc } from './ipc/dialogHandlers.js';
import { registerIliImportIpc } from './ipc/iliImportHandlers.js';
import { registerIliCalcIpc } from './ipc/iliCalcHandlers.js';
import { registerVirtMarkerIpc } from './ipc/virtMarkerHandlers.js';
import { registerLicensingIpc } from './ipc/licensingHandlers.js';
import { createGuardedIpcMain } from './ipc/guardedIpcMain.js';
import { getBuildProfile, loadBuildPublicKeys } from './licensing/buildProfile.js';
import { registerTileProtocol, registerTileSchemePrivileges } from './tiles/tileProtocol.js';

registerTileSchemePrivileges();

app.whenReady().then(async () => {
	const profile = getBuildProfile(app);
	const publicKeys = loadBuildPublicKeys(app, profile);
	await ensureProjectResources();
	const license = registerLicensingIpc({ profile, publicKeys });
	const canUseApp = () => profile !== 'prod' || license.getStatus().state === 'active';
	const appIpc = createGuardedIpcMain(ipcMain, canUseApp);
	registerTileProtocol(undefined, undefined, canUseApp);
	await registerOnlineTileIpc(appIpc);
	registerFsIpc(appIpc);
	registerPathIpc(appIpc);
	registerDbIpc(appIpc);
	registerDialogIpc(appIpc);
	registerIliImportIpc(appIpc);
	registerIliCalcIpc(appIpc);
	registerVirtMarkerIpc(appIpc);
	createMainWindow(profile);
});

app.on('window-all-closed', () => {
	closeAllDatabases();
	app.quit();
});
