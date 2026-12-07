import { Buffer } from 'node:buffer';
import { strToU8, zipSync } from 'fflate';

const XML_HEADER = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const SPREADSHEET_NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';

function escapeXml(value) {
	return String(value)
		.replaceAll('&', '&amp;')
		.replaceAll('<', '&lt;')
		.replaceAll('>', '&gt;')
		.replaceAll('"', '&quot;')
		.replaceAll("'", '&apos;');
}

function columnName(index) {
	let result = '';
	for (let value = index + 1; value > 0; value = Math.floor((value - 1) / 26)) {
		result = String.fromCharCode(65 + ((value - 1) % 26)) + result;
	}
	return result;
}

function cell(value, row, column, header = false) {
	const reference = `${columnName(column)}${row}`;
	const text = escapeXml(value ?? '');
	return `<c r="${reference}"${header ? ' s="1"' : ''} t="inlineStr"><is><t xml:space="preserve">${text}</t></is></c>`;
}

function sheet(rows, widths, { filter = false, freezeHeader = false } = {}) {
	const lastColumn = columnName(widths.length - 1);
	const lastRow = Math.max(1, rows.length);
	const view = freezeHeader
		? '<sheetView workbookViewId="0" showGridLines="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView>'
		: '<sheetView workbookViewId="0" showGridLines="0"/>';
	const columns = widths
		.map(
			(width, index) =>
				`<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`
		)
		.join('');
	const sheetRows = rows
		.map(
			(values, index) =>
				`<row r="${index + 1}" ht="${index === 0 ? 24 : 18}" customHeight="1">${values
					.map((value, column) => cell(value, index + 1, column, index === 0))
					.join('')}</row>`
		)
		.join('');
	return `${XML_HEADER}<worksheet xmlns="${SPREADSHEET_NS}"><dimension ref="A1:${lastColumn}${lastRow}"/><sheetViews>${view}</sheetViews><sheetFormatPr defaultRowHeight="18"/><cols>${columns}</cols><sheetData>${sheetRows}</sheetData>${filter ? `<autoFilter ref="A1:${lastColumn}${lastRow}"/>` : ''}</worksheet>`;
}

function licenseRows(registry) {
	const headers = [
		'Серийный номер',
		'Статус',
		'ID компьютера',
		'Дата выдачи (UTC)',
		'Дата отзыва (UTC)',
		'Код активации',
	];
	return [
		headers,
		...registry.serials.map(({ serialNumber, activation, revokedAt }) => [
			serialNumber,
			revokedAt ? 'Отозван' : activation ? 'Выдан' : 'Не выдан',
			activation?.deviceId ?? '',
			activation?.issuedAt ?? '',
			revokedAt ?? '',
			activation?.code ?? '',
		]),
	];
}

/** Creates a read-only XLSX view; registry.json remains the source of truth. */
export function createRegistryWorkbook(registry) {
	const files = {
		'[Content_Types].xml': `${XML_HEADER}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`,
		'_rels/.rels': `${XML_HEADER}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
		'xl/workbook.xml': `${XML_HEADER}<workbook xmlns="${SPREADSHEET_NS}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView activeTab="0"/></bookViews><sheets><sheet name="Лицензии" sheetId="1" r:id="rId1"/><sheet name="Сведения" sheetId="2" r:id="rId2"/></sheets></workbook>`,
		'xl/_rels/workbook.xml.rels': `${XML_HEADER}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
		'xl/styles.xml': `${XML_HEADER}<styleSheet xmlns="${SPREADSHEET_NS}"><fonts count="2"><font><sz val="10"/><name val="Arial"/></font><font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Arial"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF233B50"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="center"/></xf><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
		'xl/worksheets/sheet1.xml': sheet(licenseRows(registry), [37, 16, 43, 26, 26, 72], {
			filter: true,
			freezeHeader: true,
		}),
		'xl/worksheets/sheet2.xml': sheet(
			[
				['Параметр', 'Значение'],
				['Версия', registry.version],
				['Продукт', registry.product],
				['ID открытого ключа', registry.keyId],
			],
			[25, 38]
		),
	};
	return Buffer.from(
		zipSync(
			Object.fromEntries(Object.entries(files).map(([name, xml]) => [name, strToU8(xml)]))
		)
	);
}
