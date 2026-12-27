from PIL import Image
from pathlib import Path
def draw():
 p=Image.new('RGB',(1100,642),'#e7edef')
 for k,coords,pos,n in [('cabinet',(83,168,165,254),(32,36),6),('cabinet',(26,21,76,38),(570,36),10),('its',(0,44,18,54),(570,248),13),('its',(40,24,64,40),(830,248),10),('rail',(162,139,238,175),(570,426),5)]:
  a=Image.open('RP/textures/blocks/ld_'+k+'.png').crop(coords).convert('RGB')
  p.paste(a.resize((a.width*n,a.height*n),Image.Resampling.NEAREST),pos)
 p.save('BCT/pixels.png')
draw()
