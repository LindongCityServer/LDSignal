"""Small and large outdoor controllers, indexed metalwork and door decals."""
from PIL import Image,ImageDraw,ImageFont
def cabinet_texture(root):
 colors=['202932','36404a','525f69','66737c','76838d','88949c','98a3aa','a7b1b6','b9c0c3','c7ccce','182126','d6a635','993d38','49ac82','6093ac','24435a']
 a=Image.new('P',(256,256),4)
 a.putpalette(bytes.fromhex(''.join(colors)))
 d=ImageDraw.Draw(a)
 d.fontmode='1'
 def r(x,y,w,h,c):d.rectangle((x,y,x+w-1,y+h-1),fill=c)
 def frame(x,y,w,h,base,hi,lo):
  r(x,y,w,h,lo);r(x,y,w-1,h-1,hi);r(x+1,y+1,w-2,h-2,base)
 def screws(x,y,w,h):
  for i in [x+2,x+w-5]:
   for j in [y+2,y+h-5]:
    r(i,j,3,3,3);r(i,j,2,2,8)
 def slats(x,y,w,n):
  for j in range(n):
   Y=y+j*5
   r(x,Y,w,4,4);r(x+1,Y+2,w-2,2,1);r(x+2,Y+2,w-4,1,0)
   r(x+1,Y,w-2,1,8);r(x+1,Y+1,w-2,1,6)
 def warning(x,y):
  for s,c in [(12,1),(10,11)]:
   d.polygon([(x,y-s),(x-s,y+s-2),(x+s,y+s-2)],fill=c)
  d.polygon([(x+1,y-6),(x-4,y+2),(x,y+2),(x-2,y+7),(x+4,y-1),(x,y-1)],fill=0)
 def plaque(x,y,model):
  frame(x,y,50,17,0,3,8)
  r(x+2,y+2,46,13,15)
  d.text((x+5,y+2),'LD '+model,font=ImageFont.truetype('C:/Windows/Fonts/consolab.ttf',12),fill=9)
  r(x+44,y+4,2,9,14)
 for big,x,w in [(False,4,94),(True,105,146)]:
  y=4;W=w//2 if big else w
  for k in range(2 if big else 1):
   X=x+W*k
   frame(X,y,W,144,5,7,2)
   frame(X+2,y+2,W-4,140,6,8,4)
   for j in range(5):r(X+4,y+4+j,W-8,1,4 if j<2 else 5)
   cx=X+W//2
   if k==0:
    plaque(cx-25,y+17,'72' if big else '48')
    frame(cx-21,y+40,42,14,2,4,8)
    r(cx-19,y+42,38,10,1)
    for i,col in enumerate([12,11,13]):
     q=cx-12+i*12
     r(q-4,y+43,8,8,10);r(q-2,y+44,5,5,col);r(q-1,y+44,2,1,9)
   else:
    frame(cx-21,y+18,42,35,5,3,8)
    frame(cx-19,y+20,38,31,6,7,4)
    r(cx+12,y+33,4,6,1)
    r(cx-13,y+28,18,2,4);r(cx-13,y+33,12,2,4)
   if not big or k:warning(cx,y+76)
   else:
    frame(cx-15,y+68,30,14,7,4,8)
    for j in range(3):r(cx-12,y+71+j*3,[23,18,12][j],1,3)
   slats(cx-(W-22)//2,y+100,W-22,6)
   for j in [18,103]:
    u=X+1 if k==0 else X+W-5
    frame(u,y+j,4,17,3,7,2);r(u,y+j+7,4,2,1)
   for i in range(2):r(X+8+i*(W-18),y+135,2,2,3)
 # Side panel and protected vents.
 frame(4,154,72,92,5,6,3)
 slats(13,163,54,4);slats(13,218,54,4);screws(4,154,72,92)
 for i in range(16):r(84+i*10,155,10,10,i)
 a.save(root/'RP/textures/blocks/ld_cabinet.png',bits=4)

def cabinet_model(kind,bones,cube):
 big=kind=='large_box'
 w,d=(16,13) if big else (11.8,9.6)
 def part(x,y,z,width,height,depth,index):
  cube(x,y,z,width,height,depth,index)
  c=bones['body'][-1]
  for uv in c['uv'].values():uv['uv']=[88+10*index,159]
  return c
 body=part(0,8,d*-.5+.65,w-.8,14.65,d-1.3,4)
 for face in ('east','west','south'):body['uv'][face]=dict(uv=[4,154],uv_size=[72,92])
 # Recessed seam, folded drip cap and raised plinth.
 part(0,15.21,-d/2+.12,w-.22,.3,d-.24,2)
 part(0,15.58,-d/2,w,.49,d,5)
 part(0,15.91,-d/2+.16,w-.32,.18,d-.32,6)
 part(0,.44,-d/2+.22,w-.44,.88,d-.44,1)
 part(0,1,-d/2+.32,w-.64,.27,d-.64,3)
 front=-d/2+.36
 part(0,8.15,front+.14,w-.86,14,.24,0)
 door=part(0,8.15,front,w-1.06,13.83,.2,4)
 door['uv']['north']=dict(uv=[105 if big else 4,4],uv_size=[146 if big else 94,144])
 if big:part(0,8.15,front-.05,.1,13.65,.07,0)
 for x in ([-.81,.81] if big else [3.91]):
  part(x,8.02,front-.12,.8,3.16,.16,2)
  part(x,8.02,front-.19,.64,2.95,.13,0)
  part(x,8.25,front-.31,.32,1.91,.18,4)
  part(x,8.35,front-.34,.17,1.57,.05,6)
  part(x,6.99,front-.25,.26,.26,.12,8)
 return w,16,d

