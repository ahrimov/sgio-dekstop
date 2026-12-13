import { BrowserWindow, Menu, app } from 'electron';
import { fileURLToPath } from 'url';
import path from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function createMainWindow(profile = 'prod') {
	const isDebug = profile === 'debug';
	// The packaged app and its shortcuts keep icon.png; only the window uses the white icon.
	const iconDirectory = app.isPackaged
		? path.join(process.resourcesPath, 'icons')
		: path.join(app.getAppPath(), 'build', 'icons');
	const windowIconPath = path.join(iconDirectory, 'taskbar.png');
	const appId = isDebug ? 'sgio-desktop-debug' : 'sgio-desktop';
	if (process.platform === 'win32') app.setAppUserModelId(appId);

	const mainWindow = new BrowserWindow({
		width: 1400,
		height: 900,
		titleBarStyle: 'hidden',
		...(process.platform !== 'darwin'
			? {
					titleBarOverlay: {
						color: '#003366',
						symbolColor: '#ffffff',
						height: 30,
					},
				}
			: {}),
		webPreferences: {
			nodeIntegration: false,
			contextIsolation: true,
			enableRemoteModule: true,
			devTools: isDebug,
			webSecurity: false,
			allowRunningInsecureContent: true,
			preload: path.join(__dirname, 'preload.js'),
		},
		...(process.platform !== 'darwin' ? { icon: windowIconPath } : {}),
	});
	if (process.platform === 'win32') {
		// The installed app's taskbar group can use the shortcut icon instead of the window icon.
		mainWindow.setAppDetails({
			appId,
			appIconPath: path.join(iconDirectory, 'taskbar.ico'),
			...(app.isPackaged
				? { relaunchCommand: process.execPath, relaunchDisplayName: app.getName() }
				: {}),
		});
	}
	mainWindow.maximize();

	if (isDebug) {
		const rendererDirectory = app.isPackaged ? 'debug' : 'dev';
		mainWindow.loadFile(
			path.join(app.getAppPath(), 'public', 'dist', rendererDirectory, 'index.html')
		);
		mainWindow.webContents.on('did-finish-load', () => mainWindow.webContents.openDevTools());
	} else {
		mainWindow.loadFile(path.join(app.getAppPath(), 'public', 'dist', 'prod', 'index.html'));
	}

	mainWindow.webContents.on('context-menu', (_event, params) => {
		const isTextField =
			params.isEditable || Boolean(params.inputFieldType && params.inputFieldType !== 'none');
		const template = isTextField
			? [
					...(params.isEditable ? [{ label: 'Вырезать', role: 'cut' }] : []),
					{ label: 'Копировать', role: 'copy' },
					...(params.isEditable ? [{ label: 'Вставить', role: 'paste' }] : []),
				]
			: isDebug
				? [
						{
							label: 'Inspect Element',
							click: () => {
								mainWindow.webContents.inspectElement(params.x, params.y);
								mainWindow.webContents.openDevTools();
							},
						},
						{
							label: 'Open DevTools',
							click: () => mainWindow.webContents.openDevTools(),
						},
						{
							label: 'Reload',
							click: () => mainWindow.webContents.reload(),
						},
					]
				: [];

		if (template.length === 0) {
			return;
		}

		const menu = Menu.buildFromTemplate(template);
		menu.popup({ window: mainWindow });
	});

	Menu.setApplicationMenu(null);
}
