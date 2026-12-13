import { root_directory } from './initial.js';
import { openFile } from './FileManage.js';
import {
	setDBProgressCallbacks,
	setTotalLayersCount,
	initialDB,
	updateTotalLayersCount,
} from './DBManage.js';
import { convertColorToHEX, getZoomFromMeters } from './converter.js';
import { map, layers } from './globals.js';
import { LayerAtribs } from './Map.js';
import { minZIndexForVectorLayers } from './consts.js';

import View from 'ol/View.js';
import { fromLonLat } from 'ol/proj.js';
import VectorLayer from 'ol/layer/Vector.js';
import Style from 'ol/style/Style.js';
import Fill from 'ol/style/Fill.js';
import Stroke from 'ol/style/Stroke.js';
import Circle from 'ol/style/Circle.js';
import Text from 'ol/style/Text.js';
import RegularShape from 'ol/style/RegularShape.js';
import Icon from 'ol/style/Icon.js';
import { setNumberOfLayers } from '../store/numberOfLayers.js';
import { generateColor } from '../utils/colorGenerator.js';
import { addExistingKMLLayers } from '../features/KMLLayer/addExistingLayer.js';
import { createRasterLayers } from '../features/rasterLayers/createRasterLayers.js';
import { setRasterLayers } from '../store/rasterLayers.js';

let progressCallbacks = {};
let configUpdateCallback = null;

export let currentMapView = null;

class SafeVectorLayer extends VectorLayer {
	logRenderError(error) {
		if (this.renderErrorLogged) return;
		console.error(`[XMLParser] Failed to render layer ${this.get('id')}:`, error);
		this.renderErrorLogged = true;
	}

	render(frameState, target) {
		try {
			return super.render(frameState, target);
		} catch (error) {
			this.logRenderError(error);
			return null;
		}
	}

	renderDeclutter(frameState, layerState) {
		try {
			return super.renderDeclutter(frameState, layerState);
		} catch (error) {
			this.logRenderError(error);
		}
	}

	renderDeferred(frameState) {
		try {
			return super.renderDeferred(frameState);
		} catch (error) {
			this.logRenderError(error);
		}
	}
}

export function setProgressCallbacks(callbacks) {
	progressCallbacks = callbacks;
}

export function setConfigUpdateCallback(callback) {
	configUpdateCallback = callback;
}

function getDirectZoomValue(element, tagName) {
	const zoomElement = Array.from(element?.childNodes || []).find(
		child => child.nodeType === 1 && child.tagName === tagName
	);
	return parseFloat(zoomElement?.textContent);
}

function getLayerZoomValue(dom, tagName) {
	const layerDb = dom.getElementsByTagName('layerDb').item(0);
	const layerValue = getDirectZoomValue(layerDb, tagName);
	if (!isNaN(layerValue)) return layerValue;
	const rootValue = getDirectZoomValue(dom.getElementsByTagName('layers').item(0), tagName);
	if (!isNaN(rootValue)) return rootValue;

	// Existing single-style layers use the first style's range for the whole layer.
	// Multiple styles need independent ranges, so no style can limit the entire layer.
	const styles = dom.getElementsByTagName('styles').item(0);
	if (styles?.getElementsByTagName('Style').length > 1) return NaN;
	return parseFloat(dom.getElementsByTagName(tagName).item(0)?.textContent);
}

export function configParser(data) {
	const parser = new DOMParser();
	const dom = parser.parseFromString(data, 'application/xml');

	const appName = dom.getElementsByTagName('AppName').item(0).textContent;
	document.getElementById('app-name').textContent = appName;

	const pathToLayers = dom.getElementsByTagName('PathToLayers').item(0).textContent;
	const layersName = dom
		.getElementsByTagName('LayersName')
		.item(0)
		.textContent.split('|')
		.filter(el => Boolean(el));

	if (progressCallbacks.onProgress) {
		setDBProgressCallbacks(progressCallbacks.onProgress);
	}
	setTotalLayersCount(layersName.length);
	setNumberOfLayers(layersName.length);

	if (progressCallbacks.onStart) {
		progressCallbacks.onStart(layersName.length, 'Загрузка векторных слоев');
	}

	let loadedLayersCount = 0;

	const updateLayerProgress = (fileName = '') => {
		loadedLayersCount++;
		if (progressCallbacks.onProgress) {
			progressCallbacks.onProgress(loadedLayersCount, fileName);
		}

		if (loadedLayersCount === layersName.length && progressCallbacks.onFinish) {
			setTimeout(progressCallbacks.onFinish, 500);
		}
	};

	const nameDB = dom.getElementsByTagName('NameDB').item(0).textContent;
	const filenameDB = dom.getElementsByTagName('FilenameDB').item(0).textContent;
	const pathToDB = dom.getElementsByTagName('PathToDB').item(0).textContent;
	initialDB(root_directory + pathToDB, filenameDB, nameDB);

	const showSystemPropertiesElement = dom.getElementsByTagName('ShowSystemProperties').item(0);
	const showSystemProperties = showSystemPropertiesElement
		? showSystemPropertiesElement.textContent === 'true'
		: false;

	const showAllPrecisionElement = dom.getElementsByTagName('ShowAllPrecision').item(0);
	const showAllPrecision = showAllPrecisionElement
		? showAllPrecisionElement.textContent === 'true'
		: false;

	if (configUpdateCallback) {
		configUpdateCallback({ showSystemProperties, showAllPrecision });
	}

	const centerLong = parseFloat(dom.getElementsByTagName('longitude').item(0).textContent);
	const centerLat = parseFloat(dom.getElementsByTagName('latitude').item(0).textContent);
	const minZoom = parseInt(dom.getElementsByTagName('MinZoom').item(0).textContent);
	const maxZoom = parseInt(dom.getElementsByTagName('MaxZoom').item(0).textContent);
	const zoom = parseInt(dom.getElementsByTagName('zoom').item(0).textContent);

	currentMapView = new View({
		center: fromLonLat([centerLong, centerLat]),
		zoom: zoom,
		minZoom: minZoom,
		maxZoom: maxZoom,
		projection: 'EPSG:3857',
	});

	const pathToBaseRasterLayers = dom
		.getElementsByTagName('PathToBaseRasterLayers')
		?.item(0)?.textContent;
	const rasterMode =
		dom.getElementsByTagName('RasterMode')?.item(0)?.textContent?.trim().toLowerCase() ||
		'offline';
	if (typeof pathToBaseRasterLayers !== 'undefined') {
		openFile(
			root_directory + pathToBaseRasterLayers,
			function (text) {
				try {
					const jsonArray = JSON.parse(text);
					setRasterLayers(createRasterLayers(jsonArray, { mode: rasterMode }));
				} catch (e) {
					if (window.showAlert) {
						window.showAlert(
							'Внимание',
							`Некорректный json-файл: ${pathToBaseRasterLayers}`
						);
					} else {
						console.error('Некорректный json-файл:', pathToBaseRasterLayers, e);
					}
				}
			},
			true
		);
	}

	window.pathToImageStorage = dom.getElementsByTagName('PathToImageStorage').item(0).textContent;
	window.pathToKMLStorage = dom.getElementsByTagName('PathToKMLStorage').item(0).textContent;
	if (typeof dom.getElementsByTagName('NumberNodesOnMap').item(0).textContent != 'undefined') {
		window.numberNodesOnMap = dom.getElementsByTagName('NumberNodesOnMap').item(0).textContent;
	}
	window.showAllPrecision = showAllPrecision;

	async function processLayersSerially() {
		for (const layerName of layersName) {
			try {
				let data;
				await openFile(root_directory + pathToLayers + layerName, contents => {
					data = contents;
				});
				if (data !== undefined) await layerParser(data, layerName);
			} catch (error) {
				console.error(`[XMLParser] Failed to load layer ${layerName}:`, error);
			} finally {
				updateLayerProgress(layerName);
			}
		}
		addExistingKMLLayers(updateTotalLayersCount, updateLayerProgress);
	}
	processLayersSerially();

	async function layerParser(data, title) {
		const parser = new DOMParser();
		const dom = parser.parseFromString(data, 'application/xml');
		if (dom.getElementsByTagName('parsererror').item(0)) {
			const errorMessage = dom.querySelector('parsererror div').textContent;
			console.log(errorMessage);
			alert('Некорректный xml-файл: ' + title + '. Ошибка: ' + errorMessage);
			return;
		}

		const geometryType = dom.getElementsByTagName('geometry').item(0).textContent;
		let styles = {};
		let fallbackStyle;
		const getFallbackStyle = () => {
			if (fallbackStyle) return fallbackStyle;
			switch (geometryType) {
				case 'MULTIPOLYGON':
					fallbackStyle = new Style({
						fill: new Fill({ color: generateColor() }),
						stroke: new Stroke({ color: '#000000', width: 1 }),
					});
					break;
				case 'MULTILINESTRING':
					fallbackStyle = new Style({
						stroke: new Stroke({ color: generateColor(), width: 2 }),
					});
					break;
				default:
					fallbackStyle = new Style({
						image: new Circle({
							fill: new Fill({ color: generateColor() }),
							radius: 3,
						}),
					});
			}
			fallbackStyle.setText(new Text({ fill: new Fill({ color: '#000000' }) }));
			return fallbackStyle;
		};
		switch (geometryType) {
			case 'MULTIPOINT':
				try {
					styles = await pointStyleParse(dom);
				} catch (error) {
					console.warn(`[XMLParser] Invalid style in ${title}:`, error);
					styles = { default: getFallbackStyle() };
				}
				break;
			case 'MULTIPOLYGON':
				try {
					styles = polygonStyleParse(dom);
				} catch (error) {
					console.warn(`[XMLParser] Invalid style in ${title}:`, error);
					styles = { default: getFallbackStyle() };
				}
				break;
			case 'MULTILINESTRING':
				try {
					styles = lineStyleParse(dom);
				} catch (error) {
					console.warn(`[XMLParser] Invalid style in ${title}:`, error);
					styles = { default: getFallbackStyle() };
				}
				break;
			default:
				styles = { default: getFallbackStyle() };
		}

		if (styles['UNKNOWN']) styles['default'] = styles['UNKNOWN'];

		const layer = new SafeVectorLayer({
			renderMode: 'image',
			declutter: true,
		});

		const warnedTypes = new Set();
		layer.setStyle(function (feature) {
			const type = feature.type || 'default';
			const configuredStyle =
				(type !== 'UNKNOWN' && styles[type]) || styles['default'] || styles['default_old'];
			const missingStyleKey = `missing:${type}`;
			if (!configuredStyle && !warnedTypes.has(missingStyleKey)) {
				console.warn(`[XMLParser] No style for type ${type} in ${title}; using fallback`);
				warnedTypes.add(missingStyleKey);
			}
			try {
				const featureStyle = configuredStyle || getFallbackStyle();
				const mapZoom = map.getView().getZoom();
				if (
					!map.localMap &&
					((!map.draw && !map.modify) ||
						(map.draw?.currentFeature !== feature &&
							map.modify?.modifyFeature !== feature))
				) {
					let zoomMin = getZoomFromMeters(featureStyle.zoomMin, map);
					if (isNaN(zoomMin)) zoomMin = 0;
					let zoomMax = getZoomFromMeters(featureStyle.zoomMax, map);
					if (isNaN(zoomMax)) zoomMax = Infinity;
					if (mapZoom < zoomMin || mapZoom > zoomMax) {
						return new Style({});
					}
				}
				const renderedStyle = featureStyle.clone();
				const featureGeometryType = feature.getGeometry()?.getType();
				if (
					feature.label &&
					!(
						(featureGeometryType === 'MultiLineString' ||
							featureGeometryType === 'LineString') &&
						mapZoom >= 19
					)
				) {
					const labelStyle = renderedStyle.getText();
					if (labelStyle) {
						labelStyle.setText(String(feature.label));
						renderedStyle.setText(labelStyle);
					}
				}
				return renderedStyle;
			} catch (error) {
				const renderErrorKey = `render:${type}`;
				if (!warnedTypes.has(renderErrorKey)) {
					console.warn(`[XMLParser] Failed to render style ${type} in ${title}:`, error);
					warnedTypes.add(renderErrorKey);
				}
				return getFallbackStyle();
			}
		});

		layer.set('id', dom.getElementsByTagName('id').item(0).textContent);
		layer.set('descr', dom.getElementsByTagName('label').item(0).textContent);
		layer.id = dom.getElementsByTagName('id').item(0).textContent;
		layer.label = dom.getElementsByTagName('label').item(0).textContent;
		const layerDbEl = dom.getElementsByTagName('layerDb').item(0);
		const tableEl = layerDbEl ? layerDbEl.getElementsByTagName('table').item(0) : null;
		layer.table = tableEl ? tableEl.textContent : layer.id;
		const whereClauseEl = layerDbEl
			? layerDbEl.getElementsByTagName('where_clause').item(0)
			: null;
		layer.whereClause = whereClauseEl ? whereClauseEl.textContent.trim() : '';
		const primaryEl = layerDbEl ? layerDbEl.getElementsByTagName('primary').item(0) : null;
		layer.primaryKey = primaryEl ? primaryEl.textContent.trim() : 'id';
		const geometryColumnEl = layerDbEl
			? layerDbEl.getElementsByTagName('geometry_column').item(0)
			: null;
		layer.geometryColumn = geometryColumnEl
			? geometryColumnEl.textContent.trim()
			: 'AsText(Geometry) as geom';
		const showButtonsEl = layerDbEl
			? (layerDbEl.getElementsByTagName('show_buttons').item(0) ?? null)
			: null;
		layer.showButtons = showButtonsEl
			? showButtonsEl.textContent
					.split(',')
					.map(s => s.trim())
					.filter(Boolean)
			: null;
		const styleClauseEl = layerDbEl
			? layerDbEl.getElementsByTagName('style_clause').item(0)
			: null;
		layer.styleClause = styleClauseEl ? styleClauseEl.textContent.trim() : null;
		layer.geometryType = geometryType;

		const layerMinScale = getLayerZoomValue(dom, 'zoomMin');
		const layerMaxScale = getLayerZoomValue(dom, 'zoomMax');
		let layerZoomMin = layerMaxScale;
		let layerZoomMax = layerMinScale;
		layerZoomMin = getZoomFromMeters(layerZoomMin, map);
		layerZoomMax = getZoomFromMeters(layerZoomMax, map);
		if (isNaN(layerZoomMin)) layerZoomMin = 0;
		if (isNaN(layerZoomMax)) layerZoomMax = Infinity;
		layer.setMinZoom(layerZoomMin);
		layer.setMaxZoom(layerZoomMax);

		layer.atribs = [];
		const atribs = dom.getElementsByTagName('attribute');
		for (const atrib of atribs) {
			let atribName = atrib.getElementsByTagName('id').item(0).textContent;
			let label = atrib.getElementsByTagName('label').item(0).textContent;
			const tagVisible = atrib.getElementsByTagName('visible').item(0);
			const visible = tagVisible ? tagVisible.textContent === 'true' : true;
			let type = atrib.getAttribute('type');
			const tagWidth = atrib.getElementsByTagName('width').item(0);
			const width = tagWidth ? parseInt(tagWidth.textContent, 10) || null : null;
			if (type == 'ENUM') {
				let options = parseEnum(atrib.getElementsByTagName('options').item(0).textContent);
				layer.atribs.push(new LayerAtribs(atribName, label, type, visible, options, width));
			} else layer.atribs.push(new LayerAtribs(atribName, label, type, visible, null, width));
		}

		const styleTypeColumn =
			dom.getElementsByTagName('StyleTypeColumn').item(0)?.textContent || 'type_cl';
		const labelColumn = dom.getElementsByTagName('LabelColumn').item(0)?.textContent || 'none';
		layer.styleTypeColumn = styleTypeColumn;
		layer.labelColumn = labelColumn;

		layer.minZoom = layerMaxScale;
		layer.maxZoom = layerMinScale;

		let enabled = true;
		if (typeof dom.getElementsByTagName('layerDb').item(0) != 'undefined') {
			let enabled_string = dom
				.getElementsByTagName('layerDb')
				.item(0)
				.getAttribute('enabled');
			if (enabled_string === 'false') {
				enabled = false;
			}
		}
		layer.enabled = enabled;

		for (let i in layersName) {
			if (layersName[i] === title) {
				layer.setZIndex(minZIndexForVectorLayers + layersName.length - i);
			}
		}

		layers.push(layer);
		layer.visible = true;
	}
}

export async function pointStyleParse(dom) {
	const styles = {};

	const geometryStyle = dom.getElementsByTagName('geometryStyle').item(0);
	if (geometryStyle) {
		styles['default_old'] = parsePointStyleOld(geometryStyle);
	}

	const domStylesContainer = dom.getElementsByTagName('styles').item(0);
	if (!domStylesContainer) return styles;

	const domStyles = domStylesContainer.getElementsByTagName('Style');

	for (let i = 0; i < domStyles.length; i++) {
		const domStyle = domStyles.item(i);
		const value = domStyle.getElementsByTagName('value').item(0)?.textContent || 'default';
		styles[value] = await parsePointDekstopStyle(domStyle);
	}

	return styles;

	async function parsePointDekstopStyle(domStyle) {
		const style = new Style({});

		style.zoomMin = getDirectZoomValue(domStyle, 'zoomMax');
		style.zoomMax = getDirectZoomValue(domStyle, 'zoomMin');

		const iconStyle = domStyle.getElementsByTagName('IconStyle').item(0);
		if (iconStyle) {
			const imageSize = iconStyle.getElementsByTagName('size').item(0)?.textContent || 16;
			let href = iconStyle.getElementsByTagName('href').item(0)?.textContent;
			if (!href) {
				const color = convertColorToHEX(
					iconStyle.getElementsByTagName('color').item(0)?.textContent || generateColor()
				);
				const form =
					iconStyle.getElementsByTagName('form').item(0)?.textContent || 'circle';
				const fill = new Fill({ color: color });
				const outline = parseInt(
					iconStyle.getElementsByTagName('outline').item(0)?.textContent
				);
				let stroke;
				if (outline) {
					const lineStyle = domStyle.getElementsByTagName('LineStyle').item(0);
					if (lineStyle) {
						const lineColor = convertColorToHEX(
							lineStyle.getElementsByTagName('color').item(0)?.textContent ||
								'#000000'
						);
						const width =
							parseInt(
								lineStyle.getElementsByTagName('width').item(0)?.textContent
							) || 1;
						stroke = new Stroke({
							color: lineColor,
							width: width,
						});
					}
				}
				const image = createImageStyleByForm(form, fill, imageSize, stroke);
				style.setImage(image);
			} else {
				// Electron desktop: load icon from bundled resources as base64 data URL
				// (file:// URLs cause canvas tainting in modern Chromium/Electron)
				try {
					const resourcePath = await electronAPI.getResourcePath();
					// href is relative, e.g. "assets/1003_LNK.png"
					const iconPath = `${resourcePath}/images/${href}`;
					const base64 = await electronAPI.readFileBase64(iconPath);
					const ext = href.split('.').pop().toLowerCase();
					const mime =
						ext === 'png'
							? 'image/png'
							: ext === 'jpg' || ext === 'jpeg'
								? 'image/jpeg'
								: 'image/png';
					const iconSrc = `data:${mime};base64,${base64}`;
					const targetSize = parseInt(imageSize, 10) || 16;
					const icon = new Icon({
						src: iconSrc,
						scale: targetSize / 32, // assume 32px base size
					});
					style.setImage(icon);
				} catch (e) {
					console.warn('[XMLParser] Failed to load icon from href:', href, e);
					// Fall back to default circle
					const defaultImage = new Circle({
						fill: new Fill({ color: generateColor() }),
						radius: 5,
					});
					style.setImage(defaultImage);
				}
			}
		} else {
			const defaultImage = new Circle({
				fill: new Fill({ color: generateColor() }),
				radius: 3,
			});
			style.setImage(defaultImage);
		}

		const labelStyle = labelStyleParse(domStyle);
		style.setText(labelStyle);

		return style;
	}

	function parsePointStyleOld(dom) {
		const fill = new Fill({
			color: dom
				.getElementsByTagName('Fill')
				.item(0)
				.getElementsByTagName('CssParameter')
				.item(0).textContent,
		});
		const xmlStroke = dom.getElementsByTagName('Stroke').item(0);
		const stroke = new Stroke({
			color: xmlStroke.getElementsByTagName('CssParameter').item(0).textContent,
			width: parseInt(xmlStroke.getElementsByTagName('CssParameter').item(1).textContent),
		});
		const size = parseInt(dom.getElementsByTagName('Size').item(0).textContent);
		const rotation = parseInt(dom.getElementsByTagName('Rotation').item(0).textContent);
		const style = new Style({});
		const form = dom.getElementsByTagName('WellKnownName').item(0).textContent;
		const image = createImageStyleByForm(form, fill, size, stroke, rotation);
		style.setImage(image);
		const labelStyle = labelStyleParse(dom);
		style.setText(labelStyle);
		return style;
	}
}

export function createImageStyleByForm(form, fill, size, stroke = new Stroke({}), rotation = 0) {
	switch (form) {
		case 'square':
			return new RegularShape({
				fill: fill,
				stroke: stroke,
				points: 4,
				radius: size,
				rotation: rotation,
				angle: Math.PI / 4,
			});
		case 'triangle':
			return new RegularShape({
				fill: fill,
				stroke: stroke,
				points: 3,
				radius: size,
				rotation: rotation,
				angle: 0,
			});
		default:
			return new Circle({
				fill: fill,
				stroke: stroke,
				radius: size,
				rotation: rotation,
			});
	}
}

export function polygonStyleParse(dom) {
	const styles = {};

	const geometryStyle = dom.getElementsByTagName('geometryStyle').item(0);
	if (geometryStyle) {
		styles['default_old'] = parseLPolygonStyleOld(geometryStyle);
	}

	const domStylesContainer = dom.getElementsByTagName('styles').item(0);
	if (!domStylesContainer) return styles;

	const domStyles = domStylesContainer.getElementsByTagName('Style');

	for (let i = 0; i < domStyles.length; i++) {
		const domStyle = domStyles.item(i);
		const value = domStyle.getElementsByTagName('value').item(0)?.textContent || 'default';
		styles[value] = parsePolygonDekstopStyle(domStyle);
	}

	return styles;

	function parsePolygonDekstopStyle(domStyle) {
		const style = new Style({});

		style.zoomMin = getDirectZoomValue(domStyle, 'zoomMax');
		style.zoomMax = getDirectZoomValue(domStyle, 'zoomMin');

		const polyStyle = domStyle.getElementsByTagName('PolyStyle').item(0);
		const color = polyStyle.getElementsByTagName('color').item(0)?.textContent || '#000000';
		const fill = polyStyle.getElementsByTagName('fill').item(0)?.textContent || '0';
		const outline = polyStyle.getElementsByTagName('outline').item(0)?.textContent || '0';

		if (parseInt(outline)) {
			const lineStyle = domStyle.getElementsByTagName('LineStyle').item(0);
			if (lineStyle) {
				const lineColor =
					lineStyle.getElementsByTagName('color').item(0)?.textContent || '#000000';
				const width = lineStyle.getElementsByTagName('width').item(0)?.textContent || 1;
				style.setStroke(
					new Stroke({
						color: convertColorToHEX(lineColor),
						width: width,
					})
				);
			}
		}

		if (parseInt(fill)) {
			style.setFill(new Fill({ color: convertColorToHEX(color) }));
		}

		const labelStyle = labelStyleParse(domStyle);
		style.setText(labelStyle);

		return style;
	}

	function parseLPolygonStyleOld(dom) {
		const style = new Style({
			fill: new Fill({
				color: dom.getElementsByTagName('CssParameter').item(0).textContent,
			}),
			stroke: new Stroke({
				color: dom.getElementsByTagName('CssParameter').item(1).textContent,
				width: parseInt(dom.getElementsByTagName('CssParameter').item(2).textContent),
			}),
		});

		const labelStyle = labelStyleParse(dom);
		style.setText(labelStyle);

		return style;
	}
}

export function lineStyleParse(dom) {
	const styles = {};

	const geometryStyle = dom.getElementsByTagName('geometryStyle').item(0);
	if (geometryStyle) {
		styles['default_old'] = parseLineStyleOld(geometryStyle);
	}

	const domStylesContainer = dom.getElementsByTagName('styles').item(0);
	if (!domStylesContainer) return styles;

	const domStyles = domStylesContainer.getElementsByTagName('Style');

	for (let i = 0; i < domStyles.length; i++) {
		const domStyle = domStyles.item(i);
		const value = domStyle.getElementsByTagName('value').item(0)?.textContent || 'default';
		styles[value] = parseLineDekstopStyle(domStyle);
	}

	return styles;

	function parseLineDekstopStyle(domStyle) {
		const style = new Style({});

		style.zoomMin = getDirectZoomValue(domStyle, 'zoomMax');
		style.zoomMax = getDirectZoomValue(domStyle, 'zoomMin');

		const lineStyle = domStyle.getElementsByTagName('LineStyle').item(0);
		const color = lineStyle.getElementsByTagName('color').item(0).textContent;
		const width = lineStyle.getElementsByTagName('width').item(0).textContent;

		style.setStroke(
			new Stroke({
				color: convertColorToHEX(color),
				width: width,
			})
		);

		const labelStyle = labelStyleParse(domStyle, 'line');
		style.setText(labelStyle);

		return style;
	}

	function parseLineStyleOld(dom) {
		const style = new Style({
			stroke: new Stroke({
				color: dom.getElementsByTagName('CssParameter').item(0).textContent,
				width: parseInt(dom.getElementsByTagName('CssParameter').item(1).textContent),
			}),
		});

		const labelStyle = labelStyleParse(dom, 'line');
		style.setText(labelStyle);

		return style;
	}
}

export function parseZoomLevel(dom) {
	let zoomMax = parseFloat(dom.getElementsByTagName('zoomMin').item(0)?.textContent);
	zoomMax = getZoomFromMeters(zoomMax, map);
	if (isNaN(zoomMax)) zoomMax = Infinity;
	let zoomMin = parseFloat(dom.getElementsByTagName('zoomMax').item(0)?.textContent);
	zoomMin = getZoomFromMeters(zoomMin, map);
	if (isNaN(zoomMin)) zoomMin = 0;
	return [zoomMin, zoomMax];
}

function labelStyleParse(dom, placement = 'point') {
	const defaultStyle = new Text({
		fill: new Fill({ color: '#000000' }),
		offsetY: placement === 'line' ? -3 : -12,
		stroke: new Stroke({
			color: '#ffffff',
			width: 3,
		}),
		placement: placement,
		overflow: true,
		maxAngle: 360,
	});
	const labelStyleDom = dom.getElementsByTagName('LabelStyle')?.item(0);
	if (!labelStyleDom) return defaultStyle;
	const color = labelStyleDom.getElementsByTagName('color')?.item(0)?.textContent || '#000000';
	const fontSize = labelStyleDom.getElementsByTagName('fontSize')?.item(0)?.textContent || '10';
	const bold = labelStyleDom.getElementsByTagName('bold')?.item(0)?.textContent === '1';
	const italic = labelStyleDom.getElementsByTagName('italic')?.item(0)?.textContent === '1';
	const fontFamily = 'Arial Narrow';
	const strokeWidth = 3;
	const strokeColor = '#ffffff';
	const repeat = 600;

	const font = (bold ? 'bold ' : '') + (italic ? 'italic ' : '') + fontSize + 'px ' + fontFamily;
	const labelStyle = new Text({
		fill: new Fill({ color: convertColorToHEX(color) }),
		font: font,
		offsetY: -12,
		stroke: new Stroke({
			color: strokeColor,
			width: strokeWidth,
		}),
		placement: placement,
		repeat: repeat,
		overflow: true,
	});

	labelStyle.zoomMin = parseFloat(
		labelStyleDom.getElementsByTagName('zoomMax').item(0)?.textContent
	);
	labelStyle.zoomMax = parseFloat(
		labelStyleDom.getElementsByTagName('zoomMin').item(0)?.textContent
	);

	return labelStyle;
}

function parseEnum(options_string) {
	let options_array = options_string.split('|');
	let options = {};
	for (let option_string of options_array) {
		if (option_string === '') continue;
		let key, value;
		if (option_string.search(/[^#]#[^#]/) != -1) {
			let found = option_string.split('#');
			key = found[0];
			value = found[1];
		} else {
			key = option_string;
			value = option_string;
		}
		options[key] = value;
	}
	return options;
}
