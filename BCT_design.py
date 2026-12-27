from pathlib import Path
import re,io,zipfile
import resvg_py
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
root=Path(__file__).resolve().parent
out=root/'BCT';out.mkdir(exist_ok=True)
blue='#103B65';red='#DF3829';ink='#132D40'
company='临东北辰交通技术有限公司'
address='临东市铁西区临东交通信号设备厂'
font={}
def text(x,y,s,h,color=ink,face='msyhbd.ttc',gap=0,maxw=9999):
 if face not in font:
  f=TTFont('C:/Windows/Fonts/'+face,fontNumber=0);font[face]=(f.getGlyphSet(),f.getBestCmap(),f['head'].unitsPerEm)
 gs,cm,em=font[face]
 scale=h/em
 glyphs=[gs[cm[ord(i)]] for i in s]
 width=sum(g.width*scale+gap for g in glyphs)-gap
 pen=SVGPathPen(gs,ntos=lambda n:str(round(n,2)))
 dx=0
 for g in glyphs:
  g.draw(TransformPen(pen,(scale,0,0,-scale,dx,0)))
  dx+=g.width*scale+gap
 return f'<path transform="translate({x} {y}) scale({min(1,maxw/width):.5f} 1)" fill="{color}" d="{pen.getCommands()}"/>'
def rect(x,y,w,h,c,r=0):return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{r}" fill="{c}"/>'
def star(c):return f'<path fill="{c}" d="M22 0L28 18L44 24L28 30L22 48L16 30L0 24L16 18Z"/>'
def emblem(c=blue,a=red):
 return star(a)+f'<path fill="{c}" d="M37 9H80Q104 9 100 32Q98 44 86 50Q98 56 94 73Q89 95 65 95H4L13 45L20 58H30L27 76H66Q74 76 75 68Q76 60 68 60H36L40 42H71Q79 42 80 35Q81 28 73 28H54L59 23L36 15Z"/>'
def letters(c=blue):
 return f'<path fill="{c}" fill-rule="evenodd" transform="translate(16 0) skewX(-10)" d="M0 0H61Q84 0 84 23Q84 38 72 43Q87 48 87 66Q87 90 60 90H0ZM24 19V35H52Q60 35 60 27Q60 19 52 19ZM24 53V71H54Q62 71 62 62Q62 53 54 53ZM179 33H154V29Q154 20 144 20H130Q119 20 119 32V58Q119 70 130 70H144Q154 70 154 60V57H179V64Q179 90 152 90H122Q94 90 94 62V28Q94 0 122 0H152Q179 0 179 26ZM184 0H266V22H237V90H212V22H184Z"/>'
def group(x,y,k,s):return f'<g transform="translate({x} {y}) scale({k})">{s}</g>'
def logo(c=blue,a=red):
 return emblem(c,a)+group(112,10,.94,letters(c))
def lock(c=blue,a=red):
 return logo(c,a)+rect(404,9,2,86,c)+text(436,68,'北辰交通',67,c,gap=4)+text(439,95,'BEICHEN  TRAFFIC',19,c,'arialbd.ttf',5.7)
def svg(w,h,s,label):return f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}"><title>{label}</title>{s}</svg>'
def write(name,w,h,s,label,scale=1):
 data=svg(w,h,s,label)
 (out/(name+'.svg')).write_text(data,encoding='utf8')
 if scale:(out/(name+'.png')).write_bytes(resvg_py.svg_to_bytes(svg_string=data,width=int(w*scale)))
def plate(name,model,serial):
 b='<defs><linearGradient id="steel" x2=".15" y2="1"><stop stop-color="#B0BDC4"/><stop offset=".28" stop-color="#F0F3F3"/><stop offset=".62" stop-color="#CDD6DA"/><stop offset="1" stop-color="#ADBCC4"/></linearGradient></defs>'
 b+=rect(0,0,1000,570,'#758692',19)+rect(3,3,994,564,'url(#steel)',17)
 b+=rect(24,24,952,522,ink,8)+rect(28,28,944,514,'url(#steel)',5)
 for x in [50,950]:
  for y in [50,520]:
   b+=f'<circle cx="{x}" cy="{y}" r="12" fill="#f0f4f6"/><circle cx="{x}" cy="{y-1}" r="11" fill="#657481"/><circle cx="{x}" cy="{y}" r="8" fill="#24333e"/>'
 b+=group(87,54,.64,logo(ink,ink))+text(375,92,'北辰交通',42,gap=6)+text(377,119,'BEICHEN TRAFFIC',18,ink,'arialbd.ttf',2.4)
 b+=text(634,110,name,37,maxw=282)
 b+=rect(84,150,832,4,ink)
 for i,(k,v) in enumerate([('产品型号',model),('出厂编号',serial),('生产日期','2026-12')]):
  y=154+i*68
  b+=rect(84,y,187,68,ink)+text(107,y+45,k,29,'#e0e7e9',gap=8)
  b+=rect(271,y,645,66,'#e8edef')+text(296,y+47,v,44,ink,'consolab.ttf',2)+rect(84,y+66,832,2,ink)+rect(913,y,3,68,ink)
 b+=text(86,423,company,40,gap=4)+text(87,493,'生产地址：'+address,33,ink,'msyh.ttc',1)
 return b
write('BCT',760,144,group(20,18,1,lock()),'北辰交通 BCT',3)
write('symbol',112,112,group(6,6,1,emblem()),'北辰星',5)
write('mono',760,144,group(20,18,1,lock(ink,ink)),'BCT 单色',2)
codes='box:XC48 large_box:XC72 round:JD40 left:FXL through:FXZ right:FXR uturn:FXU ped:RX30 timer:DS90 bike:FJ30 bike_left:FJL screen:XS16 tram:DC3 solar:TY4 ped_button:AN1 pole:LG4 arm_x:HB3 rail_base:TLG rail_signal:TL3 led_pole:LG4E led_arm:HB3E led_tile:DM1 road_stud:DD2 ped_column:RXL vms:QB16 its_camera:JK8 its_flash:BG24 its_dome:QJ6 its_rsu:V2X its_radar:MW7 its_lidar:JG3'
names=dict(re.findall(r'^tile.lds:(\w+).name=LD Signal · (.*)$',(root/'RP/texts/zh_CN.lang').read_text(encoding='utf8'),re.M))
(out/'plates').mkdir(exist_ok=True)
for i,row in enumerate(codes.split(),1):
 k,code=row.split(':');n=names[k].split(' · ')[0]
 n={'box':'交通信号控制机','large_box':'大型信号控制机','solar':'移动式信号灯'}.get(k,n)
 b=plate(n,'BCT-'+code,'BC26-'+f'{i:02}-00168')
 write('plates/'+k,1000,570,b,n+' · '+company+' · 生产地址：'+address,2 if k=='box' else 0)
 if k=='box':sample=b
s=rect(0,0,1400,1040,'#eef1f2')+group(85,95,1.68,lock())+rect(0,345,1400,695,'#112b42')
s+=group(80,433,.88,sample)+group(1010,449,2.15,emblem('#F1F4F5',red))+group(987,713,.92,letters('#F1F4F5'))+text(997,886,'北辰交通',56,'#F1F4F5',gap=9)
write('preview',1400,1040,s,'北辰交通 · 商标与设备铭牌')
