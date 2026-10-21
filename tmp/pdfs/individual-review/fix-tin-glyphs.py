from pathlib import Path
import pdfplumber
p=Path('apps/web/app/(site)/(workspace)/accounting/bir-forms')
for slug,n in [('1700','1700-Jan-2018-ENCS-v6.pdf'),('1701','1701-Jan-2018-final-with-rates.pdf'),('1701a','1701A-Jan-2018-v5-with-rates.pdf'),('1701q','1701Q-Jan-2018-final-rev2-copy.pdf')]:
 f=p/(slug+'-pdf.ts');s=f.read_text().replace('PDFDocument, StandardFonts,','PDFDocument, StandardFonts, rgb,')
 if slug=='1700':s=s.replace('drawPdfWholeAmountCells }','drawPdfWholeAmountCells, pdfTinDigits }')
 elif slug in ['1701','1701a']:s=s.replace('drawPdfWholeAmountCells }','drawPdfWholeAmountCells, pdfTinDigits }')
 else:s=s.replace('editableTinDigits,','pdfTinDigits,')
 allrects=[]
 for pi,page in enumerate(pdfplumber.open('apps/web/public/bir-forms/'+n).pages):
  rs=[]
  for c in page.chars:
   good=False
   if c['text']=='0':
    if slug=='1700':good=(pi==0 and 210<c['x0']<285 and (150<c['top']<170 or 375<c['top']<393)) or (pi==1 and 137<c['x0']<210 and 100<c['top']<116)
    elif slug=='1701':good=(pi==0 and 370<c['x0']<448 and 135<c['top']<151) or (pi==1 and 373<c['x0']<449 and 109<c['top']<124) or (pi>0 and 137<c['x0']<208 and 76<c['top']<94)
    elif slug=='1701a':good=(pi==0 and 197<c['x0']<270 and 154<c['top']<171) or (pi==1 and 137<c['x0']<208 and 92<c['top']<108) or (pi==1 and 196<c['x0']<273 and 721<c['top']<738)
    else:good=(pi==0 and 370<c['x0']<448 and (128<c['top']<142 or 390<c['top']<405)) or(pi==1 and 137<c['x0']<208 and 100<c['top']<114)
   if slug=='1700' and pi==0 and 522<c['x0']<596 and 109<c['top']<122 and c['text'] in 'I01':good=True
   if good:rs.append([round(c[k],2) for k in ['x0','x1','top','bottom']])
  allrects.append(rs)
 code='// Remove only preprinted value glyphs, preserving the template cell dividers.\nfunction clearPrintedTinValues(pdf: PDFDocument) {\n\tconst glyphBounds: readonly (readonly (readonly [number, number, number, number])[])[] = [\n'
 for rs in allrects:code+='\t\t[\n'+''.join('\t\t\t['+', '.join(map(str,r))+'],\n' for r in rs)+'\t\t],\n'
 code+='''	]
	for (const [index, bounds] of glyphBounds.entries()) {
		const page = pdf.getPage(index)
		for (const [left, right, top, bottom] of bounds) {
			page.drawRectangle({ x: left - 0.3, y: page.getHeight() - bottom, width: right - left + 0.6, height: bottom - top, color: rgb(1, 1, 1) })
		}
	}
}

'''
 i=s.index('function equalCells');s=s[:i]+code+s[i:]
 # Each build's loaded document is called pdf except Q source.
 if slug=='1701q':s=s.replace('const source = await PDFDocument.load(bytes, { ignoreEncryption: true })','const source = await PDFDocument.load(bytes, { ignoreEncryption: true })\n\tclearPrintedTinValues(source)')
 elif slug=='1700':s=s.replace('const pdf = await PDFDocument.load(templateBytes)','const pdf = await PDFDocument.load(templateBytes)\n\tclearPrintedTinValues(pdf)')
 else:s=s.replace('const pdf = await PDFDocument.load(bytes.slice(0))','const pdf = await PDFDocument.load(bytes.slice(0))\n\tclearPrintedTinValues(pdf)')
 if slug=='1700':
  s=s.replace('const firstNineDigits = value.replace(/\\D/g, "").slice(0, 9)','const digits = pdfTinDigits(value)').replace('const cells = cellGroups.flatMap(([left, right]) => equalCells(left, right, 3))','const cells = [...cellGroups.flatMap(([left, right]) => equalCells(left, right, 3)), ...equalCells(211.49, 284.21, 5)]').replace('drawCharactersInCells(page, font, firstNineDigits, cells, fieldBottom)','drawCharactersInCells(page, font, digits, cells, fieldBottom)')
  s=s.replace('data.taxpayerTin, 171.5','data.taxpayerTin, 168.62').replace('data.spouseTin, 395.69','data.spouseTin, 392.81').replace('equalCells(327.41, 370.27, 3), 171.5','equalCells(327.41, 370.27, 3), 168.62').replace('equalCells(327.41, 370.27, 3), 395.69','equalCells(327.41, 370.27, 3), 392.81')
  s=s.replace('data.taxpayerTin.replace(/\\D/g, "").slice(0, 9),\n\t\tequalCells(13.44, 137.18, 9)','pdfTinDigits(data.taxpayerTin),\n\t\tequalCells(13.44, 210.77, 14)')
 elif slug=='1701':
  s=s.replace('value.slice(0, 9),\n\t\tgroups.flatMap(([left, right]) => equalCells(left, right, 3))','pdfTinDigits(value),\n\t\t[...groups.flatMap(([left, right]) => equalCells(left, right, 3)), ...equalCells(fieldBottom > 140 ? 371.59 : 373.03, fieldBottom > 140 ? 447.91 : 448.63, 5)]')
  s=s.replace('value.replace(/\\D/g, "").slice(0, 9),\n\t\tequalCells(14.88, 135.38, 9)','pdfTinDigits(value),\n\t\tequalCells(14.88, 208.85, 14)')
  s=s.replace('tin(page, font, data.taxpayerTin, 92.9)','tin(page, font, data.taxpayerTin, [0, 93.02, 93.5, 90.14][page.doc.getPages().indexOf(page)] ?? 93.02)')
 elif slug=='1701a':
  s=s.replace('const cells = groups.slice(0, 3).flatMap(([left, right]) => equalCells(left, right, 3))','const cells = [...groups.slice(0, 3).flatMap(([left, right]) => equalCells(left, right, 3)), ...equalCells(fieldBottom > 700 ? 196.49 : 197.57, fieldBottom > 700 ? 273.05 : 269.69, 5)]').replace('value.replace(/\\D/g, "").slice(0, 9), cells','pdfTinDigits(value), cells')
  s=s.replace('data.taxpayerTin, 169.6','data.taxpayerTin, 170.78')
  s=s.replace('data.taxpayerTin.replace(/\\D/g, "").slice(0, 9),\n\t\tequalCells(14.88, 135.38, 9)','pdfTinDigits(data.taxpayerTin),\n\t\tequalCells(14.88, 208.85, 14)')
 else:
  s=s.replace('editableTinDigits(info.tin)','pdfTinDigits(info.tin)').replace('data.taxpayer.tin.replace(/\\D/g, "").slice(0, 9),\n\t\tequalCells(13.44, 133.94, 9)','pdfTinDigits(data.taxpayer.tin),\n\t\tequalCells(13.44, 207.41, 14)')
 f.write_text(s)
