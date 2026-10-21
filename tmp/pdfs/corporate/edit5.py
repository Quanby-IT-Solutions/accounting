from pathlib import Path
b=Path('apps/web/app/(site)/(workspace)/accounting/bir-forms')
p=b/'1702-ex-pdf.ts';s=p.read_text().replace('\teditableTinDigits,','\tpdfTinDigits,')
pos=s.index('\nexport function characterGrid(')
s=s[:pos]+'''
/** Replace the five template branch zeros inside their cells; keep all cell dividers. */
export function taxpayerTinCharacters(
	page: PDFPage,
	font: PDFFont,
	value: string,
	cells: readonly Cell[],
	bottom: number
) {
	for (const [left, right] of cells.slice(9))
		coverTemplateValue(page, left + 2.5, bottom - 17, right - 2.5, bottom - 1)
	characters(page, font, pdfTinDigits(value), cells, bottom, 9)
}
''' +s[pos:]
s=s.replace('characters(page, font, editableTinDigits(data.taxpayerTin), pageOneTinCells(), 202.22)','taxpayerTinCharacters(page, font, data.taxpayerTin, pageOneTinCells(), 202.22)')
s=s.replace('characters(page, font, editableTinDigits(data.taxpayerTin), equalCells(18.84, 230.64, 14), 181.8)','taxpayerTinCharacters(page, font, data.taxpayerTin, equalCells(18.84, 230.64, 14), 181.8)')
s=s.replace('characters(page, font, editableTinDigits(data.taxpayerTin), equalCells(18.84, 230.64, 14), 129.9)','taxpayerTinCharacters(page, font, data.taxpayerTin, equalCells(18.84, 230.64, 14), 129.9)')
# Signatory TIN areas are unruled text fields, so retain all14digits rather than dropping thebranch.
import re
s=re.sub(r'characters\(\n\t\tpage,\n\t\tfont,\n\t\teditableTinDigits\(data.president.tin\),\n\t\tequalCells\(195.5, 275.2, 9\),\n\t\t697.5,\n\t\t5.8\n\t\)', 'text(page, font, pdfTinDigits(data.president.tin), 195.5, 80.31, 697.5, 5.2, "center")',s)
s=re.sub(r'characters\(\n\t\tpage,\n\t\tfont,\n\t\teditableTinDigits\(data.treasurer.tin\),\n\t\tequalCells\(453.5, 517.9, 9\),\n\t\t697.5,\n\t\t5.4\n\t\)', 'text(page, font, pdfTinDigits(data.treasurer.tin), 453.5, 65.36, 697.5, 5.2, "center")',s)
p.write_text(s)
for slug in ['1702-rt','1702-mx']:
 p=b/f'{slug}-pdf.ts';s=p.read_text().replace('\ttext,','\ttext,\n\ttaxpayerTinCharacters,').replace('import { editableTinDigits } from "./pdf-character-cells"','import { pdfTinDigits } from "./pdf-character-cells"').replace('assertPdfAmountFits, editableTinDigits','assertPdfAmountFits, pdfTinDigits')
 s=s.replace('characters(page, font, editableTinDigits(data.taxpayerTin), equalCells(18.84, 230.64, 14), bottom)','taxpayerTinCharacters(page, font, data.taxpayerTin, equalCells(18.84, 230.64, 14), bottom)')
 s=s.replace('characters(page, font, editableTinDigits(data.taxpayerTin), pageOneTinCells(), 198.9)','taxpayerTinCharacters(page, font, data.taxpayerTin, pageOneTinCells(), 198.86)')
 s=s.replace('characters(page, font, editableTinDigits(data.taxpayerTin), pageOneTinCells(), 199)','taxpayerTinCharacters(page, font, data.taxpayerTin, pageOneTinCells(), 204.5)')
 presbottom='704.4' if slug=='1702-rt' else '705'
 s=re.sub(r'characters\(\n\t\tpage,\n\t\tfont,\n\t\teditableTinDigits\(data.president.tin\),\n\t\tequalCells\(195.5, 275.2, 9\),\n\t\t'+presbottom+r',\n\t\t5.8\n\t\)',f'text(page, font, pdfTinDigits(data.president.tin), 195.5, 80.31, {presbottom}, 5.2, "center")',s)
 s=re.sub(r'characters\(\n\t\tpage,\n\t\tfont,\n\t\teditableTinDigits\(data.treasurer.tin\),\n\t\tequalCells\(453.5, 517.9, 9\),\n\t\t'+presbottom+r',\n\t\t5.4\n\t\)',f'text(page, font, pdfTinDigits(data.treasurer.tin), 453.5, 65.36, {presbottom}, 5.2, "center")',s)
 p.write_text(s)
p=b/'1702q-pdf.ts';s=p.read_text().replace('characterGrid, characterRows, percentageDigits, coverTemplateValue, drawPaymentCharacterCells','characterGrid, characterRows, percentageDigits, coverTemplateValue, taxpayerTinCharacters, drawPaymentCharacterCells').replace('drawPdfWholeAmountCells, editableTinDigits','drawPdfWholeAmountCells')
s=s.replace('characters(page, font, editableTinDigits(data.taxpayerTin), pageOneTinCells(), 195.4)','taxpayerTinCharacters(page, font, data.taxpayerTin, pageOneTinCells(), 195.38)').replace('characters(page, font, editableTinDigits(data.taxpayerTin), equalCells(18.84, 230.64, 14), 108.5)','taxpayerTinCharacters(page, font, data.taxpayerTin, equalCells(18.84, 230.64, 14), 108.5)')
p.write_text(s)
