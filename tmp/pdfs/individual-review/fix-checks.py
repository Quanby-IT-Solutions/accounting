from pathlib import Path
from collections import Counter
import pdfplumber
root=Path('apps/web/app/(site)/(workspace)/accounting/bir-forms')
for slug,filename in [('1701','1701-Jan-2018-final-with-rates.pdf'),('1701a','1701A-Jan-2018-v5-with-rates.pdf'),('1701q','1701Q-Jan-2018-final-rev2-copy.pdf')]:
 bounds=[]
 for p in pdfplumber.open('apps/web/public/bir-forms/'+filename).pages:
  boxes=[tuple(round(e[k],2) for k in ['x0','x1','top','bottom']) for e in p.rects if 9<e['width']<16 and 8<e['height']<16 and e['non_stroking_color'] in [1,1.0,(1,1,1)]]
  bounds.append(sorted([list(r) for r,n in Counter(boxes).items() if n>1],key=lambda r:(r[2],r[0])))
 const='// Bounds measured from the checkbox interiors in the supplied BIR template.\nconst CHECKBOX_BOUNDS: readonly (readonly (readonly [number, number, number, number])[])[] = [\n'
 for boxes in bounds:
  const+='\t[\n'+''.join('\t\t['+', '.join(str(x) for x in b)+'],\n' for b in boxes)+'\t],\n'
 const+=']\n\n'
 f=root/(slug+'-pdf.ts');s=f.read_text();i=s.index('function check(');s=s[:i]+const+s[i:]
 start=s.index('\tif (!checked) return',s.index('function check('));end=s.index('\n}\n',start)
 new='''	if (!checked) return
	const expectedX = (left + right) / 2
	const expectedY = boxBottom - 5.5
	const candidates = CHECKBOX_BOUNDS[page.doc.getPages().indexOf(page)] ?? []
	const box = candidates.reduce<(readonly [number, number, number, number]) | undefined>(
		(nearest, candidate) => {
			const distance = (bounds: readonly [number, number, number, number]) =>
				Math.hypot((bounds[0] + bounds[1]) / 2 - expectedX, (bounds[2] + bounds[3]) / 2 - expectedY)
			return !nearest || distance(candidate) < distance(nearest) ? candidate : nearest
		},
		undefined
	)
	if (!box) throw new Error("The checkbox is not mapped to the BIR template.")
	const [boxLeft, boxRight, top, bottom] = box
	const descender = font.heightAtSize(size) - font.heightAtSize(size, { descender: false })
	page.drawText("X", {
		x: boxLeft + (boxRight - boxLeft - font.widthOfTextAtSize("X", size)) / 2,
		y: page.getHeight() - bottom + (bottom - top - font.heightAtSize(size)) / 2 + descender,
		font,
		size,
	})'''
 s=s[:start]+new+s[end:];f.write_text(s)
