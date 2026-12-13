export function writeFeatureInKML(feature) {
	const sourceGeometryType = feature.getGeometry().getType().toUpperCase();
	let geometryType = '';
	if (
		sourceGeometryType === 'POINT' ||
		sourceGeometryType === 'LINESTRING' ||
		sourceGeometryType === 'POLYGON'
	) {
		geometryType += 'MULTI';
	}
	geometryType += feature.getGeometry().getType().toUpperCase();
	let coordinates = feature.getGeometry().getCoordinates();
	const writeCoordinate = coord => ` ${coord[0]} ${coord[1]} ${coord[2] ?? 0}`;
	if (geometryType === 'MULTILINESTRING') {
		const lines = sourceGeometryType === 'LINESTRING' ? [coordinates] : coordinates;
		return `MULTILINESTRING Z (${lines
			.map(line => `(${line.map(writeCoordinate).join(',')})`)
			.join(',')})`;
	}
	if (geometryType === 'MULTIPOLYGON') {
		coordinates = coordinates[0];
		coordinates = coordinates[0];
	}
	const numberOfBrackets = geometryType === 'MULTIPOLYGON' ? 3 : 2;
	return `${geometryType} Z ${'('.repeat(numberOfBrackets)}\
	    ${coordinates.map(writeCoordinate).join(',')}${')'.repeat(numberOfBrackets)}`;
}
