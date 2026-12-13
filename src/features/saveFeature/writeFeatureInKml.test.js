import assert from 'node:assert/strict';
import test from 'node:test';
import Feature from 'ol/Feature.js';
import WKT from 'ol/format/WKT.js';
import MultiLineString from 'ol/geom/MultiLineString.js';
import LineString from 'ol/geom/LineString.js';
import Point from 'ol/geom/Point.js';
import MultiPoint from 'ol/geom/MultiPoint.js';
import Polygon from 'ol/geom/Polygon.js';
import MultiPolygon from 'ol/geom/MultiPolygon.js';
import { writeFeatureInKML } from './writeFeatureInKml.js';

test('writes a point as a valid multipoint', () => {
	const feature = new Feature(new Point([10, 20]));
	const writtenGeometry = new WKT().readGeometry(writeFeatureInKML(feature));

	assert.equal(writtenGeometry.getType(), 'MultiPoint');
	assert.deepEqual(writtenGeometry.getCoordinates(), [[10, 20, 0]]);
});

test('preserves every point of a multipoint', () => {
	const coordinates = [
		[10, 20, 5],
		[30, 40, 15],
	];
	const feature = new Feature(new MultiPoint(coordinates, 'XYZ'));
	const writtenGeometry = new WKT().readGeometry(writeFeatureInKML(feature));

	assert.deepEqual(writtenGeometry.getCoordinates(), coordinates);
});

test('writes a polygon with holes as a valid multipolygon', () => {
	const coordinates = [
		[
			[0, 0],
			[10, 0],
			[10, 10],
			[0, 0],
		],
		[
			[2, 2],
			[4, 2],
			[4, 4],
			[2, 2],
		],
	];
	const feature = new Feature(new Polygon(coordinates));
	const writtenGeometry = new WKT().readGeometry(writeFeatureInKML(feature));

	assert.equal(writtenGeometry.getType(), 'MultiPolygon');
	assert.deepEqual(writtenGeometry.getCoordinates(), [
		coordinates.map(ring => ring.map(([x, y]) => [x, y, 0])),
	]);
});

test('preserves every polygon of a multipolygon', () => {
	const coordinates = [
		[
			[
				[0, 0, 1],
				[10, 0, 2],
				[10, 10, 3],
				[0, 0, 1],
			],
		],
		[
			[
				[20, 20, 4],
				[30, 20, 5],
				[30, 30, 6],
				[20, 20, 4],
			],
		],
	];
	const feature = new Feature(new MultiPolygon(coordinates, 'XYZ'));
	const writtenGeometry = new WKT().readGeometry(writeFeatureInKML(feature));

	assert.deepEqual(writtenGeometry.getCoordinates(), coordinates);
});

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
