export function getTextSearchTerms(value) {
	return String(value).trim().split(/\s+/u).filter(Boolean);
}

export function matchesTextSearch(value, search) {
	const terms = getTextSearchTerms(search);
	const text = String(value ?? '').toLocaleLowerCase('ru-RU');
	return terms.every(term => text.includes(term.toLocaleLowerCase('ru-RU')));
}

export function normalizeTableFilters(atribs, filters) {
	const processed = {};
	Object.entries(filters).forEach(([key, value]) => {
		if (value == null || (Array.isArray(value) && value.length === 0)) return;

		const type = atribs.find(atrib => atrib.name === key)?.type;
		const isNumeric = ['INTEGER', 'FLOAT', 'NUMBER', 'DOUBLE'].includes(type);
		processed[key] =
			Array.isArray(value) && value.length === 1 && (type === 'STRING' || isNumeric)
				? value[0]
				: value;
	});
	return processed;
}

function toCaseInsensitiveGlob(value) {
	return Array.from(value, char => {
		if (char === '*') return '[*]';
		if (char === '?') return '[?]';
		if (char === '[') return '[[]';

		const lower = char.toLocaleLowerCase('ru-RU');
		const upper = char.toLocaleUpperCase('ru-RU');
		return lower.length === 1 && upper.length === 1 && lower !== upper
			? `[${lower}${upper}]`
			: char;
	}).join('');
}

export function buildFilterClauses(atribs, filters) {
	const typeByField = {};
	atribs.forEach(atrib => {
		typeByField[atrib.name] = atrib.type;
	});

	const isNumericType = type => {
		return type === 'NUMBER' || type === 'INTEGER' || type === 'FLOAT' || type === 'DOUBLE';
	};

	return Object.entries(filters)
		.map(([key, value]) => {
			const type = typeByField[key];

			// Обработка диапазона для числовых типов
			if (Array.isArray(value) && value.length === 2 && isNumericType(type)) {
				const min = Number(value[0]),
					max = Number(value[1]);
				if (!isNaN(min) && !isNaN(max)) {
					return `${key} BETWEEN ${min} AND ${max}`;
				}
				if (!isNaN(min)) return `${key} >= ${min}`;
				if (!isNaN(max)) return `${key} <= ${max}`;
				return null;
			}

			if (typeof value === 'number' && isNumericType(type)) {
				return `${key} = ${value}`;
			}

			// Обработка одиночного значения
			if (typeof value === 'string' && value.length > 0) {
				if (type === 'STRING') {
					const clauses = getTextSearchTerms(value).map(term => {
						const pattern = toCaseInsensitiveGlob(term).replace(/'/g, "''");
						return `${key} GLOB '*${pattern}*'`;
					});
					return clauses.length ? `(${clauses.join(' AND ')})` : null;
				}
				if (type === 'ENUM') {
					return `${key} = '${value.replace(/'/g, "''")}'`;
				}
				if (isNumericType(type) && !isNaN(Number(value))) {
					return `${key} = ${Number(value)}`;
				}
			}

			// Обработка массива значений (для ENUM)
			if (Array.isArray(value) && value.length > 0) {
				const safeValues = value.map(v => `'${v.replace(/'/g, "''")}'`).join(', ');
				return `${key} IN (${safeValues})`;
			}

			return null;
		})
		.filter(Boolean);
}
