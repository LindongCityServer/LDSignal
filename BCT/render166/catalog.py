from render import *
import csv,pymupdf as fitz
groups=[
 ('控制与交互','box large_box ped_button'),
 ('道路信号','round left through right uturn bike bike_left ped ped_base ped_column solar'),
 ('信息显示','timer screen vms'),
 ('轨道交通','tram rail_signal rail_base'),
 ('路侧感知与通信','its_camera its_dome its_flash its_lidar its_radar its_rsu'),
 ('支撑与道面','pole arm_x led_pole led_arm led_tile road_stud etc_bend vms_truss vms_leg')]
tips=dict(re.findall(r'\| `lds:(\w+)` \| (.+?) \|',(root/'README.md').read_text('utf8')))
assert set(tips)==set(keys)
doc=fitz.open()
toc=[]
def page(path,label,level=1,key=None):
 img=Image.open(path)
 pg=doc.new_page(width=img.width/2,height=img.height/2+(36 if key else 0))
 pg.insert_image(fitz.Rect(0,0,img.width/2,img.height/2),filename=str(path))
 if key:
  y=img.height/2
  pg.draw_rect((0,y,pg.rect.width,y+36),fill=(.92,.95,.97),color=None)
  pg.insert_text((24,y+22),'lds:'+key,fontsize=10,fontname='cour',color=(.08,.2,.29))
  msg=names[key].split(' · ')[0]+'   '+tips[key]
  assert len(msg)<72
  pg.insert_font(fontname='catalogcn',fontbuffer=fitz.Font('china-s').buffer)
  pg.insert_text((139,y+22),msg,fontsize=min(10,615/len(msg)),fontname='catalogcn',color=(.08,.2,.29))
 toc.append([level,label,len(doc)])
page('gantries.png','龙门架拼接示例')
page('mount.png','小型控制箱挂装')
entries=[]
md=['# 北辰交通 XC-01 产品目录 · LD Signal 1.8.23','','[下载完整 PDF 图册 · 35 款产品](BCT/render166/LDSignal-35.pdf)','','临东北辰交通技术有限公司  ｜  临东市铁西区临东交通信号设备厂','','全系列统一为 XC-01，按用途分类，按名称和方块 ID 查找。游戏沿用原方块 ID 和原创造栏分组。','','## 两种龙门架的搭建方法','','![正背面示例](BCT/render166/gantries.png)','','**ETC 专用**　两根普通竖杆各叠 5 格，柱中心相距 6 格。两柱顶各放一个斜肩，放置时分别朝向跨中。两肩间沿跨度补 5 格普通横臂。在中间 3 格横臂的迎车面贴 3 块拼接屏。点开屏幕，填入「ETC 专用」，关闭滚动。示例共 20 块，仅作引导显示。','','**大型情报板**　两根格构立柱各叠 5 格，柱中心相距 12 格。在柱顶沿跨度铺 13 格桁架，含柱顶，再向上叠一行，形成 13 × 2 的背架。首块从上面放时沿跨度看，后续点击桁架端面续接。向上叠时同样沿跨度看。正面左右各留两格，贴 9 × 2 块拼接屏。先贴首块，再顺着屏边拼完矩形，最后编辑一次字幕。示例共 54 块。既有普通竖杆无需拆除，换成格构立柱可得到加宽的承托板。','','**改宽度**　两款均可沿横向增加中间段。桁架可叠层。单块屏幕的背支座插入中弦，屏文字仍用原来的 DebugText。无车辆检测或扣费逻辑。','','## 小型控制箱挂装','','手持 XC-01 小型控制箱，点击普通竖杆、LED 竖杆或格构立柱的侧面。柜门朝外。点击顶面仍为落地安装。移除支撑不会自动拆箱，移位请先拆箱。','','![小型控制箱挂装](BCT/render166/mount.png)','','## 系列目录','']
for i,(label,line) in enumerate(groups,1):
 md+=['### %02d　%s'%(i,label),'','|系列|产品名称|方块 ID|图册页|','|---|---|---|---:|']
 for j,v in enumerate(line.split()):
  k,m=v,'XC-01'
  f='%02d_%s.png'%(keys.index(k)+1,k)
  name=names[k].split(' · ')[0]
  if not j:toc.append([1,label,len(doc)+1])
  page(f,m+'  '+name,2,k)
  entries.append([label,m,names[k],'lds:'+k,len(doc)])
  md.append('|'+m+'|['+names[k]+'](BCT/render166/'+f+')|`lds:'+k+'`|'+str(len(doc))+'|')
 md.append('')
assert len(entries)==len(keys)==len(set(r[3] for r in entries))==35
assert {e[1] for e in entries}=={"XC-01"}
assert set(e[3] for e in entries)==set(get(bp,'item_catalog/crafting_item_catalog.json')['minecraft:crafting_items_catalog']['categories'][0]['groups'][0]['items'])
(root/'产品目录.md').write_text('\n'.join(md),encoding='utf8')
with open('catalog.csv','w',encoding='utf-8-sig',newline='') as f:
 w=csv.writer(f);w.writerow(['用途分类','产品系列','产品名称','方块 ID','PDF 页码']);w.writerows(entries)
doc.set_toc(toc)
doc.set_metadata({'title':'北辰交通 XC-01 产品目录 · LD Signal 1.8.23','author':'临东北辰交通技术有限公司'})
doc.subset_fonts()
doc.save('LDSignal-35.pdf',deflate=True,garbage=4)
assert len(fitz.open('LDSignal-35.pdf'))==37
print('6 families, 35 unique items, 37 pages')
