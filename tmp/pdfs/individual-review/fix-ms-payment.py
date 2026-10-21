from pathlib import Path
p=Path('apps/web/app/(site)/(workspace)/accounting/bir-forms/1701-ms-pdf.ts')
s=p.read_text().replace('export const BIR_1701_MS_TEMPLATE_URL', 'import { pdfTinDigits } from "./pdf-character-cells"\n\nexport const BIR_1701_MS_TEMPLATE_URL')
bank=[111.87,125.97,140.23,154.33,168.53,182.83,197.08]
number=[197.08,211.53,225.95,240.25,254.95,269.35,283.65,297.95,312.65,327.65,341.95]
date=[341.95,356.48,370.93,386.18,401.43,416.68,431.83,447.08,461.87]
part=[14.85,28.4,41.95,55.7,69.67,83.82,97.82,111.87]
header=[14.85,28.1,41.3,54.65,68.12,81.62,94.97,108.43,121.93,135.28,149.98,164.68,179.38,194.08,208.78]
rows=[('Drawee BankAgency',bank,796.87,False),('Number',number,796.87,False),('36 DATE',date,796.87,True),('undefined_30',bank,809.38,False),('undefined_31',number,809.38,False),('37 DATE',date,809.38,True),('undefined_33',number,821.88,False),('38 DATE',date,821.88,True),('Machine ValidationRevenue Official Receipt Details if not filed with an Authorized Agent Bank',part,844.77,False),('undefined_35',bank,844.77,False),('undefined_36',number,844.77,False),('undefined_37',date,844.77,True),('TIN P2',header,99.2,False)]
code='''// The supplied AcroForm comb counts differ from the printed payment columns.
// Use the measured tick boundaries so a digit always occupies its intended cell.
const PRINTED_CELL_FIELDS: Readonly<Record<string, { ticks: readonly number[]; bottom: number; page: number; date?: boolean }>> = {
'''
for name,ticks,bottom,dat in rows:
 code+='\t'+repr(name).replace("'",'"')+': { ticks: ['+', '.join(map(str,ticks))+f'], bottom: {bottom}, page: '+('1' if name=='TIN P2' else '0')+(', date: true' if dat else '')+' },\n'
code+='}\n\n';i=s.index('function clean(');s=s[:i]+code+s[i:]
s=s.replace('const normalized =\n\t\tname === "TIN P2" ? clean(value).replace(/\\D/g, "").slice(0, 9) : clean(value)','const normalized = name === "TIN P2" ? pdfTinDigits(value) : PRINTED_CELL_FIELDS[name]?.date ? clean(value).replace(/\\D/g, "") : clean(value)')
s=s.replace('// The repeated page-two TIN has nine editable digits followed by printed branch zeros.','// Normalize values to the printed cell count before the appearance pass.')
s=s.replace('if (name === "34 TIN" || name === "undefined_37") field.removeMaxLength()','if (name === "34 TIN") field.removeMaxLength()\n\tconst printedCells = PRINTED_CELL_FIELDS[name]\n\tif (printedCells) field.setMaxLength(printedCells.ticks.length - 1)')
s=s.replace('if (!(field instanceof PDFTextField) || field.getName() === "undefined_37") return []','if (!(field instanceof PDFTextField) || PRINTED_CELL_FIELDS[field.getName()]) return []')
start=s.index('\tconst otherPaymentDate =');end=s.index('\n\toutput.setTitle',start)
new='''	// Replace preprinted continuation branch zeros with the actual branch at the same size.
	for (const [left, right] of [[139.02, 145.69], [153.83, 160.5], [168.53, 175.2], [183.23, 189.9], [197.83, 204.5]]) {
		completedPages[1]?.drawRectangle({ x: left! - 0.3, y: 936 - 98.92, width: right! - left! + 0.6, height: 12, color: rgb(1, 1, 1) })
	}
	for (const [name, cells] of Object.entries(PRINTED_CELL_FIELDS)) {
		const field = form.getFieldMaybe(name)
		if (!(field instanceof PDFTextField)) continue
		const value = field.getText() ?? ""
		if (value.length > cells.ticks.length - 1) throw new Error(`The value for ${name} exceeds the printed cell capacity.`)
		const page = completedPages[cells.page]
		if (!page) continue
		const size = 6.5
		const descender = overlayFont.heightAtSize(size) - overlayFont.heightAtSize(size, { descender: false })
		for (const [index, character] of [...value].entries()) {
			if (character === " ") continue
			const left = cells.ticks[index]!
			const right = cells.ticks[index + 1]!
			page.drawText(character, { x: left + (right - left - overlayFont.widthOfTextAtSize(character, size)) / 2, y: page.getHeight() - cells.bottom + 2 + descender, size, font: overlayFont, color: rgb(0, 0, 0) })
		}
	}
'''
s=s[:start]+new+s[end:];p.write_text(s)
