"""Build the offline riding network from Geofabrik's Shanghai OSM extract.

python3 -m pip install osmium shapely networkx
python3 scripts/import_xuhui.py shanghai.osm.pbf
The output is derived OSM data, ODbL 1.0, not a street-level navigation product.
"""
import json
import math
import sys
from pathlib import Path

import networkx as nx
import osmium
from shapely.geometry import LineString, Point
from shapely import STRtree
from shapely.ops import polygonize, unary_union

source = sys.argv[1]
origin = (121.429, 31.162)

def xy(loc):
    return (round((loc.lon-origin[0])*95299), round((origin[1]-loc.lat)*110877))

members = next({m.ref for m in rel.members if m.role == 'outer' and m.type == 'w'}
               for rel in osmium.FileProcessor(source, osmium.osm.RELATION) if rel.id == 1278188)
boundary, streets, parks, pois = [], [], [], []
classes = {'primary':2, 'secondary':2, 'tertiary':1, 'residential':0, 'unclassified':0,
           'living_street':0, 'pedestrian':0}
for obj in osmium.FileProcessor(source).with_locations():
    if obj.is_node():
        if obj.tags.get('amenity') in ('cafe','fast_food','restaurant') or obj.tags.get('shop')=='bakery':
            name=obj.tags.get('name:zh') or obj.tags.get('name')
            if name and 1<len(name)<12 and any('\u4e00'<=c<='\u9fff' for c in name):
                pois.append([*xy(obj),name])
        continue
    if not obj.is_way():continue
    if obj.id in members:
        boundary.append(LineString([xy(n) for n in obj.nodes]))
    name=obj.tags.get('name:zh') or obj.tags.get('name')
    if obj.tags.get('leisure') in ('park','garden') and name and obj.is_closed():
        parks.append([name,[xy(n) for n in obj.nodes]])
    road=obj.tags.get('highway')
    if not name or road not in classes or obj.tags.get('access')=='private':continue
    if obj.tags.get('tunnel')=='yes' or obj.tags.get('bicycle')=='no' or '高架' in name:continue
    if not 121.37<obj.nodes[0].lon<121.49 or not 31.09<obj.nodes[0].lat<31.24:continue
    streets.append((name,classes[road],[xy(n) for n in obj.nodes]))

district=max(polygonize(boundary),key=lambda p:p.area)
extent=district.buffer(24)
G=nx.Graph()
for name,kind,path in streets:
    for a,b in zip(path,path[1:]):
        if a!=b and extent.intersects(LineString((a,b))): G.add_edge(a,b,name=name,kind=kind)

def connected(g):
    return nx.k_core(g.subgraph(max(nx.connected_components(g),key=len)),2)

G=connected(G)
# Consolidate short junction links and paired carriageways. Keep turns on
# longer stretches and split them so streaming works on modest laptops.
def collapse(g,cutoff):
    spans=[]
    seen=set()
    for a in list(g.nodes):
        if g.degree(a)==2:continue
        for b in g[a]:
            if (a,b) in seen:continue
            path=[a,b]
            while g.degree(path[-1])==2:
                u,v=path[-2:]
                path.append(next(n for n in g[v] if n!=u))
            seen.add((path[-1],path[-2]))
            desc=g[a][b]
            line=LineString(path).simplify(8)
            spans.append((list(line.coords),desc))
    result=nx.Graph()
    for path,desc in spans:
        for u,v in zip(path,path[1:]):
            pieces=math.ceil(math.dist(u,v)/172)
            last=u
            for j in range(1,pieces+1):
                pt=tuple(round(x+(y-x)*j/pieces) for x,y in zip(u,v))
                if last!=pt:result.add_edge(last,pt,**desc)
                last=pt
    # An edge cannot be shorter than both stop lines.
    todo=sorted((math.dist(a,b),a,b) for a,b in result.edges if math.dist(a,b)<cutoff)
    for _,a,b in todo:
        if not result.has_edge(a,b): continue
        if result.degree(a)<result.degree(b):a,b=b,a
        nx.contracted_nodes(result,a,b,self_loops=False,copy=False,store_contraction_as=None)
    return connected(result)

for _ in range(5): G=collapse(G,48)
# Snap close parallel junctions left by traffic islands, then remove spurs.
for a in list(G):
    if a not in G:continue
    for b in list(G):
        if a!=b and math.dist(a,b)<34:
            nx.contracted_nodes(G,a,b,self_loops=False,copy=False,store_contraction_as=None)
G=connected(G)
for _ in range(4): G=collapse(G,42)
def planar(g):
    """A single game street represents both OSM carriageways. Split at
    crossings and absorb slipped parallel links, rather than drawing two
    sets of lane paint at the same location."""
    edges=list(g.edges)
    segments=[LineString(e) for e in edges]
    tree=STRtree(segments)
    cuts=[set(e) for e in edges]
    for vertex in g:
        p=Point(vertex)
        for i in tree.query(p,predicate='dwithin',distance=26):
            if vertex not in edges[i]:cuts[i].add(vertex)
    for i,line in enumerate(segments):
        for j in tree.query(line,predicate='crosses'):
            if j<=i:continue
            hit=line.intersection(segments[j])
            pts=edges[i]+edges[j]
            v=min(pts,key=lambda t:Point(t).distance(hit))
            if Point(v).distance(hit)>34:v=(round(hit.x),round(hit.y))
            cuts[i].add(v);cuts[j].add(v)
    out=nx.Graph()
    for i,(a,b) in enumerate(edges):
        pts=sorted(cuts[i],key=lambda v:segments[i].project(Point(v)))
        for c,d in zip(pts,pts[1:]):
            if c!=d:out.add_edge(c,d,name=g[a][b]['name'],kind=g[a][b]['kind'])
    for _ in range(2):
        for a in list(out):
            for b in list(out[a]):
                for c in list(out[a]):
                    x=math.dist(a,b);y=math.dist(a,c)
                    if x>=y or not out.has_edge(a,b) or not out.has_edge(a,c):continue
                    if (x*x+y*y-math.dist(b,c)**2)/(2*x*y)>0.927:
                        if not out.has_edge(b,c):out.add_edge(b,c,**out[a][c])
                        out.remove_edge(a,c)
    return collapse(connected(out),45)
for _ in range(3):G=planar(G)
nodes=list(G)
idx={n:i for i,n in enumerate(nodes)}
edges=[[idx[a],idx[b],d['name'],d['kind']] for a,b,d in G.edges(data=True)]
def compact(points):
    return [[round(x),round(y)] for x,y in LineString(points).simplify(12).coords]
data={
    'source':'© OpenStreetMap contributors · ODbL 1.0 · Geofabrik Shanghai 2026-12-11 · relation 1278188',
    'origin':origin,'nodes':nodes,'roads':edges,
    'boundary':compact(district.exterior.coords),
    'parks':[[name,compact(p)] for name,p in parks if len(p)>4 and extent.contains(Point(p[0])) and LineString(p).length>340],
    'shops':[p for p in pois if district.contains(Point(p[:2]))]
}
print('area km²',district.area/1e6,'nodes',len(nodes),'links',len(edges),'POI',len(data['shops']),'parks',len(data['parks']))
Path('src/world/xuhui.json').write_text(json.dumps(data,ensure_ascii=False,separators=(',',':')))
