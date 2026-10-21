from pathlib import Path
p=Path('apps/web/app/(site)/(workspace)/accounting/bir-forms')
for slug in ['1701','1701a','1701q']:
 f=p/(slug+'-pdf.ts');s=f.read_text().replace('(bounds[2] + bounds[3]) / 2 - expectedY)','((bounds[2] + bounds[3]) / 2 - expectedY) * 3)')
 f.write_text(s)
f=p/'1701-pdf.ts';s=f.read_text()
s=s.replace('[192, 235],\n\t\t[249, 292],\n\t\t[306, 349],','[195.41, 238.13],\n\t\t[252.77, 296.45],\n\t\t[313.25, 357.07],').replace('data.taxpayerTin, 149','data.taxpayerTin, 151.34').replace('equalCells(542.5, 595.8, 3), 149','equalCells(552.34, 598.92, 3), 151.34')
s=s.replace('[197, 240],\n\t\t[255, 298],\n\t\t[313, 356],','[200.33, 243.17],\n\t\t[257.69, 300.89],\n\t\t[315.29, 358.51],').replace('data.spouseTin, 122.4','data.spouseTin, 124.34').replace('equalCells(542.5, 595.8, 3), 122.4','equalCells(554.86, 599.04, 3), 124.34')
start=s.index('\ttinAt(page, font, value, fieldBottom, [',s.index('function tin('));end=s.index('\n}',start)
s=s[:start]+'''\tcharacters(page, font, value.replace(/\\D/g, "").padEnd(14, "0"), equalCells(14.88, 208.85, 14), fieldBottom)'''+s[end:]
# Date and receipt-number columns have different widths from the text grid above.
start=s.index('const paymentBottoms =');end=s.index('function drawPageHeader',start)
t=s[start:end].replace('left: 111.5, right: 194.4, columns: 6','left: 113.06, right: 197.56, columns: 6').replace('left: 194.4, right: 365.8, columns: 12','left: 198.29, right: 342.31, columns: 10').replace('left: 365.8, right: 480.6, columns: 8','left: 343.03, right: 462.45, columns: 8').replace('480.6, 115.2','463.18, 134.9').replace('480.6, 134.9','463.18, 134.9').replace('left: 14.3, right: 111.5, columns: 7','left: 14.88, right: 112.34, columns: 7')
s=s[:start]+t+s[end:]
f.write_text(s)
f=p/'1701a-pdf.ts';s=f.read_text()
# The 1701A TIN body has printed branch zeros. Continuation headers have 14 editable cells.
s=s.replace('value.slice(0, 9)', 'value.replace(/\\D/g, "").slice(0, 9)')
s=s.replace('tin(page, font, data.taxpayerTin, 109.5, [\n\t\t[14.3, 57.5],\n\t\t[71.8, 115],\n\t\t[129.3, 172.5],\n\t\t[186.8, 250.6],\n\t])','characters(page, font, data.taxpayerTin.replace(/\\D/g, "").padEnd(14, "0"), equalCells(14.88, 208.85, 14), 107.66)')
start=s.index('const paymentBottoms =');end=s.index('function drawComputationAmounts',start)
t=s[start:end].replace('left: 111.5, right: 194.4, columns: 6','left: 114.02, right: 199.97, columns: 6').replace('left: 194.4, right: 365.8, columns: 12','left: 200.45, right: 358.15, columns: 11').replace('left: 365.8, right: 480.6, columns: 8','left: 358.63, right: 478.54, columns: 8').replace('480.6, 115.2','479.02, 119.42').replace('480.6, 119.54','479.02, 119.42').replace('left: 14.3, right: 111.5, columns: 7','left: 14.88, right: 113.54, columns: 7')
s=s[:start]+t+s[end:]
f.write_text(s)
f=p/'1701q-pdf.ts';s=f.read_text()
start=s.index('\tconst gap = 3',s.index('function tinCells'));end=s.index('\n}',start)
s=s[:start]+'''\t// The three printed hyphens each occupy one character cell.
	return equalCells(left, right, 17).filter((_, index) => ![3, 7, 11].includes(index))'''+s[end:]
s=s.replace('taxpayer ? 201.5 : 200','taxpayer ? 198.53 : 199.37').replace('taxpayer ? 446.5 : 445.8','taxpayer ? 446.83 : 446.23')
s=s.replace('characters(page, font, data.taxpayer.tin, tinCells(18.8, 202), 98.4, 5.8)','characters(page, font, data.taxpayer.tin.replace(/\\D/g, "").padEnd(14, "0"), equalCells(13.44, 207.41, 14), 114.5, 6.5)')
s=s.replace('fieldBottom: 98.4','fieldBottom: 114.5').replace('left: 247.2, right: 470.1, columns: 15','left: 127.1, right: 595.42, columns: 32').replace('left: 98, right: 590, columns: 34','left: 15.74, right: 595.42, columns: 40')
s=s.replace('text(page, font, data.machineValidationDetails, 21, 405, 904, 5.8)','text(page, font, data.machineValidationDetails, 21, 395, 891, 5.8)').replace('text(page, font, data.receivingOfficeDetails, 430, 160, 904, 5.5, "center")','text(page, font, data.receivingOfficeDetails, 422, 168, 891, 5.5, "center")')
s=s.replace('fieldBottom: 846','fieldBottom: 846.6')
s=s.replace('drawScheduleAmounts(page, font, data, "taxpayer", 356)','drawScheduleAmounts(page, font, data, "taxpayer", 355.99)').replace('drawScheduleAmounts(page, font, data, "spouse", 476)','drawScheduleAmounts(page, font, data, "spouse", 476.5)')
f.write_text(s)
