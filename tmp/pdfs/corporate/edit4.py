from pathlib import Path
b=Path('apps/web/app/(site)/(workspace)/accounting/bir-forms')
p=b/'1702-ex-pdf.ts';s=p.read_text()
s=s.replace('\tdrawPdfCharacterRows,','\tdrawPdfCharacterRows,\n\ttype PdfCharacterRow,')
pos=s.index('\nexport function dateCharacters(')
s=s[:pos]+'''
export function characterRows(
	page: PDFPage,
	font: PDFFont,
	value: string,
	rows: readonly PdfCharacterRow[]
) {
	drawPdfCharacterRows(page, font, value, rows, { size: 7, bottomGap: BOTTOM_GAP, overflow: "error" })
}

export function percentageDigits(
	page: PDFPage,
	font: PDFFont,
	value: string,
	left: number,
	right: number,
	bottom: number,
	decimalLeft?: number,
	decimalRight?: number
) {
	if (!value.trim()) return
	const numeric = Number(value.replace(/[% ,]/g, ""))
	if (!Number.isFinite(numeric)) return
	const [whole = "0", fraction = "0"] = numeric.toFixed(decimalLeft === undefined ? 0 : 1).split(".")
	const cells = equalCells(left, right, Math.round((right - left) / 15.12))
	characters(page, font, whole, cells.slice(-whole.length), bottom, 7.2)
	if (decimalLeft !== undefined && decimalRight !== undefined)
		characters(page, font, fraction, [[decimalLeft, decimalRight]], bottom, 7.2)
}
''' +s[pos:]
s=s.replace('characterGrid(page, font, data.registeredAddress, 18.84, 593.52, 38, [301.61, 320.93, 340.37])','characterRows(page, font, data.registeredAddress, [\n\t\t{ left: 18.84, right: 593.52, columns: 38, fieldBottom: 301.61 },\n\t\t{ left: 18.84, right: 593.52, columns: 38, fieldBottom: 320.93 },\n\t\t{ left: 18.84, right: 472.78, columns: 30, fieldBottom: 340.37 },\n\t])')
s=s.replace('row.description, 23.4, 231.8','row.description, 33.24, 221.96').replace('417.7, 171.1','412.75, 180.77')
p.write_text(s)
p=b/'1702-rt-pdf.ts';s=p.read_text().replace('\tcharacterGrid,','\tcharacterGrid,\n\tcharacterRows,\n\tpercentageDigits,')
s=s.replace('characterGrid(page, font, data.registeredAddress, 18.84, 593.52, 38, [298.13, 317.57, 336.89])','characterRows(page, font, data.registeredAddress, [\n\t\t{ left: 18.84, right: 593.52, columns: 38, fieldBottom: 298.13 },\n\t\t{ left: 18.84, right: 593.52, columns: 38, fieldBottom: 317.57 },\n\t\t{ left: 18.84, right: 472.78, columns: 30, fieldBottom: 336.89 },\n\t])')
s=s.replace('text(page, font, data.applicableIncomeTaxRate, 548.7, 44.8, 478.8, 7, "right")','percentageDigits(page, font, data.applicableIncomeTaxRate, 548.74, 578.98, 478.8)')
s=s.replace('row.description, 23.4, 231.8','row.description, 33.24, 221.96').replace('417.7, 171.1','412.75, 180.77')
s=s.replace('row.yearIncurred, 48.1, 80','row.yearIncurred, 48.36, 120.98').replace('138.7, 120, nolcoFirst','169.82, 226.97, nolcoFirst').replace('269, 128, nolcoFirst','397.27, 196.25, nolcoFirst').replace('23.4, 176, nolcoSecond','48.36, 181.49, nolcoSecond').replace('210, 196, nolcoSecond','230.81, 180.86, nolcoSecond').replace('229.8, 177, 443.6','230.81, 180.86, 443.6')
s=s.replace('row.year, 23.4, 86','row.year, 33.24, 60.14').replace('120, 156, mcitFirst','94.34, 165.74, mcitFirst').replace('286, 115, mcitFirst','261.05, 165.86, mcitFirst').replace('412.8, 180.7, mcitFirst','427.87, 165.65, mcitFirst')
s=s.replace('23.4, 176, mcitSecond','33.24, 135.86, mcitSecond').replace('210, 115, mcitSecond','170.18, 135.38, mcitSecond').replace('335, 82, mcitSecond','306.65, 150.62, mcitSecond').replace('427.9,\n\t\t\t160.9,','458.23,\n\t\t\t135.29,').replace('335, 82, 654.3','306.65, 150.62, 654.3')
p.write_text(s)
p=b/'1702-mx-pdf.ts';s=p.read_text().replace('\tcharacterGrid,','\tcharacterGrid,\n\tcharacterRows,\n\tpercentageDigits,')
s=s.replace('124.22, 139.34, 393.41','124.22, 139.34, 397.08')
s=s.replace('characterGrid(page, font, data.registeredAddress, 18.84, 593.52, 38, [303.89, 323.33, 342.65])','characterRows(page, font, data.registeredAddress, [\n\t\t{ left: 18.84, right: 593.52, columns: 38, fieldBottom: 303.89 },\n\t\t{ left: 18.84, right: 593.52, columns: 38, fieldBottom: 323.33 },\n\t\t{ left: 18.84, right: 472.78, columns: 30, fieldBottom: 342.65 },\n\t])')
s=s.replace('text(page, font, basis.specialTaxRate, x, width, basisBottoms[3]!, 6.2, "right")','if (regime === "special")\n\t\t\tpercentageDigits(page, font, basis.specialTaxRate, 381.91, 412.15, 251.09, 427.39, 442.87)')
s=s.replace('text(page, font, data.incomeTaxRates[regime], x, width, 580.7, 6.4, "right")','if (regime === "special")\n\t\t\tpercentageDigits(page, font, data.incomeTaxRates[regime], 321.29, 366.79, 579.65, 381.91, 397.03)\n\t\tif (regime === "regular")\n\t\t\tpercentageDigits(page, font, data.incomeTaxRates[regime], 412.15, 457.51, 579.65, 472.78, 488.02)')
s=s.replace('\t\tconst [x, width] = REGIME_COLUMNS[regime]\n\t\tif (regime === "special")','\t\tif (regime === "special")')
s=s.replace('row.description, 27, 150','row.description, 33.24, 143.76')
s=s.replace('amount(page, font, computed.computations.regular.totalTaxableIncome, 410.9, 182.5, 827.2)','boxedAmount(page, font, computed.computations.regular.totalTaxableIncome, 412.15, 181.37, 820.68)').replace('amount(page, font, computed.computations.regular.totalOrdinaryDeductions, 410.9, 182.5, 846.8)','boxedAmount(page, font, computed.computations.regular.totalOrdinaryDeductions, 412.15, 181.37, 840)').replace('amount(page, font, computed.regularCurrentNetOperatingLoss, 410.9, 182.5, 866.5)','boxedAmount(page, font, computed.regularCurrentNetOperatingLoss, 412.15, 181.37, 860.4)')
s=s.replace('amount(page, font, computed.computations.special.totalTaxableIncome, 410.9, 182.5, 288.5)','boxedAmount(page, font, computed.computations.special.totalTaxableIncome, 412.15, 181.37, 282.17)').replace('amount(page, font, computed.computations.special.totalOrdinaryDeductions, 410.9, 182.5, 308.4)','boxedAmount(page, font, computed.computations.special.totalOrdinaryDeductions, 412.15, 181.37, 301.49)').replace('amount(page, font, computed.specialCurrentNetOperatingLoss, 410.9, 182.5, 324)','boxedAmount(page, font, computed.specialCurrentNetOperatingLoss, 412.15, 181.37, 321.89)')
s=s.replace('const mcitFirstBottoms = [493.6, 513, 529.8]','const mcitFirstBottoms = [487.15, 506.47, 525.91]').replace('const mcitSecondBottoms = [599.3, 618.7, 637.3]','const mcitSecondBottoms = [592.87, 612.19, 631.66]')
s=s.replace('row.year, 28.6, 85','row.year, 33.24, 60.14')
s=s.replace('amount(page, font, amountValue(row.normalIncomeTax), 114, 171','boxedAmount(page, font, amountValue(row.normalIncomeTax), 94.34, 165.74').replace('amount(page, font, amountValue(row.mcit), 285.2, 125.4','boxedAmount(page, font, amountValue(row.mcit), 261.05, 165.86').replace('amount(page, font, excess, 410.9, 182.5','boxedAmount(page, font, excess, 427.87, 165.65')
s=s.replace('\t\t\tamountValue(row.appliedPreviousYears),\n\t\t\t23.4,\n\t\t\t157.6,','\t\t\tamountValue(row.appliedPreviousYears),\n\t\t\t33.24,\n\t\t\t135.86,').replace('amount(page, font, amountValue(row.expired), 181.2, 143.1','boxedAmount(page, font, amountValue(row.expired), 170.18, 135.38').replace('amount(page, font, amountValue(row.appliedCurrentYear), 324.6, 130.8','boxedAmount(page, font, amountValue(row.appliedCurrentYear), 306.65, 150.62').replace('\t\t\t455.7,\n\t\t\t137.7,','\t\t\t458.23,\n\t\t\t135.29,').replace('amount(page, font, computed.excessMcitAppliedCurrentYear, 324.6, 130.8, 655.9)','boxedAmount(page, font, computed.excessMcitAppliedCurrentYear, 306.65, 150.62, 652.06)')
# Change the remaining multiline draws inside the MCIT loop only.
a=s.index('\tdata.mcitRows.slice');z=s.index('\n\tconst drawRecon',a);part=s[a:z].replace('\n\t\tamount(\n','\n\t\tboxedAmount(\n');s=s[:a]+part+s[z:]
for old,new in [('700.2','695.86'),('730, 744.9','725.74, 740.62'),('759.8','755.5'),('789.6, 804.5','785.26, 800.14'),('834.3, 849.2','830.04, 844.92'),('864.1','859.8'),('879\n','874.68\n')]:s=s.replace(old,new)
p.write_text(s)
p=b/'1702q-pdf.ts';s=p.read_text().replace('characterGrid, coverTemplateValue','characterGrid, characterRows, percentageDigits, coverTemplateValue')
s=s.replace('characterGrid(page, font, data.registeredAddress, 18.84, 593.52, 38, [274.13, 292.37])','characterRows(page, font, data.registeredAddress, [\n\t\t{ left: 18.84, right: 593.52, columns: 38, fieldBottom: 274.13 },\n\t\t{ left: 18.84, right: 472.78, columns: 30, fieldBottom: 292.37 },\n\t])')
s=s.replace('text(page, font, input.applicableRate, x, width, 308.7, 7, "right")','if (x > 400)\n\t\tpercentageDigits(page, font, input.applicableRate, 518.26, 548.74, 308.7, 563.86, 578.98)')
s=s.replace('text(page, font, regularInputs.applicableRate, 411.7, 181.8, 549.4, 7, "right")','percentageDigits(page, font, regularInputs.applicableRate, 548.74, 578.98, 549.4)').replace('text(page, font, mcitInputs.rate, 411.7, 181.8, 704.7, 7, "right")','percentageDigits(page, font, mcitInputs.rate, 548.74, 578.98, 704.7)')
p.write_text(s)
p=b/'2000-dst-pdf.ts';s=p.read_text().replace('\tcharacterGrid,','\tcharacterGrid,\n\tcharacterRows,')
s=s.replace('characterGrid(page, font, data.registeredAddress, 23.4, 585.34, 40, [218.66, 236.9])','characterRows(page, font, data.registeredAddress, [\n\t\t{ left: 23.4, right: 585.34, columns: 40, fieldBottom: 218.66 },\n\t\t{ left: 23.4, right: 459.31, columns: 31, fieldBottom: 236.9 },\n\t])')
s=s.replace('characterGrid(page, font, data.otherPartyName, 23.4, 585.34, 40, [312.17, 330.41])','characterRows(page, font, data.otherPartyName, [\n\t\t{ left: 23.4, right: 585.34, columns: 40, fieldBottom: 312.17 },\n\t\t{ left: 23.4, right: 346.99, columns: 23, fieldBottom: 330.41 },\n\t])')
p.write_text(s)
