"""Offline face pruning. Never use a dynamic lens or another bone as an occluder."""
def prune(model):
 for bone in model['bones']:
  cubes=bone['cubes']
  solids=[]
  for c in cubes:
   if len(c['uv'])!=6 or 'rotation' in c:continue
   lo=c['origin']
   hi=[round(a+b,6) for a,b in zip(lo,c['size'])]
   solids.append((c,lo,hi))
  for c,lo,hi in solids:
   for axis,minus,plus in [(1,'down','up'),(2,'north','south')]:
    for other,a,b in solids:
     if c is other:continue
     if any(a[i]>lo[i]+1e-7 or b[i]<hi[i]-1e-7 for i in range(3) if i!=axis):continue
     if a[axis]<lo[axis]-1e-7 and b[axis]>=lo[axis]-1e-7:c['uv'].pop(minus,None)
     if a[axis]<=hi[axis]+1e-7 and b[axis]>hi[axis]+1e-7:c['uv'].pop(plus,None)
  assert all(c['uv'] for c in cubes)

# Horizontal top plus four progressively shorter steps on either side.
# The rear edge of each piece is seated in the housing.
def visor(add,y,solar=False):
 top,steps=((1.78,2.01,.18,3.68),[
  (1.17,1.81,.60,.36,3.54),(1.61,1.39,.36,.55,3.16),
  (1.88,.79,.26,.75,2.52),(1.98,-.11,.205,1.23,1.64)
 ]) if solar else ((1.96,2.36,.19,6.20),[
  (1.325,2.115,.74,.405,6.04),(1.865,1.61,.42,.68,5.46),
  (2.245,.906,.37,.84,4.38),(2.37,-.218,.24,1.55,2.87)
 ])
 w,dy,h,length=top
 add(0,y+dy,w,h,length,1)
 for sign in (-1,1):
  for i,(x,dy,w,h,length) in enumerate(steps):
   add(sign*x,y+dy,w,h,length,int(i<2))
