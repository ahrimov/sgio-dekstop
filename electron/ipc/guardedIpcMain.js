/** Wraps application IPC handlers with a fresh license check on every invocation. */
export function createGuardedIpcMain(ipcMain, isAllowed) {
	return {
		handle(channel, handler) {
			ipcMain.handle(channel, (...args) => {
				if (!isAllowed()) throw new Error('Активация программы обязательна');
				return handler(...args);
			});
		},
	};
}
