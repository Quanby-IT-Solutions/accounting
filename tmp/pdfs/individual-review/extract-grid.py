import pdfplumber,sys,json
from collections import defaultdict
for slug,filename in [('1700','1700-Jan-2018-ENCS-v6.pdf'),('1701','1701-Jan-2018-final-with-rates.pdf'),('1701a','1701A-Jan-2018-v5-with-rates.pdf'),('1701q','1701Q-Jan-2018-final-rev2-copy.pdf')]:
 rows=[]
 for page in pdfplumber.open('apps/web/public/bir-forms/'+filename).pages:
  d=defaultdict(list)
  for r in page.rects:
   if r['width']<2 and 3<r['height']<9 and r['non_stroking_color'] in [0,0.0,(0,0,0)]:
    d[round(r['bottom'],2)].append(round((r['x0']+r['x1'])/2,2))
  good=[{'bottom':y,'ticks':sorted(set(xs))} for y,xs in d.items() if len(xs)>=4]
  good.sort(key=lambda r:r['bottom']); rows.append(good)
 with open(f'tmp/pdfs/individual-review/{slug}-grid.json','w') as f: json.dump(rows,f,indent=2)
 print(slug)
 for i,rr in enumerate(rows):
  print('PAGE',i+1,'; '.join(str(r['bottom'])+':'+str(len(r['ticks'])) for r in rr))
