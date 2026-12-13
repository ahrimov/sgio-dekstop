import assert from 'node:assert/strict';
import test from 'node:test';
import Feature from 'ol/Feature.js';
import WKT from 'ol/format/WKT.js';
import MultiLineString from 'ol/geom/MultiLineString.js';
import LineString from 'ol/geom/LineString.js';
import { writeFeatureInKML } from './writeFeatureInKml.js';

test('preserves the third coordinate of route vertices when writing WKT', () => {
	const coordinates = [
		[
			[10, 20, 12.5],
			[30, 40, 24.75],
		],
	];
	const feature = new Feature(new MultiLineString(coordinates, 'XYZ'));
	const writtenGeometry = new WKT().readGeometry(writeFeatureInKML(feature));

	assert.deepEqual(writtenGeometry.getCoordinates(), coordinates);
});

test('continues to write zero as the third coordinate for two-dimensional vertices', () => {
	const feature = new Feature(
		new MultiLineString([
			[
				[10, 20],
				[30, 40],
			],
		])
	);
	const writtenGeometry = new WKT().readGeometry(writeFeatureInKML(feature));

	assert.deepEqual(writtenGeometry.getCoordinates(), [
		[
			[10, 20, 0],
			[30, 40, 0],
		],
	]);
});

test('preserves every part of a multipart route', () => {
	const coordinates = [
		[
			[0, 0, 10],
			[5, 0, 20],
		],
		[
			[10, 0, 30],
			[15, 0, 40],
		],
	];
	const feature = new Feature(new MultiLineString(coordinates, 'XYZ'));
	const writtenGeometry = new WKT().readGeometry(writeFeatureInKML(feature));

	assert.deepEqual(writtenGeometry.getCoordinates(), coordinates);
});

test('wraps a single line in a multiline geometry', () => {
	const coordinates = [
		[0, 0, 10],
		[5, 0, 20],
	];
	const feature = new Feature(new LineString(coordinates, 'XYZ'));
	const writtenGeometry = new WKT().readGeometry(writeFeatureInKML(feature));

	assert.deepEqual(writtenGeometry.getCoordinates(), [coordinates]);
});
