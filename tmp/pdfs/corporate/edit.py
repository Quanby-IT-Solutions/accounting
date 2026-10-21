from pathlib import Path
base=Path('apps/web/app/(site)/(workspace)/accounting/bir-forms')
p=base/'1702-ex-pdf.ts'
s=p.read_text().replace('PDFDocument, StandardFonts, type PDFFont', 'PDFDocument, StandardFonts, rgb, type PDFFont')
s=s.replace('drawPdfCharacterRows,','drawPdfCharacterRows,\n\tpdfTinDigits,')
s=s.replace('const PAGE_HEIGHT = 936\n','')
s=s.replace('return PAGE_HEIGHT - fieldBottom + BOTTOM_GAP + descender','return pageHeight - fieldBottom + BOTTOM_GAP + descender').replace('function baseline(font: PDFFont, size: number, fieldBottom: number)', 'function baseline(font: PDFFont, size: number, fieldBottom: number, pageHeight = 936)')
s=s.replace('baseline(font, fitted.size, fieldBottom)', 'baseline(font, fitted.size, fieldBottom, page.getHeight())')
s=s.replace('baseline(font, size, fieldBottom)', 'baseline(font, size, fieldBottom, page.getHeight())')
# The printed slash cells are separators, not spaces for date digits.
a=s.index('export function characterGrid('); b=s.index('\nexport function check(',a)
s=s[:a]+'''export function characterGrid(
	page: PDFPage,
	font: PDFFont,
	value: string,
	left: number,
	right: number,
	columns: number,
	rowBottoms: readonly number[]
) {
	drawPdfCharacterRows(
		page,
		font,
		value,
		rowBottoms.map(fieldBottom => ({ left, right, columns, fieldBottom })),
		{ size: 7, bottomGap: BOTTOM_GAP, overflow: "fit" }
	)
}

export function dateCharacters(
	page: PDFPage,
	font: PDFFont,
	value: string,
	left: number,
	right: number,
	bottom: number
) {
	const cells = equalCells(left, right, 10)
	characters(page, font, dateText(value), cells, bottom, 7.2, false)
}

/** Cover default values printed in editable fields without removing the field rules. */
export function coverTemplateValue(
	page: PDFPage,
	left: number,
	top: number,
	right: number,
	bottom: number,
	shade = 1
) {
	page.drawRectangle({
		x: left,
		y: page.getHeight() - bottom,
		width: right - left,
		height: bottom - top,
		color: rgb(shade, shade, shade),
		borderWidth: 0,
	})
}
''' +s[b:]
# Shared payment fields exact template boundaries: 4 bank, 8 number, 10 date cells including separators.
s=s.replace('right: 200, columns: 4','right: 205.15, columns: 5').replace('left: 210.8, right: 300.9, columns: 6','left: 205.15, right: 306.25, columns: 7').replace('left: 311.7, right: 416.1, columns: 8','left: 306.25, right: 420.75, columns: 8')
s=s.replace('[{ left: 23.4, right: 127.9, columns: 7, fieldBottom: particularsBottom }]', '[{ left: 18.84, right: 133.44, columns: 8, fieldBottom: particularsBottom }]')
# year box corrected actual box bottom; checkbox coords are actual tops plus current helper shift.
s=s.replace('equalCells(33.8, 60.6, 2), 161.1','equalCells(33.84, 60.6, 2), 167.4').replace('equalCells(82.6, 108.7, 2), 161.1','equalCells(82.56, 108.72, 2), 167.4')
s=s.replace('equalCells(548.7, 593.5, 3), 195.4','equalCells(548.74, 593.52, 3), 202.22').replace('pageOneTinCells(), 195.4','pageOneTinCells(), 202.22')
s=s.replace('23.4, 588.8, 38, [227.7, 242.4, 257.1, 271.8]','18.84, 593.52, 38, [232.46, 251.9, 271.37]')
s=s.replace('23.4, 588.8, 38, [296.8, 311.5, 326.1, 340.8]','18.84, 593.52, 38, [301.61, 320.93, 340.37]')
s=s.replace('equalCells(548.7, 593.5, 4), 340.8','equalCells(533.5, 593.52, 4), 340.37')
s=s.replace('characters(page, font, dateText(data.dateOfIncorporation), equalCells(184.6, 336.7, 8), 359.8)','dateCharacters(page, font, data.dateOfIncorporation, 184.56, 336.43, 359.81)')
s=s.replace('23.4, 392.7, 845','18.84, 401.91, 855').replace('426.9, 162.3, 845','420.75, 172.77, 855')
s=s.replace('const paymentBottoms = [743.3, 762.7, 782, 812.9]','const paymentBottoms = [743.26, 762.7, 782.02, 812.28]').replace('index === 3 ? 792.9 : undefined','index === 3 ? 812.28 : undefined')
# Annual templates have preprinted branch zeros; only replace branch digits when a non-default branch is supplied.
s=s.replace('editableTinDigits(data.taxpayerTin), pageOneTinCells()', 'editableTinDigits(data.taxpayerTin), pageOneTinCells()')
s=s.replace('characterGrid(page, font, data.registeredName, 235.7, 588.8, 23, [186.1])','characterGrid(page, font, data.registeredName, 230.64, 593.52, 24, [181.8])').replace('equalCells(23.4, 224.9, 14), 186.1','equalCells(18.84, 230.64, 14), 181.8')
s=s.replace('characterGrid(page, font, data.registeredName, 235.7, 588.8, 23, [129.9])','characterGrid(page, font, data.registeredName, 230.64, 593.52, 24, [129.9])').replace('equalCells(23.4, 224.9, 14), 129.9','equalCells(18.84, 230.64, 14), 129.9')
s=s.replace('const computed = calculateBir1702Ex(data)\n\tcheck','const computed = calculateBir1702Ex(data)\n\tcoverTemplateValue(page, 550.5, 480.5, 590, 495.5)\n\tcheck',1)
s=s.replace('function drawPageTwo(page: PDFPage, font: PDFFont, data: Bir1702ExFormData) {\n\tconst computed = calculateBir1702Ex(data)','function drawPageTwo(page: PDFPage, font: PDFFont, data: Bir1702ExFormData) {\n\tconst computed = calculateBir1702Ex(data)\n\tcoverTemplateValue(page, 551.8, 512.5, 591.3, 527.5)')
s=s.replace('\n\tpdfTinDigits,','')
p.write_text(s)
