import assert from 'node:assert/strict';
import test from 'node:test';
import proj4 from 'proj4';
import { get as getProjection, fromLonLat, transform } from 'ol/proj.js';
import { register } from 'ol/proj/proj4.js';

import { createOfflineTileLoader, createRasterLayers } from './createRasterLayers.js';

test('сетка Яндекса выбирает правильный тайл и ограничивает перепроецирование', () => {
	proj4.defs(
		'EPSG:3395',
		'+proj=merc +lon_0=0 +k=1 +x_0=0 +y_0=0 +datum=WGS84 +units=m +no_defs'
	);
	register(proj4);

	const [layer] = createRasterLayers([
		{
			id: 'yandex-map',
			descr: 'Яндекс.Карта',
			icon: 'map.png',
			group: 'base-map',
			kind: 'base',
			visible: true,
			order: 1,
			projection: 'EPSG:3395',
			tileSize: [256, 256],
			tree: 'yand_map',
			urlTemplate: '{z}/{x}/{-y}.png',
			minZoom: 1,
			maxZoom: 14,
		},
	]);
	const source = layer.getSource();
	const grid = source.getTileGrid();
	const targetGrid = source.getTileGridForProjection(getProjection('EPSG:3857'));
	const worldExtent = getProjection('EPSG:3857').getExtent();
	const center = transform(fromLonLat([55.0096917, 57.8527438]), 'EPSG:3857', 'EPSG:3395');
	const tileCoord = grid.getTileCoordForCoordAndZ(center, 10);

	assert.deepEqual(grid.getOrigin(7), [worldExtent[0], worldExtent[3]]);
	assert.equal(grid.getResolution(7), 1222.99245256282);
	assert.equal(targetGrid.getMaxZoom(), 14);
	assert.equal(targetGrid.getZForResolution(targetGrid.getResolution(14) / 256), 14);
	assert.deepEqual(tileCoord, [10, 668, 310]);
	assert.equal(
		source.getTileUrlFunction()(tileCoord, 1, source.getProjection()),
		'sgio-tile://tiles/yand_map/10/668/713.png'
	);
});

test('оставляет офлайн-слой видимым выше последнего локального масштаба', () => {
	const [layer] = createRasterLayers([
		{
			id: 'map',
			descr: 'Карта',
			icon: 'map.png',
			group: 'base-map',
			kind: 'base',
			visible: true,
			order: 1,
			projection: 'EPSG:3857',
			tileSize: [256, 256],
			tree: 'map',
			urlTemplate: '{z}/{x}/{y}.png',
			minZoom: 1,
			maxZoom: 14,
		},
	]);

	assert.equal(layer.getMaxZoom(), Infinity);
	assert.equal(layer.getSource().getTileGrid().getMaxZoom(), 14);
});

for (const [invertedY, expectedY] of [
	[false, 192],
	[true, 0],
]) {
	test(`обрезает родительский тайл для ${invertedY ? 'инвертированного' : 'обычного'} y`, async () => {
		const previousFetch = globalThis.fetch;
		const previousCreateImageBitmap = globalThis.createImageBitmap;
		const previousDocument = globalThis.document;
		const draws = [];
		let assignedImage;
		try {
			globalThis.fetch = async () => ({
				ok: true,
				headers: new Headers({ 'X-Sgio-Tile-Source-Zoom': '10' }),
				blob: async () => new Blob(['image']),
			});
			globalThis.createImageBitmap = async () => ({ width: 256, height: 256, close() {} });
			globalThis.document = {
				createElement: () => ({
					getContext: () => ({ drawImage: (...args) => draws.push(args) }),
				}),
			};

			await createOfflineTileLoader([256, 256], invertedY)(
				{ setImage: image => (assignedImage = image) },
				'sgio-tile://tiles/yand_map/12/2665/2835.png'
			);

			assert.equal(assignedImage.width, 256);
			assert.equal(assignedImage.height, 256);
			assert.deepEqual(draws[0].slice(1), [64, expectedY, 64, 64, 0, 0, 256, 256]);
		} finally {
			globalThis.fetch = previousFetch;
			globalThis.createImageBitmap = previousCreateImageBitmap;
			globalThis.document = previousDocument;
		}
	});
}
