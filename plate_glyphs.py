# Source figures: GB 5768.2-2022, PDF pages 60,62–64.
# python plate_glyphs.py /path/to/lane-standard.pdf
import sys,io,pymupdf
from pathlib import Path
from PIL import Image
doc=pymupdf.open(sys.argv[1])
page=Image.new('P',(2048,2048))
page.putpalette([0,0,0,255,255,255,255,0,0])
def stamp(i,t):
 page.paste(t,(128*(i%16),128*(i//16)))
for i,x in enumerate([3484,3485,3483,3487,3486,3488,3489,3516,3517,3518,3519,3543,3544,3531,3541,3529,3530]):
 im=Image.open(io.BytesIO(doc.extract_image(x)['image'])).convert('RGB').getchannel('R')
 w,h=im.size
 im=im.crop((round(.115*w),round(.04*h),round(.885*w),round(.96*h))).point(lambda x:255 if x>=148 else 0)
 im=im.crop(im.getbbox())
 for k,ratio in enumerate([.2,.28,.4,.56,.8,1.12,1.6,2.24,3.2,4.48]):
  r=ratio*(.65 if i==1 else 1)
  w,h=round(128*min(1,r)),round(128*min(1,1/r))
  tile=Image.new('L',(128,128))
  tile.paste(im.resize((w,h),Image.Resampling.LANCZOS).point(lambda x:1 if x>=110 else 0),((128-w)//2,(128-h)//2))
  stamp(i*10+k,tile)
for w in range(1,12):
 tile=Image.new('L',(128,128))
 for y in [0,53,106]:tile.paste(1,((128-w)//2,y,(128-w)//2+w,y+22))
 stamp(169+w,tile)
# Red barred ring, transparent centre. Use a dedicated red palette entry for DebugText.
from PIL import ImageDraw
tile=Image.new('L',(128,128))
pen=ImageDraw.Draw(tile)
pen.ellipse((0,0,127,127),outline=2,width=14)
pen.rectangle((7,57,120,70),fill=2)
stamp(181,tile)
page.save(Path(__file__).parent/'RP/font/glyph_EC.png',bits=2,transparency=0,optimize=True)
