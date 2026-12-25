"""Builds src/data/map.json: one metric dataset for the 3D scene.

Frame: metres east (x) / north (y) of ORIGIN.
Priority: inside the screenshot crop, geometry is traced from the Google Maps
screenshot; outside it, OpenStreetMap / Google Open Buildings. Where those are
older than the ground truth, shapes are corrected against 26 Feb 2026 imagery
and flagged with src="imagery".

usage: python tools/build_map.py [tile-cache-dir]
"""
import json, math, os, sys, urllib.request
sys.stdout.reconfigure(encoding='utf8')
from concurrent.futures import ThreadPoolExecutor
import cv2, numpy as np
from shapely import affinity
from shapely.geometry import LineString, MultiPolygon, Point, Polygon, box
from shapely.ops import unary_union

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
R = lambda *p: os.path.join(ROOT, *p)
LAT0, LON0 = 6.9068, 79.8718
KX, KY = 111320 * math.cos(math.radians(LAT0)), 110574
EXT = (-395, -214, 200, 192)                       # x0,y0,x1,y1
SHOT = dict(s=2.79337684, tx=560.74940454, ty=470.82328538, w=965, h=772)
extent = box(*EXT)

osm = {e['id']: e for e in json.load(open(R('data/raw/osm.json'), encoding='utf8'))['elements']}
OV = {}
for f in json.load(open(R('data/raw/overture_buildings.geojson'), encoding='utf8'))['features']:
    OV[(f['properties']['sources'][0].get('record_id') or '').split('@')[0]] = f

g2m = lambda lon, lat: ((lon - LON0) * KX, (lat - LAT0) * KY)
p2m = lambda x, y: ((x - SHOT['tx']) / SHOT['s'], (SHOT['ty'] - y) / SHOT['s'])
px = lambda *pts: [p2m(*p) for p in pts]
# Work views of the rectified imagery the corrected shapes were traced on.
W = lambda *pts: [(-405 + x / 5.5, 75 - y / 5.5) for x, y in pts]      # SSC side
N = lambda *pts: [(-240 + x / 4.1, 210 - y / 4.1) for x, y in pts]     # north strip
So = lambda *pts: [(-110 + x / 5.5, -30 - y / 5.5) for x, y in pts]    # south strip

def way(i): return [g2m(p['lon'], p['lat']) for p in osm[i]['geometry']]
def ov(rid):
    g = OV[rid]['geometry']
    rings = g['coordinates'] if g['type'] == 'Polygon' else max(g['coordinates'], key=lambda q: Polygon(q[0]).area)
    return Polygon([g2m(*p) for p in rings[0]], [[g2m(*p) for p in r] for r in rings[1:]])
def ell(cx, cy, a, b, deg, n=40):
    return affinity.rotate(affinity.scale(Point(cx, cy).buffer(1, n // 4), a, b), deg, origin=(cx, cy))

# ---------------------------------------------------------------- crop outline
shot = cv2.imread(R('src/assets/screenshot.png'), cv2.IMREAD_UNCHANGED)
cs, _ = cv2.findContours((shot[:, :, 3] > 128).astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
crop = Polygon(px(*[tuple(map(float, p[0])) for p in max(cs, key=cv2.contourArea)])).buffer(0).simplify(.6)

# ------------------------------------------------------------------- buildings
B = []
def add(poly, src, name=None, **kw):
    if not isinstance(poly, (Polygon, MultiPolygon)): poly = Polygon(poly)
    poly = poly.buffer(0)
    for g in (poly.geoms if poly.geom_type in ('MultiPolygon', 'GeometryCollection') else [poly]):
        if g.geom_type == 'Polygon' and g.area > 5: B.append(dict(poly=g, src=src, name=name, **kw))
G = lambda *pts, **kw: add(px(*pts), 'google', **kw)

# --- inside the crop: Google footprints (screenshot pixels, occluded corners squared off)
nibm = Polygon(px((153.5,500.8),(165.5,519.8),(154.8,527),(217.2,616.2),(228.2,610),(271.5,671.8),(329.3,631.2),(283.8,568.2),
                  (294.2,559.2),(251,475.2),(218,497),(210.2,490),(205.5,491),(198.8,481.8),(196.2,481.8)))
rest = nibm
for cut, kw in (
    (px((165,579),(252,516),(283.8,564),(340,640),(270,700),(190,660)), dict(roof='hip', color='#b9bd86', pitch=.16, part='Main block')),
    (px((130,545),(212,494),(237,527),(165,579),(140,575)), dict(roof='hip', color='#e2d8c4', pitch=.22, part='North-west block')),
    (px((120,480),(212,494),(130,545)), dict(roof='flat', color='#b8aca0', part='North annexe')),
    (px((212,494),(218,460),(262,460),(272,512),(252,516),(237,527)), dict(roof='flat', color='#a89c8e', part='Rear services block', kit=True)),
    (px((237,527),(252,516),(272,512),(300,520),(310,580),(283.8,568.2),(283.8,564)), dict(roof='flat', color='#dcd3c6', part='East annexe'))):
    c = rest.intersection(Polygon(cut)); rest = rest.difference(Polygon(cut).buffer(.02))
    add(c, 'google', name='National Institute of Business Management (NIBM)', **kw)
B[0]['detail'] = [px((246,597),(251.5,593),(278,629),(272.5,633))]      # terracotta ridge strip

harti = 'Hector Kobbekaduwa Agrarian Research & Training Institute (HARTI)'
add(Polygon(px((646.5,102.8),(486.5,167.2),(509.8,226.2),(558.8,206.5),(568.8,232),(583.8,225.5),(586,228.2),(592,226),(603.5,251.8),
    (543.8,278),(556.2,308.5),(717,242),(699.5,209.2),(690.5,213.2),(679,188),(678,174),(702.8,161.8),(692.5,134.8),(671.8,141.8),(672.5,148),(665.2,150.5)),
    [px((644.2,200.8),(657.8,227.5),(628.5,240),(615.8,214.2))]), 'google', name=harti, roof='hip')
G((440.5,259.5),(518,225),(530.5,254),(526,258.8),(530.2,269.2),(538.5,270),(549.5,295),(471.8,329.5),(459.5,301.5),(503.5,283),(497.5,265.2),(452.5,285), name='HARTI – west wing', roof='hip')
G((435.8,262),(360.2,293.5),(370.5,319),(419.8,300.2),(424.8,312.8),(381.2,332.5),(395,365),(466.8,335.8), name='HARTI – hostel wing', roof='hip')
add(Polygon(px((361,307.5),(294.5,336),(318.5,392.8),(391,361.2),(382.2,339.2),(366.8,345.5),(362.5,338.2),(371.8,333.8)),
    [px((338.2,350.8),(341.5,357),(327,363.8),(324,357.2))]), 'google', name='HARTI – south-west wing', roof='hip')
G((330,253.8),(418.5,200),(428,223.5),(342,273), roof='hip')
G((401,259.5),(426,249.8),(430.2,262),(405,271.8))
G((711.2,166.8),(693,173.8),(703.5,200.8),(722,193.5), roof='hip')

iesl = 'Institution of Engineers, Sri Lanka (IESL)'
hall = unary_union([Polygon(px((547.5,345),(624,312),(650,371),(572.5,404.5))), Polygon(px((637,302.8),(584,321.5),(591.8,346.5),(645.5,327.8))),
                    Polygon(px((576.2,331.5),(547.5,342.8),(556,365.8),(581,344.2))), Polygon(px((587,354.8),(557,367.8),(571.8,404.2),(602,391.8)))]).buffer(1, join_style=2).buffer(-1, join_style=2)
add(hall, 'google', name=iesl, roof='flat', color='#5d6d78', solar=True, note='Google draws this hall as four partial blocks; joined using OSM and 2026 imagery.')
G((619,383),(574.8,409.8),(589,434.8),(633,408), name=iesl, roof='flat', color='#6b655c', hcap=11)
add(ell(*p2m(602.5, 420.5), 12.6, 6.1, 22), 'imagery', name='IESL oval pavilion', roof='dome', color='#f1f0ec', h=14.5, note='Oval roof from Feb 2026 imagery.')
add(Polygon(px((594,444),(660,416),(676,461),(612,487))).difference(ell(*p2m(602.5, 420.5), 13, 6.5, 22)), 'imagery', name='Wimalasurendra Auditorium (IESL)', roof='hip', color='#6e675d', pitch=.2, note='Google labels it but draws no outline; shape from 2026 imagery and 2023 height data.')
G((510.8,355.5),(500.8,389.5),(537,401),(547.5,366.8), roof='flat', color='#e6e0d6', kit=True)
G((491.8,356),(490,375),(503,376.2),(506,357.8), color='#b9b2a6')
G((545,380.8),(542.5,393.5),(554.8,396.2),(557.2,383.8), color='#7c776c')
G((699.5,323.5),(704.8,340),(729.5,331.5),(733.8,344.2),(721,349.8),(726.5,365.2),(740.2,361),(746,375.5),(778.5,363.2),(758.2,309),(740.5,315.5),(737.5,308.7), roof='hip')
G((781.2,380),(760.2,386.5),(762.8,395.8),(783.5,390), color='#e8e4da')
G((244.2,362),(212.8,377.8),(206.2,374),(192.8,381.2),(229,453.8),(269.5,433.5),(252,398),(260,392.5), roof='hip')
G((150.2,397.2),(117.2,416.8),(132.5,443.2),(165.8,423.8), roof='hip')
G((162.2,444.2),(135,461.8),(156.8,495.2),(183.8,477.8), roof='hip')
G((323.2,443.5),(271,464.8),(284.5,499),(336.2,478.2), color='#6d5f50')
G((363.8,429),(355,431.2),(352,425.2),(322.5,435.2),(338.2,477),(376,463), color='#7d7264')
lions = 'Lions Activity Center, Colombo 7'
G((369.5,441.5),(405,428),(399,404.5),(444,393),(458.5,432),(378,462.5), color='#cfdcdc')
G((389.8,417.8),(393.5,430.8),(405,427),(402.2,417.8), color='#8a8274', hcap=5)
G((468.5,368),(445,377),(453.5,400),(477,391), color='#6f6556')
G((454.8,411),(477,402),(486,428.5),(465.3,437), name=lions, roof='hip', color='#b8603e')
G((539.8,482.5),(533,466.2),(480.2,487.2),(483.5,496),(494.5,492.2),(503.8,514.2),(531.8,503.8),(527,490.5),(540,485), roof='hip', color='#d3d6ae')
G((641.8,468.5),(623,475.5),(631.5,497),(650,490))
G((430,516.8),(404.5,526.5),(419.5,566.2),(445,557), color='#8d8578')
G((479.2,496),(431.5,515.5),(450,566),(499,546.8), name='gapHQ', roof='flat', color='#c6bda8', kit=True)
G((594.5,492),(560.5,505.8),(556.2,499.5),(539.5,505.5),(542,513),(498,531),(507.8,558.5),(605.5,519), name='Sri Lanka Association for the Advancement of Science (SLAAS)', roof='flat', color='#6f6759')
G((383.8,529.2),(341.2,546.2),(364.8,604.8),(407.5,587.3), name='Sri Lanka Institute of Architects (SLIA)', roof='hip', color='#b3afa8', pitch=.3)
G((742.2,546),(669,562.5),(676.8,602.2),(751.8,586), roof='flat', color='#8fae9a', solar=True)
G((615,583.8),(597.8,589.8),(608.8,619.8),(626,613.2), color='#d8d0c2')
add(px((624,598),(642,582),(667,569),(671,586),(650,596),(630,612)), 'imagery', roof='flat', color='#b9cdbf', h=4.5, note='Covered way visible in 2026 imagery.')
fix = 'Google draws this lot as one large block; OSM, two satellite sources and height data all show this shape.'
add(px((776,541),(852,509),(866,541),(842,552),(861,595),(817,620),(797,570),(787,572)), 'imagery', roof='flat', color='#8c8a86', solar=True, note=fix)
add(px((749,552),(772,542),(787,573),(765,584)), 'imagery', roof='flat', color='#ddd5c9', note=fix)
G((499.5,633.8),(469.8,647),(476,662.8),(506,650), color='#6f675a')
G((564.5,634.2),(537.8,649.2),(551,672.5),(579.8,658.8), color='#7a6c5c')
G((530.2,656.2),(498,672),(508,693.5),(540.5,677.5), color='#65604f')
G((497,673.8),(472.8,685.5),(481,702.5),(505,690.5), color='#6b6455')
G((388.5,683.2),(361.5,687.8),(370.6,743.1),(397.6,738.5), color='#6d6b66', kit=True)
# northern edge, HARTI road frontage
G((468,66),(443,69),(445.5,77.5),(468,70))
G((468,70.8),(443.8,79.8),(456.2,112),(480.8,103)); G((478.2,106),(455.2,114.8),(457,120.5),(480,111.5))
G((523,54),(502.5,59.5),(513.8,88.2),(533.2,81)); G((552.8,47.5),(527.8,57.5),(538.5,84.5),(563.5,74.8))
G((576.8,39.5),(554.8,44),(561,63),(582,55)); G((384,87.8),(365,91),(365.8,97),(384.8,93.2))
G((634.8,16.8),(598.8,27.8),(600.8,35.2),(604.5,36.5),(611,52.8),(631,45),(635.8,48),(645,44)); G((651.8,14.5),(639.5,18.5),(642.5,28.8),(654.8,24.8))
G((675.8,5.8),(653.8,11.8),(657.8,25),(679.5,16.8)); G((669.5,25.8),(654.8,31),(657.8,38),(671.8,33)); G((846,23.8),(819.8,30.2),(824.8,51.8),(852,45), roof='hip')
# buildings the crop edge slices through, completed past the edge
G((37,423.8),(72.2,481),(17,519),(-18,463), roof='flat', color='#4c5650', solar=True, note='Completed past the screenshot edge from OSM.')
G((101.5,559.2),(110,573),(99,580),(90,566), color='#d8d4cc'); G((187,621.2),(195.3,639),(186,643.5),(177.5,626), color='#e6e3dc')
inside = unary_union([b['poly'] for b in B])

# --- outside the crop
def O(i, name=None, minus_crop=False, **kw):
    p = ov(('w%d' % i) if isinstance(i, int) else i).buffer(0)
    src = 'osm' if isinstance(i, int) or i[0] in 'wr' else 'openbuildings'
    p = p.difference(unary_union([inside.buffer(.4), crop] if minus_crop else [inside.buffer(.4)]))
    for g in (p.geoms if p.geom_type == 'MultiPolygon' else [p]):
        if g.area > 14: add(g, src, name=name, **kw)
ssc = 'Sinhalese Sports Club (SSC)'
add(W((497,505),(566,537),(375,770),(303,733)), 'osm', name=ssc + ' – pavilion', roof='flat', color='#f3f2ee'); inside = inside.union(B[-1]['poly'])
O(434313308, name=ssc + ' – pavilion', roof='flat', color='#5f6a70', solar=True)
O(435041782, name=ssc, roof='flat', color='#b1a68c'); O(434312266, name=ssc, roof='flat', color='#b5564c')
O(434315486, name=ssc, roof='flat', color='#cfc8c4'); O(434313306, roof='flat', color='#8b8c8a', solar=True); O(434315488, roof='flat', color='#4a5257', solar=True)
O(434315487, color='#575049'); O(327564255, name='D. S. Senanayake College pavilion', roof='hip', color='#cfc6ba', pitch=.25); O('6JRXWV49+V9G9', roof='hip', color='#4b6a63')
O(434313572, name=ssc, color='#7f7b72'); O(434313571, color='#d9d3c9'); O(434313570, color='#dcd8d0'); O(434316881); O(434316882)
O(528668620, name='Mercantile Cricket Association pavilion', roof='flat', color='#6f8f74')
add(W((597,238),(632,238),(634,362),(604,368)), 'osm', roof='flat', color='#4a5257', solar=True)
add(W((862,382),(998,380),(985,465),(862,452)), 'osm', name=ssc, color='#8c8a72')
add(W((985,500),(1092,540),(1045,612),(937,567)), 'imagery', name=ssc, color='#3b55a8'); add(W((848,452),(985,480),(985,500),(937,567),(828,530)), 'imagery', name=ssc, color='#9aa0a4')
add(W((508,455),(622,425),(655,495),(535,527)), 'imagery', name=ssc, color='#3f5650')
add(W((285,155),(350,155),(352,336),(283,296)), 'imagery', roof='flat', color='#77867d', h=5, note='Covered practice nets in 2026 imagery.')
st = dict(name=ssc + ' – covered stand', roof='canopy', color='#f4f3ef', h=9.5, note='Stand roof from Feb 2026 imagery; not on the Google map.')
for q in (((1168,672),(1250,632),(1327,795),(1228,828)), ((1245,955),(1328,975),(1265,1210),(1182,1188)), ((500,1245),(602,1338),(528,1420),(480,1368),(425,1320)),
          ((620,1355),(720,1375),(710,1485),(603,1478)), ((722,1382),(790,1382),(788,1494),(720,1492)), ((400,1240),(450,1210),(472,1255),(425,1285))): add(W(*q), 'imagery', **st)
for i in (434313573, 434313569, 528667128, 528667130, 528667132, 434313951, 528667137, 528667135, 528667134, 434316935, 232602759, 434316938, 232602772, 232602771, 232602761,
          434313876, 434316937, 434313875, 434313879, 232602758, 232602765): O(i)
O(434313566, name='National Science Foundation'); O(434313574, name='National Science Foundation', color='#c9ccca'); O('6JRXWV4C+38HM')
O(232602769, name='Disaster Management Centre', color='#d9cdb4', kit=True); O(434313873, name='Department of Meteorology', roof='hip')
add(So((385,655),(430,655),(440,722),(520,735),(535,760),(530,828),(465,828),(452,800),(388,800)), 'imagery', roof='hip'); add(So((595,632),(665,640),(658,760),(597,758)), 'imagery', roof='hip')
for i in (434313874, 434312431, 434314037, 433291906, 433291908, 433291903, 434314436, 434314435, 434313877): O(i, name='British High Commission', color='#8296a0')
add(So((1435,640),(1470,625),(1482,640),(1445,663)), 'imagery', color='#e8e6e0', h=3.5)
O('r20348809', color='#6f6a62')
O(434313292, name='Colombo International School', roof='hip', color='#cd8064', pitch=.2); O(434313291); O(434313287)
add(N((622,108),(692,100),(742,262),(684,286)), 'imagery', name='Mercantile Cricket Association indoor hall', color='#46606e', solar=True)
O(393457385, minus_crop=True); O(232596708); O(232597255); O(232727523); O(434314534, roof='hip'); O(232597254, roof='hip')
th = ov('w232597256'); add(th, 'osm', name='Tower Hall Theatre Foundation', roof='hip'); add(Polygon(px((880.2,226),(924,207.5),(945,254),(898,268.5))).difference(th.buffer(.2)), 'google', name='Tower Hall Theatre Foundation', roof='hip')
O(434312434, roof='hip'); O(434312344, roof='hip'); O(434314535); O(232604452, name='Water Resources Board', roof='hip'); O('6JRXWV4F+W9JH'); O(433291905, color='#ddd8ce')
ap = dict(name='Apartment block', roof='flat', color='#e3d2c3', kit=True, note='Pinwheel plan traced from Feb 2026 imagery.')
for q in ([(153.7,149.6),(172,158.5),(196,171),(204,153.5),(187,149.5),(180,155.5),(172.3,141.7),(155.5,133.5)], [(160.9,128.1),(177,136.3),(188.8,142.8),(200.2,150.6),(204,132.7),(193,127.4),(187.7,122),(171.6,114.9),(168,120.9)],
          [(174.5,142.8),(181.6,146.4),(187.7,138.1),(179.5,131.7)]): add(q, 'imagery', **ap)

# clip to the slab, drop slivers and resolve overlaps (earlier entry wins, except deliberate stacks)
out = []; taken = Polygon()
for b in B:
    p = b['poly'].intersection(extent)
    if b.get('roof') != 'dome' and 'IESL' not in (b.get('name') or ''): p = p.difference(taken.buffer(.05))
    taken = unary_union([taken, p])
    for g in (p.geoms if hasattr(p, 'geoms') else [p]):
        if g.geom_type != 'Polygon' or g.area < 8: continue
        g = g.simplify(.18)
        if g.buffer(-.6).is_empty: continue
        out.append({**b, 'poly': g})
B = out

# --------------------------------------------------------------------- heights
z = np.load(R('data/raw/heights_2023.npz')); H = z['h_dm'] / 10.; P = z['p'] / 100.; hx0, hx1, hy0, hy1, hk = z['ext']
def mask(poly, dx=0, dy=0):
    m = np.zeros(H.shape, np.uint8); f = lambda r: np.round([((x + dx - hx0) * hk, (hy1 - y - dy) * hk) for x, y in r.coords]).astype(np.int32)
    cv2.fillPoly(m, [f(poly.exterior)], 1)
    for i in poly.interiors: cv2.fillPoly(m, [f(i)], 0)
    return m > 0
allb = unary_union([b['poly'] for b in B if b['src'] != 'imagery' and b['poly'].within(extent.buffer(-8))])
geoms = [g for g in allb.geoms if g.area > 60]
base = np.zeros(H.shape, bool)
for g in geoms: base |= mask(g)
best = max(((P[max(0,-j):P.shape[0]-max(0,j), max(0,-i):P.shape[1]-max(0,i)] * base[max(0,j):base.shape[0]-max(0,-j), max(0,i):base.shape[1]-max(0,-i)]).sum(), i, j) for i in range(-14, 15) for j in range(-14, 15))
DX, DY = -best[1] / hk, best[2] / hk; print('height raster offset (m)', DX, DY)
for b in B:
    if 'h' in b: b['hsrc'] = 'imagery estimate'; continue
    q = b['poly'].buffer(-1.5); q = b['poly'] if q.is_empty else q
    m = np.zeros(H.shape, bool)
    for g in (q.geoms if hasattr(q, 'geoms') else [q]): m |= mask(g, DX, DY)
    v = H[m & (P > .3)]
    if v.size > max(6, .25 * m.sum()): b['h'], b['hsrc'] = float(np.percentile(v, 70)), 'measured'
    else: b['h'], b['hsrc'] = 4.0, 'default'
    b['h'] = max(3.0, min(b['h'], b.get('hcap', 99)))
big = [b['h'] for b in B if b.get('name') == 'Apartment block' and b['poly'].area > 100]
for b in B:
    if b.get('name') == 'Apartment block': b['h'] = max(big) + (2.5 if b['poly'].area < 100 else 0)

# ------------------------------------------------- imagery: roof colours, canopy
Z = 19; n = 2 ** Z; mpp = 156543.03392 * math.cos(math.radians(LAT0)) / n
tile = lambda lat, lon: ((lon + 180) / 360 * n, (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n)
cache = sys.argv[1] if len(sys.argv) > 1 else R('.tiles'); os.makedirs(cache, exist_ok=True)
tx0, ty0 = map(int, tile(6.9092, 79.8679)); tx1, ty1 = map(int, tile(6.9046, 79.8739))
def get(q):
    f = os.path.join(cache, '%d_%d.jpg' % q)
    if not os.path.exists(f):
        u = f'https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{Z}/{q[1]}/{q[0]}'
        open(f, 'wb').write(urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0'}), timeout=20).read())
    return q, cv2.imread(f)
sat = np.zeros(((ty1 - ty0 + 1) * 256, (tx1 - tx0 + 1) * 256, 3), np.uint8)
with ThreadPoolExecutor(6) as ex:
    for (x, y), t in ex.map(get, [(x, y) for x in range(tx0, tx1 + 1) for y in range(ty0, ty1 + 1)]): sat[(y - ty0) * 256:(y - ty0 + 1) * 256, (x - tx0) * 256:(x - tx0 + 1) * 256] = t
gx, gy = tile(LAT0, LON0); gx = (gx - tx0) * 256; gy = (gy - ty0) * 256; K = 3      # K px per metre
A = np.float32([[1 / (K * mpp), 0, gx + EXT[0] / mpp], [0, 1 / (K * mpp), gy - EXT[3] / mpp]])
im = cv2.warpAffine(sat, A, (int((EXT[2] - EXT[0]) * K), int((EXT[3] - EXT[1]) * K)), flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP)
q = lambda r: np.round([((x - EXT[0]) * K, (EXT[3] - y) * K) for x, y in r.coords]).astype(np.int32)
def ras(poly, img=None, val=255):
    m = np.zeros(im.shape[:2], np.uint8) if img is None else img
    for g in (poly.geoms if hasattr(poly, 'geoms') else [poly]):
        if g.is_empty or g.geom_type != 'Polygon': continue
        cv2.fillPoly(m, [q(g.exterior)], val)
        for i in g.interiors: cv2.fillPoly(m, [q(i)], 0)
    return m
hsv = cv2.cvtColor(im, cv2.COLOR_BGR2HSV).astype(int); hue, sa, va = hsv[..., 0], hsv[..., 1], hsv[..., 2]
green = ((hue > 30) & (hue < 95) & (sa > 40)); bgr = im.astype(int)
green |= (bgr[..., 1] >= bgr[..., 2] + 4) & (bgr[..., 1] >= bgr[..., 0] + 4) & (va < 110)
for b in B:
    e = b['poly'].buffer(-1); e = b['poly'] if e.is_empty else e; m = ras(e) > 0; k = m & ~green
    c = np.median(im[k if k.sum() > 40 else m], axis=0)[::-1]                                             # rgb
    terra = c[0] - c[2] > 34 and c[0] > c[1] + 14 and k.sum() > 40
    if 'color' not in b:
        c = np.clip(c * 1.18 + 14, 0, 238) if not terra else np.array([176, 98, 66]) * .55 + np.clip(c * 1.25, 0, 230) * .45
        if k.sum() <= 40: c = np.array([140, 128, 112])
        b['color'] = '#%02x%02x%02x' % tuple(int(v) for v in c)
        if b.get('roof') == 'hip' and not terra: b['color'] = '#a5654a'
    b.setdefault('roof', 'hip' if terra and b['poly'].area > 25 else 'flat')

# ----------------------------------------------------------------------- roads
osmv = lambda i: way(i)
RD = []
def road(name, kind, w, pts, src): RD.append(dict(name=name, kind=kind, w=w, line=LineString(pts), src=src))
road('Vidya Mawatha', 'main', 7, [(-282.4,-251.6),(-185,-163),(-127,-105)] + px((272,712),(300,697),(340,677.5),(440,629.5),(515,593.5),(660,524.5),(740,487.5),(875,423.5),(900,412)), 'google+osm')
road('Wijerama Mawatha', 'major', 9, [(22,252),(47,204)] + px((736.5,-2),(745.5,20),(769.5,80),(799.5,160),(830.5,240),(845.5,280),(923.5,470),(929.5,485)) + [(153,-55),(182,-117),(185,-134),(187,-143),(193,-157),(205,-184),(218,-217)], 'google+osm')
road('Maitland Place', 'major', 10, osmv(24745878), 'osm')
road('Bauddhaloka Mawatha', 'major', 8, osmv(8581742), 'osm'); road('Bauddhaloka Mawatha', 'major', 8, osmv(115808880), 'osm')
road('NIBM lane', 'minor', 5, px((66,419),(73,430),(98.5,460),(122,490),(143,520),(163,550),(183,580),(204.5,610),(225.5,640),(246.5,670),(272,709)), 'google')
road('MCA Club Road', 'minor', 5, px((66,419),(80,409),(160,344),(240,279.5),(320,215),(389,159)), 'google')
road(None, 'minor', 5, px((66,419),(20,397)) + [(-197,28),(-208,42),(-215,59),(-230,64),(-253,63),(-296,49),(-330,47)], 'google+osm')
road(None, 'minor', 4.8, px((485,145),(530,125.5),(620,88),(720,48),(752,36)), 'google')
road(None, 'minor', 4.8, px((371,663),(351,607),(338.5,580),(331,560),(323.8,541),(325,530),(332,521),(345,514.5),(360,508),(400,490),(440,472),(468,459.5)), 'google')
road(None, 'service', 3.6, px((627,539),(620.5,520),(612.5,500),(604,480),(594.5,460),(587,446),(575,435),(560,432),(540,436),(520,441.5),(499,447.5)), 'google')
road(None, 'minor', 4.8, px((681,514),(673,500),(665,480),(656,460),(649.5,445)), 'google')
road(None, 'service', 3.6, px((888,349),(895,345.5),(920,334),(957,317.5)) + [(170,66)], 'google')
road(None, 'service', 3.6, px((341,678),(344,690),(352,730)) + [(-71,-115)] + osmv(630834161)[::-1], 'google+osm')
road(None, 'service', 3.4, px((485,145)) + [(-33,106),(-35,91),(-40,84)], 'osm')
for i, w in ((1480802095,4),(1480802096,3.6),(1480802094,4),(1155932740,3.6),(573824333,4.5),(507418121,4.8),(1492354709,3.4),(53788288,4.8)): road(None, 'service' if w < 4.4 else 'minor', w, osmv(i), 'osm')
seg = []
for r in RD:
    l = r['line'].intersection(extent.buffer(2))
    for g in (l.geoms if hasattr(l, 'geoms') else [l]):
        if g.geom_type == 'LineString' and g.length > 6: seg.append({**r, 'line': g})
RD = seg; roadarea = unary_union([r['line'].buffer(r['w'] / 2) for r in RD])

# ----------------------------------------------------------------------- areas
AR = []
def area(kind, poly, name=None):
    p = (poly if hasattr(poly, 'geom_type') else Polygon(poly)).buffer(0).intersection(extent)
    for g in (p.geoms if hasattr(p, 'geoms') else [p]):
        if g.geom_type == 'Polygon' and g.area > 4: AR.append(dict(kind=kind, poly=g, name=name))
area('park', [(-282,-252),(-185,-163),(-127,-105)] + px((272,712),(225.5,640),(163,550),(98.5,460),(66,419),(20,397)) + [(-197,28),(-208,42),(-215,59),(-230,64),(-253,63),(-296,49),(-330,47),(-440,33),(-468,-11),(-442,-46),(-407,-87),(-367,-134),(-321,-197)])
F1, F2, F3 = Polygon(way(435041789)), Polygon(way(116904613)), Polygon(way(48800564))
F4, F5 = Polygon(way(48800562)), Polygon(way(48891190))
fields = [('SSC Cricket Ground', F1), ('MCA Grounds', F2), ('D. S. Senanayake College Ground', F3), ('NCC Grounds', F4), ('Sports Ministry Ground', F5)]
veg = (cv2.medianBlur((green * 255).astype(np.uint8), 9) > 0)
solid = unary_union([b['poly'] for b in B])
courts = [('clay', W((646,168),(797,160),(797,135),(852,133),(858,310),(812,314),(812,355),(655,365),(650,240))), ('clay', W((863,118),(1035,110),(1045,274),(872,274))),
          ('court', N((558,188),(622,162),(642,218),(664,278),(600,300))), ('courtgreen', So((118,638),(216,638),(216,830),(118,830))), ('courtblue', So((884,300),(960,272),(1026,445),(950,474))),
          ('nets', W((1385,775),(1432,768),(1478,972),(1412,984))), ('nets', W((405,165),(472,165),(472,395),(405,375)))]
pools = [W((-75,560),(0,560),(65,612),(68,690),(20,700),(-75,600)), W((65,640),(140,580),(205,640),(105,752),(62,715)), So((8,515),(45,510),(60,588),(20,596)), So((44,652),(104,650),(104,766),(46,768)), So((1105,552),(1133,546),(1166,634),(1141,644)), N((693,45),(795,10),(806,52),(708,88))]
hard = unary_union([Polygon(c) for _, c in courts] + [Polygon(p) for p in pools])
g = cv2.morphologyEx((veg & (ras(unary_union([solid, roadarea, hard])) == 0)).astype(np.uint8), cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
g = cv2.morphologyEx(g, cv2.MORPH_OPEN, np.ones((13, 13), np.uint8)); cs, hi = cv2.findContours(g, cv2.RETR_CCOMP, cv2.CHAIN_APPROX_SIMPLE)
tom = lambda c: [(EXT[0] + p[0][0] / K, EXT[3] - p[0][1] / K) for p in c]
lawns = []
for i, c in enumerate(cs):
    if hi[0][i][3] >= 0 or cv2.contourArea(c) < 90 * K * K: continue
    holes = []; j = hi[0][i][2]
    while j >= 0:
        if cv2.contourArea(cs[j]) > 40 * K * K: holes.append(tom(cs[j]))
        j = hi[0][j][0]
    lawns.append(Polygon(tom(c), holes).buffer(0))
lawn = unary_union(lawns).buffer(.8).buffer(-.8).simplify(.7).difference(unary_union([F1, F2, F3, F4, F5, roadarea.buffer(.4), next(a['poly'] for a in AR if a['kind'] == 'park')]))
area('lawn', lawn)
area('asphalt', N((640,385),(690,362),(745,372),(745,400),(655,470),(637,470)))
area('asphalt', W((0,840),(60,870),(130,935),(330,1200),(300,1215),(0,905)))
area('asphalt', [(-90,-79),(-74.5,-72),(-58.5,-108),(-79,-104)])
for k, c in courts: area(k, c)
for p in pools: area('pool', p)
for nme, f in fields: area('field', f.buffer(1.5), nme)

# ----------------------------------------------------------------------- trees
tex = cv2.GaussianBlur(np.abs(cv2.Laplacian(cv2.GaussianBlur(im[..., 1], (0, 0), 1.2).astype(np.float32), cv2.CV_32F)), (0, 0), 6)
can = veg & (cv2.GaussianBlur(va.astype(np.float32), (0, 0), 3) < 112) & (tex > 1.15)
can = can & (ras(unary_union([solid.buffer(.6), F1.buffer(2), F2.buffer(2), F3.buffer(2), F4.buffer(1), F5.buffer(1), hard, roadarea.buffer(-.6)])) == 0)
can = cv2.morphologyEx(can.astype(np.uint8), cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9)))
dist = cv2.distanceTransform(can, cv2.DIST_L2, 5) / K; rng = np.random.default_rng(7)
ys, xs = np.where(dist > .7); order = np.argsort(-(dist[ys, xs] + rng.random(len(ys)) * 2.2)); T = []; occ = np.zeros(can.shape, np.uint8)
for o in order:
    y, x = ys[o], xs[o]
    if occ[y, x]: continue
    r = float(np.clip(dist[y, x] * .75 + 1.6 + rng.random() * 1.2, 2.0, 6.2)); T.append((EXT[0] + x / K, EXT[3] - y / K, r))
    cv2.circle(occ, (int(x), int(y)), int(r * 1.12 * K), 1, -1)
osmt = [g2m(e['lon'], e['lat']) for e in osm.values() if e['type'] == 'node' and e.get('tags', {}).get('natural') == 'tree']
for x, y in osmt:
    if extent.contains(Point(x, y)) and not solid.contains(Point(x, y)) and not roadarea.contains(Point(x, y)) and all((x - a) ** 2 + (y - b) ** 2 > 9 for a, b, _ in T): T.append((x, y, 3.0))

# ------------------------------------------------------- geometry for the renderer
def one(p):
    p = p.buffer(0)
    return p if p.geom_type == 'Polygon' and not p.is_empty else None
for b in B:
    if b['roof'] == 'hip': b['eave'] = one(b['poly'].buffer(.5, join_style=2, mitre_limit=2).simplify(.25)) or b['poly']
    elif b['poly'].area > 30:
        i = one(b['poly'].buffer(-.32, join_style=2, mitre_limit=2))
        if i is not None and len(i.interiors) == len(b['poly'].interiors): b['inset'] = i
allr = lambda f, ex=0: unary_union([r['line'].buffer(r['w'] / 2 + ex, quad_segs=6) for r in RD if f(r)]).intersection(extent)
walk = allr(lambda r: r['kind'] in ('main', 'major'), 1.5); surf = {k: allr(lambda r: r['kind'] in ks) for k, ks in (('road', ('main', 'major', 'minor')), ('service', ('service',)))}
surf['service'] = surf['service'].difference(surf['road']); walk = walk.difference(unary_union([surf['road'], surf['service'].buffer(.3)]))
for k, p in (('walk', walk), ('service', surf['service']), ('road', surf['road'])): area(k, p.simplify(.04))
dash = []
for r in RD:
    if r['kind'] not in ('main', 'major'): continue
    L = r['line']; others = unary_union([o['line'].buffer(o['w'] / 2 + 2) for o in RD if o is not r and not (o['name'] and o['name'] == r['name'])]); d = 3.0
    while d < L.length - 3:
        a, c = L.interpolate(d), L.interpolate(d + 2.6); d += 6.4
        if extent.contains(a) and extent.contains(c) and not LineString([a, c]).intersects(others): dash.append([a.x, a.y, c.x, c.y])
zebra = []
for (x, y), nm in (((316.7, 682), 'Vidya Mawatha'), ((864, 332), 'Wijerama Mawatha'), ((853, 441.7), 'Vidya Mawatha')):       # crossings seen in imagery
    r = min((r for r in RD if r['name'] == nm), key=lambda r: r['line'].distance(Point(p2m(x, y)))); s_ = r['line'].project(Point(p2m(x, y)))
    c, e = r['line'].interpolate(s_), r['line'].interpolate(s_ + 1); zebra.append([c.x, c.y, math.atan2(e.y - c.y, e.x - c.x), r['w']])

# ---------------------------------------------------------------------- output
rd = lambda v: round(float(v), 2)
ring = lambda r: [[rd(x), rd(y)] for x, y in list(r.coords)[:-1]]
polyj = lambda p: [ring(r) for r in [p.exterior if p.exterior.is_ccw else p.exterior.reverse(), *p.interiors]]
doc = dict(
    meta=dict(origin=[LAT0, LON0], extent=EXT, shot=SHOT, crop=[[rd(x), rd(y)] for x, y in list(crop.exterior.coords)[:-1]], osm='2026-12-25', imagery='2026-02-26', heights='2023-06-30'),
    buildings=[dict(id=i, rings=polyj(b['poly']), h=rd(b['h']), hsrc=b['hsrc'], src=b['src'], roof=b['roof'], color=b['color'], **{k: b[k] for k in ('name', 'part', 'note', 'solar', 'kit', 'pitch') if b.get(k)}, **{k: polyj(b[k]) for k in ('eave', 'inset') if b.get(k) is not None},
                    **({'detail': [[[rd(x), rd(y)] for x, y in d] for d in b['detail']]} if b.get('detail') and b['poly'].area > 300 else {})) for i, b in enumerate(B)],
    roads=[dict(name=r['name'], kind=r['kind'], w=r['w'], src=r['src'], pts=[[rd(x), rd(y)] for x, y in r['line'].coords]) for r in RD],
    areas=[dict(kind=a['kind'], name=a['name'], rings=polyj(a['poly'])) for a in AR],
    dash=[[rd(v) for v in d] for d in dash], zebra=[[round(v, 3) for v in d] for d in zebra],
    trees=[[rd(x), rd(y), rd(r)] for x, y, r in T])
json.dump(doc, open(R('src/data/map.json'), 'w', encoding='utf8'), separators=(',', ':'), ensure_ascii=False)
from collections import Counter
print('buildings', len(B), Counter(b['src'] for b in B), Counter(b['roof'] for b in B), Counter(b['hsrc'] for b in B)); print('roads', len(RD), 'areas', Counter(a['kind'] for a in AR), 'trees', len(T))
for b in B:
    if b.get('name'): print(b['name'][:46], b.get('part', ''), 'h=%.1f' % b['h'], b['hsrc'], round(b['poly'].area))
# QA plate: dataset drawn over the imagery
v = im.copy(); ov_ = v.copy()
for x, y, r in T: cv2.circle(ov_, (int((x - EXT[0]) * K), int((EXT[3] - y) * K)), int(r * K), (60, 200, 60), 1)
v = cv2.addWeighted(v, .4, ov_, .6, 0)
for r in RD: cv2.polylines(v, [q(r['line'])], False, (255, 170, 60), 2, cv2.LINE_AA)
for b in B: cv2.polylines(v, [q(b['poly'].exterior)], True, {'google': (0, 255, 255), 'osm': (90, 90, 255), 'imagery': (255, 0, 255)}.get(b['src'], (255, 255, 0)), 2, cv2.LINE_AA)
cv2.polylines(v, [q(crop.exterior)], True, (255, 255, 255), 1); cv2.imwrite(os.path.join(cache, '..', 'qa.jpg'), v)
