"""Run python check_walk.py <lab170 path> gateA gateB against raw BDS traces."""
from pathlib import Path
import sys,json,statistics,math
def check(d,name):
 log=(d/(name+'.log')).read_text(encoding='utf8',errors='replace')
 assert 'ERROR]' not in log and 'LAB DONE run' in log and 'Quit correctly' in log
 events=[line.split('LAB press ')[1].split() for line in log.splitlines() if 'LAB press ' in line]
 assert [int(n) for n,t,r in events if r=='true']==[180,207,370,498,560,609]
 rows=[r for l in log.splitlines() if 'LAB data ' in l for r in json.loads(l.split('LAB data ')[1])]
 assert len(rows)==900
 def vehicle(n):
  return 'G' if n in [1,321] else 'Y' if n==320 else '-' if 322<=n<=324 else 'R'
 def walk(n):return '-RGG'[n]
 def expected(second,t,legacy):
  if second<9:return ('-' if second>=6 and t%20>=10 else 'G')+'R'
  if second<12:return 'YR'
  if not legacy and 14<=second<20:return 'R'+('-' if second>=17 and t%20>=10 else 'G')
  return 'RR'
 # Old traces intentionally retain the original estimate; gateC exposes its error.
 spawn=[int(line.split('LAB spawn ')[1]) for line in log.splitlines() if 'LAB spawn ' in line]
 if spawn:
  assert len(spawn)==2
  start=((min(spawn)+19)//20)*20+40
  print('observed spawn',min(spawn),'expected drive tick',start)
 else:start=rows[0][1]+34
 bad=[]
 for i,(n,t,dt,c,c2,w,w2,x,y,u,v) in enumerate(rows):
  assert n==i+1 and t==rows[0][1]+i
  assert c==c2 and w==w2 and not(vehicle(c) in ('G','Y') and walk(w)=='G')
  if n>=850:assert c==321 and w==1
  # Both observers leave at 650. Sleep/re-entry checked separately.
  if not 6<=n<650:continue
  car='R' if t<start else 'G' if n<275 or n>=535 else 'Y' if n<335 else 'R'
  if n in range(225,275) or n>=645:
   if t%20>=10:car='-'
  ped='R' if not 375<=n<495 else '-' if n>=435 and t%20>=10 else 'G'
  want=[car+ped,expected(t//20%22,t,False),expected(t//20%25,t,True)]
  actual=[vehicle(c)+walk(w),vehicle(x)+walk(y),vehicle(u)+walk(v)]
  if actual!=want:bad.append((n,t,want,actual))
 print(name,'mismatches',len(bad),bad[:6])
 dt=sorted(r[2] for r in rows[1:])
 cpu=[list(map(float,l.split(','))) for l in (d/(name+'.csv')).read_text().splitlines()]
 print('callback interval median/p95/max ms',statistics.median(dt),dt[math.ceil(.95*len(dt))-1],dt[-1],
       'whole process CPU cores since launch',round(cpu[-1][1]/cpu[-1][0],3),'peak private/RSS MiB',*[round(max(r[j] for r in cpu)/1048576,1) for j in (2,3)])
 assert not bad
for tag in sys.argv[2:]:check(Path(sys.argv[1]),tag)
