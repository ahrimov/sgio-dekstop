import { createEvent, createStore } from 'effector';
import { iliImportComplete } from './iliImport.js';
import { iliReverseComplete } from './iliReverse.js';
import { getDbPath, reloadLayersByIds } from '../legacy/DBManage.js';
import { layers } from '../legacy/globals.js';
import { clearShowOnMap, showMultipleOnMap } from './showOnMap.js';
import { showAlert } from './modalDialog.js';
import {
	startVirtMarkerRecalc,
	updateVirtMarkerRecalc,
	finishVirtMarkerRecalc,
} from './virtMarkerRecalc';

export const refreshFeatureTable = createEvent();

export const $tableRefreshTrigger = createStore(0)
	.on(refreshFeatureTable, count => (count + 1) % 100)
	.on(iliImportComplete, count => (count + 1) % 100);

// ILI layer IDs that must be refreshed after every VTD import
const ILI_LAYER_IDS = [
	'SGIO_ILI_DATA',
	'SGIO_ILI_DATA_FEATURE',
	'SGIO_ILI_DATA_VIRT_MARKER',
	'SGIO_ILI_PIPE_LENGTH',
];

/**
 * Fired whenever a virtual reper is inserted, updated, or soft-deleted.
 * Triggers reloadLayersByIds + recalculation without reper linking.
 */
export const virtMarkerChanged = createEvent();

const VIRT_MARKER_SUCCESS_MESSAGES = {
	added: 'Виртуальный репер добавлен. Связь с данными геодезии: ПРИВЯЗАН.',
	updated: 'Виртуальный репер изменён.',
	deleted: 'Виртуальный репер удалён. Связь с данными геодезии: НЕ_ПРИВЯЗАН.',
};

/**
 * Zoom the map to all defects after ILI layers are reloaded, without highlighting them.
 */
function zoomToIliLayer() {
	try {
		const iliLayer = layers.find(l => l.id === 'SGIO_ILI_DATA');
		if (!iliLayer) return;

		const source = iliLayer.getSource?.();
		if (!source) return;

		const featureIds = source
			.getFeatures()
			.filter(feature => {
				const extent = feature.getGeometry()?.getExtent();
				return extent?.every(Number.isFinite);
			})
			.map(feature => feature.id);
		if (featureIds.length === 0) return;

		showMultipleOnMap({ layer: iliLayer, featureIds, highlight: false });
	} catch (err) {
		console.warn('[ILI] zoomToIliLayer failed:', err);
	}
}

iliImportComplete.watch(() => {
	clearShowOnMap();
	reloadLayersByIds(ILI_LAYER_IDS, layers).then(() => {
		// Give the map a moment to render the new features before zooming
		setTimeout(zoomToIliLayer, 500);
	});
});

// Reload ILI layers after report reversal so the map reflects reversed coordinates
iliReverseComplete.watch(() => {
	clearShowOnMap();
	reloadLayersByIds(ILI_LAYER_IDS, layers).then(() => {
		setTimeout(zoomToIliLayer, 500);
	});
});

/**
 * Collect IDs of all loaded layers whose id starts with "SGIO_" (case-insensitive).
 * This matches the spec requirement to reload "sgio_%" layers after recalculation.
 */
function getSgioLayerIds() {
	return layers.filter(l => l.id && l.id.toUpperCase().startsWith('SGIO_')).map(l => l.id);
}

/**
 * Reload all ILI / sgio_% layers after a virtual reper insert / update / soft-delete,
 * running coordinate recalculation (without reper linking) first so that all
 * VTD objects get their x_coord / y_coord recomputed from the updated PIKET table.
 *
 * @param {'added'|'updated'|'deleted'} [operation] Completed marker operation.
 * @returns {Promise<void>}
 */
export async function refreshAfterVirtMarkerChange(operation) {
	startVirtMarkerRecalc('Пересчёт координат...');
	let reportRecalculated = false;

	try {
		// 1. Run coordinate recalculation (no reper linking)
		try {
			const dbPath = getDbPath();
			if (dbPath) {
				updateVirtMarkerRecalc({ percent: 10, message: 'Поиск инспекции...' });
				// Use a minimal query — iliGetInspections references columns that may not exist
				const result = await electronAPI.executeSQL(
					dbPath,
					'SELECT ili_inspection_id FROM sgio_ili_inspection ORDER BY ili_inspection_id LIMIT 1'
				);
				const rows = result?.rows ?? [];
				if (rows.length > 0) {
					const inspectionId = rows[0].ili_inspection_id;
					console.log(
						'[refreshAfterVirtMarkerChange] Running iliCalcCoordinatesNoLink for inspectionId:',
						inspectionId
					);
					updateVirtMarkerRecalc({
						percent: 30,
						message: 'Пересчёт координат дефектов...',
					});
					await electronAPI.iliCalcCoordinatesNoLink(dbPath, { inspectionId });
					reportRecalculated = true;
					console.log('[refreshAfterVirtMarkerChange] Recalculation complete');
					updateVirtMarkerRecalc({ percent: 70, message: 'Пересчёт завершён' });
				} else {
					console.warn(
						'[refreshAfterVirtMarkerChange] No inspections found — skipping recalculation'
					);
				}
			}
		} catch (err) {
			console.error('[refreshAfterVirtMarkerChange] Coordinate recalculation failed:', err);
			// Continue with layer reload even if recalculation fails
		}

		// 2. Reload all sgio_% layers (includes ILI_LAYER_IDS and any future sgio layers)
		updateVirtMarkerRecalc({ percent: 75, message: 'Обновление слоёв карты...' });
		const sgioIds = getSgioLayerIds();
		if (sgioIds.length > 0) {
			await reloadLayersByIds(sgioIds, layers);
		}

		// 3. Fire refreshFeatureTable so any open attribute tables update their data
		updateVirtMarkerRecalc({ percent: 95, message: 'Обновление таблиц...' });
		refreshFeatureTable();
	} finally {
		finishVirtMarkerRecalc();
	}

	const message =
		VIRT_MARKER_SUCCESS_MESSAGES[operation] ?? 'Изменения виртуального репера сохранены.';
	showAlert(
		'Виртуальный репер',
		`${message} Отчёт ВТД ${reportRecalculated ? 'успешно пересчитан.' : 'не пересчитан.'}`
	);
}

virtMarkerChanged.watch(operation => {
	refreshAfterVirtMarkerChange(operation).catch(err => {
		console.error('[virtMarkerChanged] error:', err);
	});
});
