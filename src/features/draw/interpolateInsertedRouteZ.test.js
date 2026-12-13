import assert from 'node:assert/strict';
import test from 'node:test';
import LineString from 'ol/geom/LineString.js';
import MultiLineString from 'ol/geom/MultiLineString.js';
import Feature from 'ol/Feature.js';
import WKT from 'ol/format/WKT.js';
import { interpolateInsertedRouteZ } from './interpolateInsertedRouteZ.js';
import { writeFeatureInKML } from '../saveFeature/writeFeatureInKml.js';

test('interpolates Z for a new route vertex without changing neighboring vertices', () => {
	const before = new MultiLineString(
		[
			[
				[0, 0, 120],
				[10, 0, 180],
			],
		],
		'XYZ'
	);
	const after = new MultiLineString(
		[
			[
				[0, 0, 120],
				[5, 0, 0],
				[10, 0, 180],
			],
		],
		'XYZ'
	);

	assert.equal(interpolateInsertedRouteZ(before, after), true);
	assert.deepEqual(after.getCoordinates(), [
		[
			[0, 0, 120],
			[5, 0, 150],
			[10, 0, 180],
		],
	]);
});

test('uses the final position of a dragged new vertex', () => {
	const before = new LineString(
		[
			[0, 0, 100],
			[10, 0, 200],
		],
		'XYZ'
	);
	const after = new LineString(
		[
			[0, 0, 100],
			[3, 4, 0],
			[10, 0, 200],
		],
		'XYZ'
	);

	assert.equal(interpolateInsertedRouteZ(before, after), true);
	const expectedZ = 100 + (100 * 5) / (5 + Math.hypot(7, 4));
	assert.ok(Math.abs(after.getCoordinates()[1][2] - expectedZ) < 1e-10);
});

test('preserves Z when an existing vertex is dragged', () => {
	const before = new LineString(
		[
			[0, 0, 0],
			[5, 0, 40],
			[10, 0, 100],
		],
		'XYZ'
	);
	const after = new LineString(
		[
			[0, 0, 0],
			[5, 5, 40],
			[10, 0, 100],
		],
		'XYZ'
	);

	assert.equal(interpolateInsertedRouteZ(before, after), false);
	assert.deepEqual(after.getCoordinates()[1], [5, 5, 40]);
});

test('interpolates only the line part with newly inserted vertices', () => {
	const before = new MultiLineString(
		[
			[
				[0, 0, 10],
				[10, 0, 20],
			],
			[
				[20, 0, 30],
				[30, 0, 50],
			],
		],
		'XYZ'
	);
	const after = new MultiLineString(
		[
			[
				[0, 0, 10],
				[10, 0, 20],
			],
			[
				[20, 0, 30],
				[25, 0, 0],
				[30, 0, 50],
			],
		],
		'XYZ'
	);

	assert.equal(interpolateInsertedRouteZ(before, after), true);
	assert.deepEqual(after.getCoordinates(), [
		[
			[0, 0, 10],
			[10, 0, 20],
		],
		[
			[20, 0, 30],
			[25, 0, 40],
			[30, 0, 50],
		],
	]);
});

test('rejects insertion when neighboring vertices have no Z', () => {
	const before = new LineString([
		[0, 0],
		[10, 0],
	]);
	const after = new LineString([
		[0, 0],
		[5, 0],
		[10, 0],
	]);

	assert.throws(() => interpolateInsertedRouteZ(before, after), /без значений Z/);
});

test('writes the interpolated Z when the edited route is saved as WKT', () => {
	const before = new MultiLineString(
		[
			[
				[0, 0, 120],
				[10, 0, 180],
			],
		],
		'XYZ'
	);
	const after = new MultiLineString(
		[
			[
				[0, 0, 120],
				[5, 0, 0],
				[10, 0, 180],
			],
		],
		'XYZ'
	);

	interpolateInsertedRouteZ(before, after);
	const saved = new WKT().readGeometry(writeFeatureInKML(new Feature(after)));

	assert.deepEqual(saved.getCoordinates(), [
		[
			[0, 0, 120],
			[5, 0, 150],
			[10, 0, 180],
		],
	]);
});
