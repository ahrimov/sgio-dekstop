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

test('a zero-odometer reper anchors following objects at its route position', () => {
	const rows = [
		{ ILI_DATA_ID: 1, ABSOLUTE_ODOMETER: 0, MEASURE: 50, CONTROL_POINT_LF: 'Y', ACCURACY: 0 },
		{ ILI_DATA_ID: 2, ABSOLUTE_ODOMETER: 0, MEASURE: 0, CONTROL_POINT_LF: 'N' },
		{ ILI_DATA_ID: 3, ABSOLUTE_ODOMETER: 10, MEASURE: 10, CONTROL_POINT_LF: 'N' },
	];
	const piket = {
		rows: [
			{ MEASURE: 0, X: 0, Y: 0 },
			{ MEASURE: 100, X: 100, Y: 100 },
		],
	};
	const result = IliInspCalc.process({ Tables: { DATA: { rows }, PIKET: piket } });
	assert.deepEqual(
		result.rows.map(row => Number(row.MEASURE)),
		[50, 50, 60]
	);
});

test('a linked reper behind a virtual reper cannot pull later objects backwards', () => {
	const rows = [
		{
			ILI_DATA_ID: 1,
			ABSOLUTE_ODOMETER: 0,
			MEASURE: 90,
			CONTROL_POINT_LF: 'Y',
			REF_EVENT_ID: -999,
			ACCURACY: 0,
		},
		{ ILI_DATA_ID: 2, ABSOLUTE_ODOMETER: 5, CONTROL_POINT_LF: 'N' },
		{
			ILI_DATA_ID: 3,
			ABSOLUTE_ODOMETER: 10,
			MEASURE: 20,
			CONTROL_POINT_LF: 'Y',
			REF_EVENT_ID: 123,
			ACCURACY: 0,
		},
		{ ILI_DATA_ID: 4, ABSOLUTE_ODOMETER: 15, CONTROL_POINT_LF: 'N' },
	];
	const piket = {
		rows: [
			{ MEASURE: 0, X: 0, Y: 0 },
			{ MEASURE: 100, X: 100, Y: 0 },
		],
	};
	const result = IliInspCalc.process({ Tables: { DATA: { rows }, PIKET: piket } });
	assert.deepEqual(
		result.rows.map(row => Number(row.MEASURE)),
		[90, 95, 100, 105]
	);
	assert.equal(result.rows[3].X, null);
});

test('equal-odometer repers place point objects halfway and stretch following positions', () => {
	const rows = [
		{ ILI_DATA_ID: 1, ABSOLUTE_ODOMETER: 0, MEASURE: 25, CONTROL_POINT_LF: 'Y', ACCURACY: 0 },
		{ ILI_DATA_ID: 2, ABSOLUTE_ODOMETER: 0, MEASURE: 75, CONTROL_POINT_LF: 'Y', ACCURACY: 0 },
		{ ILI_DATA_ID: 3, ABSOLUTE_ODOMETER: 0, MEASURE: 0, CONTROL_POINT_LF: 'N' },
		{ ILI_DATA_ID: 4, ABSOLUTE_ODOMETER: 10, MEASURE: 10, CONTROL_POINT_LF: 'N' },
	];
	const piket = {
		rows: [
			{ MEASURE: 0, X: 0, Y: 0 },
			{ MEASURE: 100, X: 100, Y: 100 },
		],
	};
	const result = IliInspCalc.process({ Tables: { DATA: { rows }, PIKET: piket } });
	assert.deepEqual(
		result.rows.map(row => Number(row.MEASURE)),
		[25, 75, 50, 85]
	);
});

test('equal-odometer repers stretch the interval between earlier and later objects', () => {
	const rows = [
		{ ILI_DATA_ID: 1, ABSOLUTE_ODOMETER: 5, MEASURE: 5, CONTROL_POINT_LF: 'N' },
		{ ILI_DATA_ID: 2, ABSOLUTE_ODOMETER: 10, MEASURE: 30, CONTROL_POINT_LF: 'Y', ACCURACY: 0 },
		{ ILI_DATA_ID: 3, ABSOLUTE_ODOMETER: 10, MEASURE: 70, CONTROL_POINT_LF: 'Y', ACCURACY: 0 },
		{ ILI_DATA_ID: 4, ABSOLUTE_ODOMETER: 10, MEASURE: 10, CONTROL_POINT_LF: 'N' },
		{ ILI_DATA_ID: 5, ABSOLUTE_ODOMETER: 15, MEASURE: 15, CONTROL_POINT_LF: 'N' },
	];
	const piket = {
		rows: [
			{ MEASURE: 0, X: 0, Y: 0 },
			{ MEASURE: 100, X: 100, Y: 100 },
		],
	};
	const result = IliInspCalc.process({ Tables: { DATA: { rows }, PIKET: piket } });
	assert.deepEqual(
		result.rows.map(row => Number(row.MEASURE)),
		[25, 30, 70, 50, 75]
	);
	assert.equal(Number(result.rows[4].MEASURE) - Number(result.rows[0].MEASURE), 50);
});

test('a weld at equal-odometer repers is a point halfway between them', () => {
	const rows = [
		{ ILI_DATA_ID: 1, ABSOLUTE_ODOMETER: 0, MEASURE: 25, CONTROL_POINT_LF: 'Y', ACCURACY: 0 },
		{ ILI_DATA_ID: 2, ABSOLUTE_ODOMETER: 0, MEASURE: 75, CONTROL_POINT_LF: 'Y', ACCURACY: 0 },
		{
			ILI_DATA_ID: 3,
			ABSOLUTE_ODOMETER: 0,
			MEASURE: 0,
			CONTROL_POINT_LF: 'N',
			ANOMALY_TYPE_CL: 5001,
		},
		{ ILI_DATA_ID: 4, ABSOLUTE_ODOMETER: 0, MEASURE: 0, CONTROL_POINT_LF: 'N' },
		{ ILI_DATA_ID: 5, ABSOLUTE_ODOMETER: 10, MEASURE: 10, CONTROL_POINT_LF: 'N' },
	];
	const piket = {
		rows: [
			{ MEASURE: 0, X: 0, Y: 0 },
			{ MEASURE: 25, X: 25, Y: 0 },
			{ MEASURE: 50, X: 50, Y: 0 },
			{ MEASURE: 75, X: 50, Y: 25 },
			{ MEASURE: 100, X: 50, Y: 50 },
		],
	};
	const result = IliInspCalc.process({ Tables: { DATA: { rows }, PIKET: piket } });
	assert.deepEqual(
		result.rows.map(row => Number(row.MEASURE)),
		[25, 75, 50, 50, 85]
	);
	assert.deepEqual([Number(result.rows[2].X), Number(result.rows[2].Y)], [50, 0]);
	assert.deepEqual([Number(result.rows[3].X), Number(result.rows[3].Y)], [50, 0]);
});

test('a fixed reper at route measure zero remains a piket', () => {
	const piket = buildPiketTable({
		routeGeomWkt: 'LINESTRING(37 55, 37.001 55)',
		fixedRepers: [{ ILI_DATA_ID: 1, CALIBRATED_MEASURE: 0, X_COORD: 37, Y_COORD: 55 }],
	});
	assert.equal(piket.rows.length, 3);
	assert.ok(piket.rows.some(row => row.STATION_ID === 1 && row.MEASURE === 0));
});
