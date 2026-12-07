import assert from 'node:assert/strict';
import test from 'node:test';
import { createGuardedIpcMain } from './guardedIpcMain.js';

test('guarded IPC checks the current license state before every call', () => {
	const handlers = new Map();
	const ipcMain = { handle: (channel, handler) => handlers.set(channel, handler) };
	let allowed = false;
	let calls = 0;
	const guarded = createGuardedIpcMain(ipcMain, () => allowed);
	guarded.handle('db-execute', (_event, query) => {
		calls++;
		return query;
	});
	const invoke = handlers.get('db-execute');
	assert.throws(() => invoke(null, 'SELECT 1'), /Активация программы обязательна/);
	assert.equal(calls, 0);
	allowed = true;
	assert.equal(invoke(null, 'SELECT 1'), 'SELECT 1');
	assert.equal(calls, 1);
	allowed = false;
	assert.throws(() => invoke(null, 'SELECT 2'), /Активация программы обязательна/);
	assert.equal(calls, 1);
});
