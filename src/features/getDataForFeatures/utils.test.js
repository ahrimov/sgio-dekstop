import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { buildFilterClauses, matchesTextSearch, normalizeTableFilters } from './utils.js';

const attributes = [{ name: 'name', type: 'STRING' }];
const values = ['Станция катодной защиты', 'КАТОДНАЯ станция', 'Газовая станция', 'Кран *[А]?'];

test('text search matches word substrings regardless of order, case, and extra spaces', () => {
	const db = new DatabaseSync(':memory:');
	db.exec('CREATE TABLE items (name TEXT)');
	const insert = db.prepare('INSERT INTO items (name) VALUES (?)');
	values.forEach(value => insert.run(value));

	const search = '  СТАНЦ   каТОД  ';
	const where = buildFilterClauses(attributes, { name: search }).join(' AND ');
	const dbMatches = db
		.prepare(`SELECT name FROM items WHERE ${where}`)
		.all()
		.map(row => row.name);
	const kmlMatches = values.filter(value => matchesTextSearch(value, search));

	assert.deepEqual(dbMatches, values.slice(0, 2));
	assert.deepEqual(kmlMatches, dbMatches);
	assert.equal(matchesTextSearch(values[0], '   '), true);
	assert.deepEqual(buildFilterClauses(attributes, { name: '   ' }), []);
	db.close();
});

test('text search treats SQLite glob characters as literal text', () => {
	const db = new DatabaseSync(':memory:');
	db.exec('CREATE TABLE items (name TEXT)');
	db.prepare('INSERT INTO items (name) VALUES (?)').run('Кран *[А]?');
	db.prepare('INSERT INTO items (name) VALUES (?)').run('Кран другой');

	const where = buildFilterClauses(attributes, { name: '*[а]?' }).join(' AND ');
	const matches = db
		.prepare(`SELECT name FROM items WHERE ${where}`)
		.all()
		.map(row => row.name);

	assert.deepEqual(matches, ['Кран *[А]?']);
	db.close();
});

test('table text filter finds a virtual marker by a Cyrillic substring', () => {
	const db = new DatabaseSync(':memory:');
	db.exec('CREATE TABLE sgio_ili_data (anomaly_type_cl INTEGER, description TEXT)');
	db.prepare('INSERT INTO sgio_ili_data VALUES (?, ?)').run(1003, 'нулевой');
	db.prepare('INSERT INTO sgio_ili_data VALUES (?, ?)').run(1004, 'другой');

	const atribs = [
		{ name: 'anomaly_type_cl', type: 'ENUM' },
		{ name: 'description', type: 'STRING' },
	];
	const filters = normalizeTableFilters(atribs, { description: ['Нул'] });
	assert.deepEqual(filters, { description: 'Нул' });

	const where = ['anomaly_type_cl IN (1004,1003)', ...buildFilterClauses(atribs, filters)].join(
		' AND '
	);
	const matches = db
		.prepare(`SELECT description FROM sgio_ili_data WHERE ${where}`)
		.all()
		.map(row => row.description);
	assert.deepEqual(matches, ['нулевой']);
	db.close();
});

test('table filter normalization keeps enum choices and numeric values', () => {
	const atribs = [
		{ name: 'description', type: 'STRING' },
		{ name: 'anomaly_type_cl', type: 'ENUM' },
		{ name: 'absolute_odometer', type: 'DOUBLE' },
	];
	assert.deepEqual(
		normalizeTableFilters(atribs, {
			description: [],
			anomaly_type_cl: ['1003', '1004'],
			absolute_odometer: [12],
		}),
		{ anomaly_type_cl: ['1003', '1004'], absolute_odometer: 12 }
	);
});
