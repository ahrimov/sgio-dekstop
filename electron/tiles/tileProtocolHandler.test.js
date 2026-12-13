import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { createTileProtocolHandler } from './tileProtocolHandler.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const resourcesPath = path.resolve(__dirname, '../../src/assets/resources');
const handleTileRequest = createTileProtocolHandler(resourcesPath);

test('возвращает существующий тайл с MIME и cache headers', async () => {
	const response = await handleTileRequest({
		url: 'sgio-tile://tiles/yand_map/10/666/708.png',
	});

	assert.equal(response.status, 200);
	assert.equal(response.headers.get('Content-Type'), 'image/png');
	assert.equal(response.headers.get('Access-Control-Allow-Origin'), '*');
	assert.equal(response.headers.get('Cache-Control'), 'no-store');

	const expected = await readFile(path.join(resourcesPath, 'tiletrees/yand_map/10/666/708.png'));
	assert.deepEqual(Buffer.from(await response.arrayBuffer()), expected);
});

test('возвращает прозрачный fallback для отсутствующего разрешённого тайла', async () => {
	const response = await handleTileRequest({
		url: 'sgio-tile://tiles/yand_map/10/666/999.png',
	});

	assert.equal(response.status, 200);
	assert.equal(response.headers.get('Content-Type'), 'image/png');

	const expected = await readFile(path.join(resourcesPath, 'images/empty_tile.png'));
	assert.deepEqual(Buffer.from(await response.arrayBuffer()), expected);
});

test('сохраняет точный тайл и заполняет только отсутствующий сосед родительским', async () => {
	const directory = await mkdtemp(path.join(os.tmpdir(), 'sgio-tiles-'));
	try {
		const parentDirectory = path.join(directory, 'tiletrees/yand_map/10/666');
		const exactDirectory = path.join(directory, 'tiletrees/yand_map/12/2664');
		await mkdir(parentDirectory, { recursive: true });
		await mkdir(exactDirectory, { recursive: true });
		const data = await readFile(path.join(resourcesPath, 'tiletrees/yand_map/10/666/708.png'));
		const exactData = await readFile(
			path.join(resourcesPath, 'tiletrees/yand_map/10/666/709.png')
		);
		await writeFile(path.join(parentDirectory, '708.png'), data);
		await writeFile(path.join(exactDirectory, '2835.png'), exactData);
		const handler = createTileProtocolHandler(directory, resourcesPath);
		const exactResponse = await handler({
			url: 'sgio-tile://tiles/yand_map/12/2664/2835.png?fallback=parent',
		});
		const fallbackResponse = await handler({
			url: 'sgio-tile://tiles/yand_map/12/2665/2835.png?fallback=parent',
		});

		assert.equal(exactResponse.status, 200);
		assert.equal(exactResponse.headers.get('X-Sgio-Tile-Source-Zoom'), null);
		assert.deepEqual(Buffer.from(await exactResponse.arrayBuffer()), exactData);
		assert.equal(fallbackResponse.status, 200);
		assert.equal(fallbackResponse.headers.get('X-Sgio-Tile-Source-Zoom'), '10');
		assert.deepEqual(Buffer.from(await fallbackResponse.arrayBuffer()), data);
	} finally {
		await rm(directory, { recursive: true, force: true });
	}
});

test('не выдаёт файл по запрещённому пути', async () => {
	const response = await handleTileRequest({
		url: 'sgio-tile://tiles/yand_map/10/666/../../empty_tile.png',
	});

	assert.equal(response.status, 400);
	assert.match(response.headers.get('Content-Type'), /^text\/plain/);
});
