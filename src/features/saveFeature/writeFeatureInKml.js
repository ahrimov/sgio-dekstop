export function writeFeatureInKML(feature) {
	const geometry = feature.getGeometry();
	const coordinates = geometry.getCoordinates();
	const writeCoordinate = coordinate => `${coordinate[0]} ${coordinate[1]} ${coordinate[2] ?? 0}`;
	const writePoint = coordinate => `(${writeCoordinate(coordinate)})`;
	const writeLine = line => `(${line.map(writeCoordinate).join(',')})`;
	const writePolygon = polygon => `(${polygon.map(writeLine).join(',')})`;

	switch (geometry.getType()) {
		case 'Point':
			return `MULTIPOINT Z (${writePoint(coordinates)})`;
		case 'MultiPoint':
			return `MULTIPOINT Z (${coordinates.map(writePoint).join(',')})`;
		case 'LineString':
			return `MULTILINESTRING Z (${writeLine(coordinates)})`;
		case 'MultiLineString':
			return `MULTILINESTRING Z (${coordinates.map(writeLine).join(',')})`;
		case 'Polygon':
			return `MULTIPOLYGON Z (${writePolygon(coordinates)})`;
		case 'MultiPolygon':
			return `MULTIPOLYGON Z (${coordinates.map(writePolygon).join(',')})`;
		default:
			throw new Error(`Неподдерживаемый тип геометрии: ${geometry.getType()}`);
	}
}
