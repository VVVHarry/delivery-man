"""Build the Xuhui scenery. Run after import_xuhui.py with a Shanghai .pbf and
the two WGS84 Overture GeoParquet clips (building, place). See DATA.md.
Dependencies: shapely >=2, pyarrow, pyosmium, pypinyin. No runtime requests."""
import collections
import html
import json
import math
import re
import sys
from pathlib import Path

import osmium
import pyarrow.parquet as pq
import shapely as sh
from shapely.affinity import affine_transform
from pypinyin import lazy_pinyin

root=Path('src/world')
base=json.loads((root/'xuhui.json').read_text())
lon,lat=base['origin']
def xy(x,y):
    return round((x-lon)*95299),round((lat-y)*110877)
def clean(s):
    return re.sub(r'[<>&"\\{}$`]', '',html.unescape(s or '')).strip()[:52]
def parts(g):
    if g.geom_type in ('GeometryCollection','MultiLineString','MultiPolygon'):
        for child in g.geoms:yield from parts(child)
    else: yield g
def coords(ring):
    result=[]
    for x,y in ring.coords:
        p=[round(x),round(y)]
        if not result or result[-1]!=p:result.append(p)
    return result

district=sh.make_valid(sh.Polygon(base['boundary']))
sh.prepare(district)
near=district.buffer(230)
lines=[sh.LineString((base['nodes'][a],base['nodes'][b])) for a,b,_,_ in base['roads']]
roads=sh.STRtree(lines)
widths=[(4.54,7.55,10.86)[g] for a,b,n,g in base['roads']]
businesses=[]
seen=collections.defaultdict(list)
def site(x,z,name,cat):
    name=clean(name)
    if not name or len(name)<2 or len(name)>39 or not cat:return
    if not district.contains(sh.Point(x,z)):return
    key=re.sub(r'[\s·（）()]','',name.lower())
    if any(math.hypot(x-px,z-pz)<55 for px,pz in seen[key]):return
    seen[key].append((x,z))
    code=0
    for k,terms in enumerate(['restaurant|food|eatery|cuisine|deli|pizz|dining|noodle|ramen|bakery|sushi','cafe|coffee|beverage|tea_shop|ice_cream|bubble_tea','convenience|supermarket|marketplace|grocery','department|mall|shopping_center','hospital|clinic|doctor|pharmacy','hotel|hostel|accommodation','bank|finance|exchange','school|university|college|library|kindergarten','cinema|theatre|museum|gallery|temple|church','bar|pub|nightclub','fashion|apparel|clothes|shoes|jewelry','hair|beauty|spa'],1):
        if re.search(terms,cat):code=k;break
    businesses.append([x,z,name,code])

elevated=[]
water=[]
highways={'沪闵高架路':10,'内环高架路':14,'中环路':11,'虹梅高架路':15,'延安高架路':13,'南北高架路':12,'虹梅南路':10,'外环高速':13}
for obj in osmium.FileProcessor(sys.argv[1]).with_locations():
    if not(obj.is_node() or obj.is_way()):continue
    tag=obj.tags
    if obj.is_way() and obj.id in (64378279,71118313,71118319):
        channel=sh.make_valid(sh.Polygon([xy(n.lon,n.lat) for n in obj.nodes]))
        for poly in parts(channel.intersection(sh.box(1600,-5900,5000,6900))):
            if poly.geom_type=='Polygon':water.append(coords(poly.simplify(5).exterior)[:-1])
    name=tag.get('name:zh') or tag.get('name')
    if not name: continue
    p=obj.nodes[0] if obj.is_way() else obj
    if not(121.32<p.lon<121.55 and 31.04<p.lat<31.29):continue
    if obj.is_way() and name in highways and tag.get('highway') and tag.get('bridge')=='yes':
        path=sh.LineString([xy(n.lon,n.lat) for n in obj.nodes])
        for part in parts(path.intersection(near)):
            if part.geom_type!='LineString' or part.length<8:continue
            lanes=int(re.sub(r'\D','',tag.get('lanes','')[:1]) or 2)
            elevated.append([name,highways[name],min(13,lanes*3.43+1.37),coords(part.simplify(.95))])
    cat=tag.get('shop') or tag.get('amenity') or tag.get('office') or tag.get('tourism')
    if cat and cat not in ['parking','parking_entrance','waste_basket','toilets','bicycle_parking','bench','recycling']:
        x,z=xy(p.lon,p.lat)
        if obj.is_way():x,z=map(round,sh.LineString([xy(n.lon,n.lat) for n in obj.nodes]).centroid.coords[0])
        site(x,z,name,cat)

for r in pq.read_table(sys.argv[3]).to_pylist():
    b=r['bbox']
    site(*xy((b['xmin']+b['xmax'])/2,(b['ymin']+b['ymax'])/2),
         (r['names']or{}).get('primary'),r['basic_category'])
# Map multi-storey POI clusters to frontages. The unshifted position is
# retained so an interior shopping-centre location can also be searched.
for item in businesses:
    p=sh.Point(item[:2])
    i=int(roads.nearest(p));s=lines[i];t=s.project(p)
    a,b=s.coords
    side=1 if (b[0]-a[0])*(p.y-a[1])>(b[1]-a[1])*(p.x-a[0]) else -1
    item.extend([i,round(t),side])

# Reserve a real curb, walkway and junction apron before extruding walls.
clear=[l.buffer(w+4.94,quad_segs=4) for l,w in zip(lines,widths)]
clear.extend(sh.LineString(p).buffer(w/2+1.48) for n,h,w,p in elevated)
reserved=sh.STRtree(clear)
known={'港汇恒隆广场2座':230,'Grand Gateway':230,'美罗城':46,'上海六百':34,'东方商厦':50,
       '汇金百货':51,'上海体育馆':32,'徐家汇圣依纳爵主教座堂':24,'上海图书馆 & 上海科学技术情报研究所':103,
       '上海南站':36,'港汇恒隆广场服务式公寓':134,'建汇大厦':109,'飞雕国际大厦':117}
records=[]
reported=0
for row in pq.read_table(sys.argv[2]).to_pylist():
    geom=affine_transform(sh.from_wkb(row['geometry']),[95299,0,0,-110877,-95299*lon,110877*lat])
    if geom.area<39 or not district.contains(geom.centroid):continue
    if row['class'] in ('roof','greenhouse','shed'):continue
    name=clean((row['names'] or {}).get('primary'))
    actual=row['height'] or (row['num_floors'] or 0)*3.21
    tall=actual or known.get(name)
    center=geom.centroid
    x,z=round(center.x),round(center.y)
    dice=abs(x*269+z*377+round(geom.area))
    central=math.hypot(x-580,z+3715)<775
    if not tall:
        if geom.area<114:tall=4+dice%5
        elif re.search('大厦|中心|广场|国际|酒店|办公',name):tall=48+dice%52
        elif row['class']=='apartments' or '公寓' in name:tall=18+int(dice%6==0)*38
        elif central and geom.area>740:tall=39+dice%33
        elif geom.area>1750:tall=21+dice%16
        elif z<-4100:tall=9+dice%8
        elif geom.area>390 and dice%5==0:tall=37+dice%36
        else:tall=12+dice%12
    candidates=reserved.query(geom,predicate='intersects')
    if len(candidates):geom=sh.difference(sh.make_valid(geom),sh.union_all([clear[i] for i in candidates]))
    kept=False
    for poly in parts(geom):
        if poly.geom_type!='Polygon' or poly.area<38:continue
        simp=poly.simplify(1.12)
        pts=coords(simp.exterior)[:-1]
        if len(pts)<3:continue
        shape=sh.Polygon(pts)
        if not shape.is_valid or shape.area<36 or shape.minimum_clearance<.16:continue
        if actual:reported+=1
        records.append([min(320,max(3,round(tall))),name if not kept else '',int(bool(actual)),[v for p in pts for v in p]])
        kept=True

def roman(road):
    s=re.sub(r'(大道|街道|大街|路|街|巷|弄)$','',road)
    suffix=' AVE' if road.endswith('大道') else ' ST' if road.endswith('街') else ' RD' if road.endswith('路') else ' LN'
    return ''.join(lazy_pinyin(s)).upper()+suffix
data={'source':'OpenStreetMap / Geofabrik 2026-12-11 + Overture Maps 2026-11-18.0. See DATA.md.',
      'buildings':records,'businesses':businesses,'elevated':elevated,'water':water,
      'signs':{r[2]:roman(r[2]) for r in base['roads']}}
print('Building volumes',len(records),'height or levels',reported, 'places',len(businesses),'flyovers',collections.Counter(e[0] for e in elevated))
print('Landmarks',[(b[1],b[0]) for b in records if b[1] in known])
Path('src/world/metropolis.json').write_text(json.dumps(data,ensure_ascii=False,separators=(',',':')))
