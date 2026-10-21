from pathlib import Path
b=Path('apps/web/app/(site)/(workspace)/accounting/bir-forms')
p=b/'1702-ex-pdf.ts';s=p.read_text()
s=s.replace('characters(page, font, dateText(value), cells, bottom, 7.2, false)', '''const digits = dateText(value)
	for (const [index, character] of [...digits].entries()) {
		if (character === "/") continue
		characters(page, font, character, [cells[index]!], bottom, 7.2, false)
	}''')
a=s.index('\tconst size = 8\n',s.index('export function check('));end=s.index('\n}\n\nexport function amount(',a)
s=s[:a]+'''	const size = 8
	const ascent = font.heightAtSize(size, { descender: false })
	page.drawText("X", {
		x: left + (right - left - font.widthOfTextAtSize("X", size)) / 2,
		y: page.getHeight() - boxBottom + (11.88 - ascent) / 2,
		font,
		size,
	})''' +s[end:]
s=s.replace('left: 138.7, right: 205.15, columns: 5','left: 133.1, right: 205.13, columns: 5').replace('left: 205.15, right: 306.25, columns: 7','left: 205.13, right: 306.05, columns: 7').replace('left: 306.25, right: 420.75, columns: 8','left: 306.05, right: 421.27, columns: 8')
s=s.replace('49.8, 63.2, 135','49.8, 63.24, 144.24').replace('106.1, 119.5, 135','106.08, 119.52, 143.88').replace('160.3, 173.6, 152','160.32, 173.64, 160.08').replace('203.3, 216.7, 152','203.28, 216.72, 160.08').replace('256.1, 269.4, 152','256.08, 269.4, 160.08').replace('299.4, 312.7, 152','299.4, 312.72, 160.08').replace('562.5, 576.5, 142.1','562.5, 576.5, 150.62').replace('562.5, 576.5, 155','562.5, 576.5, 163.46').replace('134.2, 149.3, 385.7','134.16, 147.6, 395.16').replace('275.8, 290.9, 385.7','277.92, 291.24, 396.12').replace('36.2, 49.7, 591.6','36.24, 49.68, 598.68').replace('129.6, 142.9, 591.6','129.6, 142.92, 598.56').replace('336.5, 349.8, 591.6','336.48, 349.8, 598.68')
s=s.replace('426.9, 162.3, bottom','421.27, 172.61, bottom')
s=s.replace('23.4, 247, 672','18.84, 256.97, 672').replace('281.1, 231.9, 672','275.81, 243.05, 672')
p.write_text(s)
# Corporate annual fixed3-rowgrids plusZIPguard.
for slug,namebottoms,addressbottoms,datebottom,zipbottom in [
 ('1702-rt','229.1, 248.42, 267.89','298.13, 317.57, 336.89','356.33','336.89'),
 ('1702-mx','234.86, 254.18, 273.65','303.89, 323.33, 342.65','362.09','342.65')]:
 p=b/f'{slug}-pdf.ts';s=p.read_text()
 s=s.replace('\tdateText,','\tdateText,\n\tdateCharacters,')
 import re
 s=re.sub(r'characterGrid\(page, font, data.registeredName, 23.4, 588.8, 38, \[[^\]]+\]\)',f'characterGrid(page, font, data.registeredName, 18.84, 593.52, 38, [{namebottoms}])',s)
 s=re.sub(r'characterGrid\(page, font, data.registeredAddress, 23.4, 588.8, 38, \[[^\]]+\]\)',f'characterGrid(page, font, data.registeredAddress, 18.84, 593.52, 38, [{addressbottoms}])',s)
 s=re.sub(r'characters\(page, font, data.zipCode, equalCells\(548.7, 593.5, 4\), [\d.]+\)',f'characters(page, font, data.zipCode, equalCells(533.5, 593.52, 4), {zipbottom})',s)
 s=re.sub(r'characters\(page, font, dateText\(data.dateOfIncorporation\), equalCells\(184.6, 336.7, 8\), [\d.]+\)',f'dateCharacters(page, font, data.dateOfIncorporation, 184.56, 336.43, {datebottom})',s)
 s=s.replace('[368.3]',f'[{datebottom}]').replace('[358.2]',f'[{datebottom}]')
 s=s.replace('equalCells(23.4, 224.9, 14)','equalCells(18.84, 230.64, 14)').replace('235.7, 588.8, 23','230.64, 593.52, 24')
 s=s.replace('426.9, 162.3, bottom','421.27, 172.61, bottom')
 if slug=='1702-rt':
  s=s.replace('equalCells(33.8, 60.6, 2), 160','equalCells(33.84, 60.6, 2), 163.92').replace('equalCells(82.6, 108.7, 2), 160','equalCells(82.56, 108.72, 2), 164.04')
  checks={'49.8, 63.2, 135':'49.8, 63.24, 140.76','106.1, 119.5, 135':'106.08, 119.52, 140.4','160.3, 173.6, 151':'160.32, 173.64, 156.6','203.3, 216.7, 151':'203.28, 216.72, 156.6','256.1, 269.4, 151':'256.08, 269.4, 156.6','299.4, 312.7, 151':'299.4, 312.72, 156.6','562.5, 576.5, 141.5':'562.5, 576.5, 147.14','134.2, 149.3, 384.9':'135.72, 149.16, 391.08','275.8, 290.9, 384.9':'351.96, 365.4, 391.32','36.2, 49.7, 593.7':'36.24, 49.68, 600.96','129.6, 142.9, 593.7':'129.6, 142.92, 600.72','336.5, 349.8, 593.7':'336.48, 349.8, 600.84'}
  s=s.replace('index === 3 ? 811.8 : undefined','index === 3 ? 819.12 : undefined').replace('const paymentBottoms = [750.1, 769.5, 788.9, 811.8]','const paymentBottoms = [750.1, 769.54, 788.86, 819.12]')
 else:
  s=s.replace('import fontkit from "@pdf-lib/fontkit"\n','').replace('PDFDocument, type PDFFont','PDFDocument, StandardFonts, type PDFFont')
  a=s.index('const BIR_1702_MX_FONT_URL');z=s.index('const REGIME_COLUMNS',a);s=s[:a]+s[z:]
  s=s.replace('\tcharacterGrid,','\tamount as boxedAmount,\n\tcoverTemplateValue,\n\tcharacterGrid,')
  s=s.replace('output.registerFontkit(fontkit)\n\tconst font = await output.embedFont(await loadOverlayFont(), { subset: true })','const font = await output.embedFont(StandardFonts.Helvetica)')
  s=s.replace('equalCells(33.8, 60.6, 2), 161','equalCells(33.84, 60.6, 2), 169.68').replace('equalCells(82.6, 108.7, 2), 161','equalCells(82.56, 108.72, 2), 169.68')
  checks={'49.8, 63.2, 135':'49.8, 63.24, 146.52','106.1, 119.5, 135':'106.08, 119.52, 146.16','160.3, 173.6, 152':'160.32, 173.64, 162.36','203.3, 216.7, 152':'203.28, 216.72, 162.36','256.1, 269.4, 152':'256.08, 269.4, 162.36','299.4, 312.7, 152':'299.4, 312.72, 162.36','562.5, 576.5, 142.5':'562.5, 576.5, 152.9','124.2, 139.3, 385.5':'124.22, 139.34, 393.41','275.8, 290.9, 385.5':'336.48, 349.92, 397.08','36.2, 49.7, 594.5':'36.24, 49.68, 608.04','129.6, 142.9, 594.5':'129.6, 142.92, 607.8','336.5, 349.8, 594.5':'336.48, 349.8, 607.92','82.3, 94.9, 139.2':'82.3, 94.9, 136.3','82.3, 94.9, 149.8':'82.3, 94.9, 146.9'}
  s=s.replace('const bottoms = [438.2, 457.6, 477, 507.2, 526.7, 546, 565.4, 584.9]','const bottoms = [436.97, 456.41, 475.85, 506.09, 525.53, 544.85, 564.29, 583.73]')
  s=s.replace('partTwo.forEach((value, index) => amount(', 'partTwo.forEach((value, index) => boxedAmount(')
  s=s.replace('characters(page, font, data.numberOfAttachments, equalCells(548.7, 593.5, 3), 705)','characters(page, font, data.numberOfAttachments, equalCells(518.86, 593.52, 5), 686.86)')
  s=s.replace('const paymentBottoms = [758.4, 777.8, 797.2, 820.1]','const paymentBottoms = [757.18, 776.5, 795.94, 826.2]').replace('index === 3 ? 820.1 : undefined','index === 3 ? 826.2 : undefined').replace('amount(page, font, amountValue(row.amount), 421.27','boxedAmount(page, font, amountValue(row.amount), 421.27')
  s=s.replace('text(page, font, data.machineValidationDetails, 23.4, 392.7, 850.1','text(page, font, data.machineValidationDetails, 18.84, 402.43, 860.1').replace('data.receivingOfficeDetails, 426.9, 162.3, 850.1','data.receivingOfficeDetails, 421.27, 172.61, 860.1')
  s=s.replace('drawHeader(page, font, data, 113.4)','drawHeader(page, font, data, 113.4)\n\tcoverTemplateValue(page, 292, 587.4, 316.5, 600.5)\n\tcoverTemplateValue(page, 474, 610.5, 498.4, 623.5)')
 for a,z in checks.items():s=s.replace(a,z)
 p.write_text(s)
