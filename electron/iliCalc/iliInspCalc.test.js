import assert from 'node:assert/strict';
import { test } from 'node:test';
import { IliInspCalc } from './iliInspCalc.js';
import { buildPiketTable } from './routeGeometry.js';

test('ILI objects outside route retain their rows but have no coordinates', () => {
	const measures = [-1, 0, 50, 100, 101];
	const data = measures.map((measure, index) => ({
		ILI_DATA_ID: index + 1,
		ABSOLUTE_ODOMETER: measure,
		CONTROL_POINT_LF: 'N',
	}));
	const piket = [
		{ MEASURE: 0, X: 37, Y: 55, Z: 1, DEPTH: 0, STATION: 0 },
		{ MEASURE: 100, X: 38, Y: 56, Z: 2, DEPTH: 0, STATION: 0.1 },
	];
	const result = IliInspCalc.process({
		Tables: { DATA: { rows: data }, PIKET: { rows: piket } },
	});

	assert.equal(result.rows.length, data.length);
	assert.deepEqual(
		result.rows.map(row => [row.X, row.Y]),
		[
			[null, null],
			[37, 55],
			['37.5', '55.5'],
			[38, 56],
			[null, null],
		]
	);
	assert.equal(result.rows[0].MEASURE, '-1');
	assert.equal(result.rows[4].MEASURE, '101');
});

test('fixed repers outside the route do not extend the interpolation range', () => {
	const piket = buildPiketTable({
		routeGeomWkt: 'LINESTRING(37 55, 37.001 55)',
		fixedRepers: [
			{ ILI_DATA_ID: 1, CALIBRATED_MEASURE: -1, X_COORD: 37, Y_COORD: 55 },
			{ ILI_DATA_ID: 2, CALIBRATED_MEASURE: 100000, X_COORD: 38, Y_COORD: 55 },
			{ ILI_DATA_ID: 3, CALIBRATED_MEASURE: 30, X_COORD: 37.0005, Y_COORD: 55 },
		],
	});
	assert.equal(piket.rows.length, 3);
	assert.ok(piket.rows.every(row => row.MEASURE >= 0 && row.MEASURE < 100));
});
