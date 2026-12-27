from assembly import *
page=Image.new('RGB',(1450,1176),'white')
ImageDraw.Draw(page).rectangle((0,0,1449,88),fill=navy)
txt(page,(34,43),'大屏龙门架    /    梁柱连接',32,'white')
txt(page,(1415,43),'LD SIGNAL     1.6.5   →   1.6.6',22,'white',True,'rm')
for i in range(2):
 x=30+i*710
 txt(page,(x,133),['原版   /   单杆承托','新版   /   格构柱与双弦底梁'][i],25)
 for j in range(2):
  im=assembly(True,False,False,not i,j==1)
  if not j:im=im.resize((680,382),Image.Resampling.LANCZOS)
  panel=compose(bg(*im.size),im)
  page.paste(panel,(x,168 if not j else 570))
txt(page,(32,1141),'同一仰视角度，隐藏屏幕以展示连接细节。下排为左端柱顶特写。',20,muted,False)
page.save('compare.png')
page.resize((920,746),Image.Resampling.LANCZOS).save('pair.png')
