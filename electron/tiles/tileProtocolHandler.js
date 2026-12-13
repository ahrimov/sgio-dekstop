import { readFile } from 'fs/promises';

import { getEmptyTilePath, resolveTilePath, TilePathError } from './tilePathResolver.js';

const TILE_HEADERS = {
	'Access-Control-Allow-Origin': '*',
	'Access-Control-Expose-Headers': 'X-Sgio-Tile-Source-Zoom',
	'Cache-Control': 'no-store',
};

export function createTileProtocolHandler(
	tileResourcesPath,
	fallbackResourcesPath = tileResourcesPath,
	tileRules
) {
	const emptyTilePromise = readFile(getEmptyTilePath(fallbackResourcesPath));

	return async request => {
		let tile;

		try {
			tile = resolveTilePath(tileResourcesPath, request.url, tileRules);
		} catch (error) {
			const status = error instanceof TilePathError ? error.status : 400;
			return new Response(error.message, {
				status,
				headers: { 'Content-Type': 'text/plain; charset=utf-8' },
			});
		}

		try {
			const data = await readFile(tile.filePath);
			return createImageResponse(data, tile.contentType);
		} catch (error) {
			if (error.code !== 'ENOENT') {
				console.error('Не удалось прочитать локальный тайл:', tile.filePath, error);
			}
			if (
				error.code === 'ENOENT' &&
				new URL(request.url).searchParams.get('fallback') === 'parent'
			) {
				const url = new URL(request.url);
				const [, tree, zoomText, xText, fileName] = url.pathname.split('/');
				const zoom = Number(zoomText);
				const x = Number(xText);
				const [yText, extension] = fileName.split('.');
				const y = Number(yText);

				for (let parentZoom = zoom - 1; parentZoom >= 0; parentZoom--) {
					const divisor = 2 ** (zoom - parentZoom);
					let parent;
					try {
						parent = resolveTilePath(
							tileResourcesPath,
							`sgio-tile://tiles/${tree}/${parentZoom}/${Math.floor(x / divisor)}/${Math.floor(y / divisor)}.${extension}`,
							tileRules
						);
					} catch (parentError) {
						if (parentError instanceof TilePathError && parentError.status === 403)
							continue;
						throw parentError;
					}
					try {
						return createImageResponse(
							await readFile(parent.filePath),
							parent.contentType,
							{
								'X-Sgio-Tile-Source-Zoom': String(parentZoom),
							}
						);
					} catch (parentError) {
						if (parentError.code !== 'ENOENT') {
							console.error(
								'Не удалось прочитать родительский тайл:',
								parent.filePath,
								parentError
							);
							break;
						}
					}
				}
			}

			try {
				return createImageResponse(await emptyTilePromise, 'image/png');
			} catch (fallbackError) {
				console.error('Не удалось прочитать fallback-тайл:', fallbackError);
				return new Response(null, { status: 404 });
			}
		}
	};
}

function createImageResponse(data, contentType, extraHeaders = {}) {
	return new Response(data, {
		status: 200,
		headers: {
			...TILE_HEADERS,
			'Content-Type': contentType,
			...extraHeaders,
		},
	});
}
