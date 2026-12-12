import fitz,io,math,re
from pathlib import Path
from PIL import Image, ImageDraw,ImageFont
from docx import Document
from docx.shared import Pt,RGBColor
from docx.oxml.ns import qn
from docx.oxml import OxmlElement
from docx.opc.constants import RELATIONSHIP_TYPE as RT
font='/Applications/Microsoft Word.app/Contents/Resources/DFonts/Kaiti.ttf'
ink='#163441'; teal='#006C68'; orange='#BB481D'; honey='#FFAD47'; paper='#F8F4E9'
def image(kind):
    H={'cover':900,'map':610,'hud':500}[kind]
    im=Image.new('RGB',(1400,H),'#D9EEE8');d=ImageDraw.Draw(im)
    def label(x,y,t,s=34,c=ink):d.text((x,y),t,font=ImageFont.truetype(font,s),fill=c,anchor='mm')
    def box(a,b,c,e,col,r=0):d.rounded_rectangle((a,b,c,e),r,fill=col)
    def dot(x,y,r,c):d.ellipse((x-r,y-r,x+r,y+r),fill=c)
    if kind=='map':
        for i in range(3):
            for j in range(2):
                x=30+460*i;y=20+350*j
                box(x,y,x+420,y+213,['#F8DBAC','#F4EABD','#B5D8C6','#B5D8C6','#F8DBAC','#F4EABD'][i+j*3],22)
                for a in range(4):
                    for b in range(2):box(x+13+a*103,y+10+b*106,x+95+a*103,y+89+b*106,'#FFFFFF',10)
                label(x+210,y+61,['石板老街','中环商街','仁安医院','南桥校园','河岸新村','东站广场'][j*3+i],39)
                label(x+210,y+160,['阿禾面馆','云庭大厦','外科楼','图书馆','南门','地面通道'][j*3+i],31,teal)
        box(0,268,1400,335,'#6CB6BF')
        for x in [470,930]:box(x-17,230,x+17,380,ink)
        label(700,302,'榆　河',30,'white')
        d.line([(240,210),(240,248),(700,248),(700,210)],orange,10)
        for x in [240,700]:dot(x,210,13,orange)
    elif kind=='cover':
        box(0,0,1400,H,ink)
        dot(1015,312,226,honey)
        for i in range(17):
            x=i*86; y=335+(i*173)%237
            box(x,y,x+80,700,'#38646A')
            for n in range(3):
                for m in range(3):box(x+9+n*23,y+14+m*31,x+21+n*23,y+29+m*31,'#AAC7B8')
        box(0,640,1400,900,'#092630')
        label(330,195,'32:00',146,'#B1D1C4');d.line((100,196,545,196),honey,9)
        label(1005,216,'30:00',126,ink)
        for x in [555,933]:
            dot(x,718,108,ink);dot(x,718,78,'#92B7AD');dot(x,718,49,'#092630')
        d.line([(777,697),(918,697),(849,465),(799,450)],honey,27)
        box(470,590,810,697,teal,48);box(443,465,618,590,honey,12);box(443,494,618,506,ink)
        d.polygon([(615,560),(662,375),(755,398),(740,571)], fill='#1CA798')
        dot(714,341,60,'#F6CEA0');d.pieslice((640,262,782,403),170,365,honey);box(695,321,803,339,honey,8)
        d.line([(697,429),(760,481),(839,450)],'#99DCC2',31)
        d.line([(710,550),(805,578),(765,678)],'#446D80',46)
        for i in range(3):box(58+72*i,642+i*40,371,649+i*40,honey)
    else:
        d.polygon([(0,H),(575,205),(825,205),(1400,H)],fill='#738889')
        for i in range(4):
            x=420+i*162; y=75+(i*61)%90
            box(x,y,x+143,242,'#C4AA87');box(x,185,x+143,207,teal);box(x+44,208,x+96,242,ink)
        box(494,52,906,121,ink,20);label(700,87,'前方右转 · 云庭东门',33,'white')
        d.line([(675,460),(675,302),(893,302)],honey,18)
        d.polygon([(882,270),(955,302),(882,334)],fill=honey)
        box(15,15,368,310,paper,24)
        for x in [39,199]:
            for y in [39,181]:box(x,y,x+141,y+104,'#C5D9C9',10)
        d.line([(110,265),(110,161),(266,161),(266,90)],teal,12)
        dot(266,90,19,orange);dot(110,265,17,ink)
        box(1008,15,1382,258,paper,22)
        for i,(a,b) in enumerate([('甲　云庭 402','剩 23 秒'),('乙　修车铺','剩 29 秒')]):
            label(1195,55+i*117,a,36);label(1195,103+i*117,b,35,orange)
        d.line([(250,392),(570,462),(825,462),(1150,392)],ink,38)
        for x in [240,1160]:box(x-110,355,x+110,426,teal,35)
        box(545,400,855,495,ink,24);label(700,450,'12 公里／时',35,'white')
    buf=io.BytesIO();im.save(buf,'PNG');return buf.getvalue(),H*493/1400
pdf=fitz.open();word=Document();sec=word.sections[0]
sec.page_width=Pt(595);sec.page_height=Pt(842);sec.left_margin=sec.right_margin=Pt(51);sec.top_margin=sec.bottom_margin=Pt(55)
ft=fitz.Font(fontfile=font)
def color(h):return tuple(v/255 for v in bytes.fromhex(h[1:]))
def wr(p,t,s,c):
    r=p.add_run(t);r.font.name='KaiTi';r._element.rPr.rFonts.set(qn('w:eastAsia'),'楷体');r.font.size=Pt(s);r.font.color.rgb=RGBColor.from_string(c[1:]);return r
wr(sec.header.paragraphs[0],'IB 中文 A     /     新闻特稿     ·     城市配送模拟                                  设计提案   0.1',10,teal)
fp=sec.footer.paragraphs[0];wr(fp,'消失的两分钟     /     小组审阅稿                                          ',10,teal)
field=OxmlElement('w:fldSimple');field.set(qn('w:instr'),'PAGE');fp._p.append(field)
def put(x,y,t,s,c):
    page.insert_text((x,y),t,fontname='kai',fontsize=s,color=color(c))
pages=Path('proposal.txt').read_text().strip().split('#')[1:]
for n,raw in enumerate(pages,1):
    page=pdf.new_page(width=595,height=842);page.insert_font(fontname='kai',fontfile=font)
    put(51,34,'IB 中文 A    /    新闻特稿    ·    城市配送模拟',10,teal);put(454,34,'设计提案  0.1',10,teal)
    page.draw_line((51,46),(544,46),color=color(teal),width=.75)
    put(51,814,'消失的两分钟   /   小组审阅稿',10,teal);put(488,814,f'{n:02} / 17',10,teal)
    def layout(size):
        blocks=[]
        for a in ('#'+raw.strip()).splitlines():
            k=a[0]
            if k=='@':
                data,h=image(a[1:]);blocks.append((k,data,h+13,0,0,None));continue
            if k in '#!>~':a=a[1:]
            url=None
            if k=='~':a,url=a.split('|')
            s,c={'#':(36 if n==1 else 22,ink),'!':(size+2,teal),'>':(size+1,orange),'~':(size,teal)}.get(k,(size,ink))
            lines=['']
            for ch in a:
                if ft.text_length(lines[-1]+ch,fontsize=s)> (451 if k=='>' else 475) and ch not in '。，；！：、”）？':lines.append('')
                lines[-1]+=ch
            h=len(lines)*s*1.43+({'#':18,'!':11,'>':25,'~':5}.get(k,8))
            blocks.append((k,lines,h,s,c,url))
        return blocks
    size=13 if n!=17 else 11.6
    while True:
        blocks=layout(size);total=sum(z[2] for z in blocks)
        if total<728:break
        size-=.2
    print(n,round(size,1),round(total))
    y=61
    for k,lines,h,s,c,url in blocks:
        p=word.add_paragraph();pf=p.paragraph_format
        pf.space_after=Pt(5);pf.space_before=Pt(0)
        if k=='#' and n>1:pf.page_break_before=True
        if k=='@':
            page.insert_image((51,y,544,y+h-13),stream=lines)
            p.add_run().add_picture(io.BytesIO(lines),width=Pt(486));y+=h;continue
        x=51;start=y+s
        if k=='>':
            page.draw_rect((51,y,544,y+h-8),fill=color(paper),color=None);x+=12;start+=7
            pf.left_indent=Pt(10)
        if k=='!':start+=3;pf.space_before=Pt(3)
        for j,t in enumerate(lines):put(x,start+j*s*1.43,t,s,c)
        pf.line_spacing=Pt(s*1.39);r=wr(p,''.join(lines),s*.97,c)
        if url:
            page.insert_link(dict(kind=fitz.LINK_URI,from_=None,uri=url,**{'from':fitz.Rect(x,y,544,y+h)}))
            link=OxmlElement('w:hyperlink');link.set(qn('r:id'),p.part.relate_to(url,RT.HYPERLINK,is_external=True));link.append(r._r);p._p.append(link)
        y+=h
pdf.set_metadata({'title':'消失的两分钟｜游戏设计提案','subject':'IB 中文 A · 新闻特稿'})
pdf.subset_fonts();pdf.save('消失的两分钟-游戏设计提案.pdf',garbage=4,deflate=True)
word.save('消失的两分钟-游戏设计提案.docx')
