from pathlib import Path
import re,sys
d=Path(sys.argv[1])
for tag,order in [('configPerf','FSSF'),('configPerfB','SFFS')]:
 s=(d/(tag+'.log')).read_text(errors='replace')
 assert 'LAB DONE perf' in s and 'ERROR]' not in s and 'Quit correctly' in s
 samples=[list(map(float,l.split(','))) for l in (d/(tag+'.csv')).read_text().splitlines()]
 for i,label in enumerate(order):
  start=int(re.search('PERF begin '+str(i)+r' (\d+)',s)[1])/1000
  end,changes,boxes,q=map(int,re.search('PERF end '+str(i)+r' (\d+) (\d+) (\d+) (\d+)',s).groups())
  assert boxes==50 and q==0
  a=[row for row in samples if start<=row[0]<=end/1000]
  cores=(a[-1][1]-a[0][1])/(a[-1][0]-a[0][0])
  print(tag,i,label,round(cores,3),round(max(x[2] for x in a)/1048576,2),round(max(x[3] for x in a)/1048576,2),changes)
  if tag.endswith('B') and label=='S':assert not changes
