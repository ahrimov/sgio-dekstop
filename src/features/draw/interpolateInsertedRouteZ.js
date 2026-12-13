function sameCoordinate(first, second) {
	return first.length === second.length && first.every((value, index) => value === second[index]);
}

function interpolateLine(before, after) {
	const insertedCount = after.length - before.length;
	if (insertedCount <= 0) return false;

	let prefixLength = 0;
	while (
		prefixLength < before.length &&
		sameCoordinate(before[prefixLength], after[prefixLength])
	) {
		prefixLength++;
	}

	let suffixLength = 0;
	while (
		suffixLength < before.length - prefixLength &&
		sameCoordinate(
			before[before.length - 1 - suffixLength],
			after[after.length - 1 - suffixLength]
		)
	) {
		suffixLength++;
	}

	if (prefixLength + suffixLength !== before.length || !prefixLength || !suffixLength) {
		throw new Error('Не удалось определить новые вершины маршрута');
	}

	const firstInserted = prefixLength;
	const lastInserted = after.length - suffixLength - 1;
	const start = after[firstInserted - 1];
	const end = after[lastInserted + 1];
	if (!Number.isFinite(start[2]) || !Number.isFinite(end[2])) {
		throw new Error('Нельзя рассчитать LRS без значений Z у соседних вершин');
	}

	const lengths = [];
	let totalLength = 0;
	for (let index = firstInserted; index <= lastInserted + 1; index++) {
		const previous = after[index - 1];
		const current = after[index];
		const length = Math.hypot(current[0] - previous[0], current[1] - previous[1]);
		if (!Number.isFinite(length)) {
			throw new Error('Нельзя рассчитать LRS для некорректных координат');
		}
		lengths.push(length);
		totalLength += length;
	}
	if (totalLength === 0) {
		throw new Error('Нельзя рассчитать LRS для участка нулевой длины');
	}

	let distance = 0;
	for (let index = firstInserted; index <= lastInserted; index++) {
		distance += lengths[index - firstInserted];
		after[index][2] = start[2] + ((end[2] - start[2]) * distance) / totalLength;
	}
	return true;
}

export function interpolateInsertedRouteZ(beforeGeometry, geometry) {
	const type = geometry.getType();
	if (
		type !== beforeGeometry.getType() ||
		(type !== 'LineString' && type !== 'MultiLineString')
	) {
		return false;
	}

	const beforeCoordinates = beforeGeometry.getCoordinates();
	const coordinates = geometry.getCoordinates();
	const beforeLines = type === 'MultiLineString' ? beforeCoordinates : [beforeCoordinates];
	const lines = type === 'MultiLineString' ? coordinates : [coordinates];
	if (beforeLines.length !== lines.length) {
		throw new Error('Изменилось количество частей маршрута');
	}

	let changed = false;
	for (let index = 0; index < lines.length; index++) {
		changed = interpolateLine(beforeLines[index], lines[index]) || changed;
	}
	if (changed) geometry.setCoordinates(coordinates);
	return changed;
}
