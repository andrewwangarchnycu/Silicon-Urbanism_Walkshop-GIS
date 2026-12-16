"""Add water mains to the science park water layer and build the science park power layer.
usage: python tools/build_ctsp.py <dir> && python tools/build_ctsp_utilities.py <dir>
<dir> also holds Overpass results (out geom): u1.json = named streets between the park and Shuinan; u2.json = Highway 10,
County Road 125 and the Fengyuan ring road; u4.json = power features around the park.
Land parcels are digitised from figure 1-2 of the park's 2005 runoff plan (page pixels at 150 dpi) and figure 4-1 of the
Expansion Phase 2 detailed plan (130 dpi). Pipes follow today's streets named in the planning documents. Lengths and areas
are printed next to the published figures."""
import json, math, sys, heapq
sys.stdout.reconfigure(encoding='utf-8')
D = sys.argv[1]; load = lambda n: json.load(open(f'{D}/{n}.json', encoding='utf-8'))['elements']
LAT0, LON0 = 24.21, 120.615; KX, KY = 111320 * math.cos(math.radians(LAT0)), 110780
ll = lambda x, y: [round(x / KX + LON0, 6), round(y / KY + LAT0, 6)]
m = lambda p: ((p[0] - LON0) * KX, (p[1] - LAT0) * KY)
dist = lambda a, b: math.hypot((a[0] - b[0]) * KX, (a[1] - b[1]) * KY)
length = lambda v: sum(dist(a, b) for a, b in zip(v, v[1:]))
def area(r): q = [m(p) for p in r]; return abs(sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(q, q[1:] + q[:1]))) / 2e4
geo = lambda e: [[round(p['lon'], 6), round(p['lat'], 6)] for p in e['geometry']]

# figure 1-2: similarity fitted to the park's streets, median error 3.5 m
f12 = lambda v: [ll(4.251448 * x - .029189 * y - 2142.4424, -.029189 * x - 4.251448 * y + 2384.0078) for x, y in v]
# figure 4-1: anchored on the junction of Zhongke Road and Dongda Road, 2.035 m per pixel from the published parcel areas
J = m([120.61253, 24.20996]); f41 = lambda v: [ll(J[0] + (x - 757) * 2.035, J[1] - (y - 884) * 2.035) for x, y in v]

B05, P23, P20 = '中科管理局 2005 逕流廢水削減計畫', '中科擴建二期細部計畫書', '臺中市水利局 2020 水湳再生水先期計畫書'
T6, T7, OSM = '台電第六輸變電計畫', '台電第七輸變電計畫', 'OpenStreetMap'
EXACT, FIG = '現有地物位置', '由附圖推算，誤差約數十公尺'
ROAD, LINK = '依文件所述道路繪製，未標出在路面下的確切位置', '示意連線，實際路徑未公開'
def feat(L, i, k, name, kind, c, text=None, **p): L.append({'type': 'Feature', 'id': i, 'properties': {'name': name, '_k': k, **({'說明': text} if text else {}), **p}, 'geometry': {'type': kind, 'coordinates': c}})
def zone(L, i, k, name, r, text, src, plan=None, **p):
    print(f'{name}: {area(r):.2f} ha' + (f', published {plan}' if plan else '')); feat(L, i, k, name, 'Polygon', [r + r[:1]], text, **({'計畫面積_公頃': plan} if plan else {}), **p, 位置精度=FIG, 資料來源=src)

# ---- shortest path along named streets
class Net:
    def __init__(s, els, gap=130):
        s.g = {}; s.gap = gap; s.k = math.ceil(gap / 100)
        for e in els:
            if e['type'] != 'way' or 'highway' not in e['tags']: continue
            v = [tuple(p) for p in geo(e)]
            for a, b in zip(v, v[1:]): s.g.setdefault(a, set()).add(b); s.g.setdefault(b, set()).add(a)
        # opposite carriageways and small gaps between ways: allow short, costly hops
        s.n = list(s.g); s.cell = {}
        for a in s.n: s.cell.setdefault((round(a[0] * 1000), round(a[1] * 1000)), []).append(a)
    def hops(s, a):
        x, y = round(a[0] * 1000), round(a[1] * 1000)
        for i in range(-s.k, s.k + 1):
            for j in range(-s.k, s.k + 1):
                for b in s.cell.get((x + i, y + j), []):
                    if b != a and dist(a, b) < s.gap: yield b
    def path(s, pts):
        out = []
        for p, q in zip(pts, pts[1:]):
            a, b = (min(s.n, key=lambda n: dist(n, r)) for r in (p, q)); best = {a: 0}; prev = {}; h = [(0, a)]
            while h:
                d, u = heapq.heappop(h)
                if u == b: break
                if d > best[u]: continue
                for v, w in [(v, dist(u, v)) for v in s.g[u]] + [(v, dist(u, v) * 4 + 30) for v in s.hops(u)]:
                    if d + w < best.get(v, 1e18): best[v] = d + w; prev[v] = u; heapq.heappush(h, (d + w, v))
            r = [b]
            while r[-1] != a: r.append(prev[r[-1]])
            out += r[::-1]
        return thin([list(p) for i, p in enumerate(out) if not i or p != out[i - 1]])
def thin(v, tol=6):
    if len(v) < 3: return v
    (ax, ay), (bx, by) = m(v[0]), m(v[-1]); dx, dy = bx - ax, by - ay; L = math.hypot(dx, dy)
    d = [abs((m(p)[0] - ax) * dy - (m(p)[1] - ay) * dx) / L if L else math.hypot(m(p)[0] - ax, m(p)[1] - ay) for p in v[1:-1]]
    i = max(range(len(d)), key=d.__getitem__)
    return [v[0], v[-1]] if d[i] < tol else thin(v[:i + 2], tol)[:-1] + thin(v[i + 1:], tol)

W = json.load(open('data/dadu-ctsp-water.geojson', encoding='utf-8')); N = []
# ---- reclaimed water: Shuinan plant, Huanzhong, Guangfu and Zhongke roads, relay station, Dongda Road, park reservoir
PLANT, RELAY, TANK = [120.6472, 24.1953], [120.6252, 24.2069], None
city = Net([e for e in load('u1') if e['tags'].get('name') in ('中科路', '廣福路', '環中路二段')])
outer = [PLANT] + city.path([[120.6466, 24.1962], [120.6431, 24.1961], [120.6442, 24.2016], RELAY])
print('reclaimed water, outside the park', round(length(outer)), 'm, published about 3500')
# figure 1.4-8 of the 2020 plan puts the reservoir (park parcel 11) at the end of a 2.1 km line that turns south at Dongda Road
park = Net(load('o3') + load('u1'))
inner = park.path([RELAY, [120.6125, 24.2101], [120.61085, 24.2043]]); TANK = inner[-1]
print('reclaimed water, inside the park', round(length(inner)), 'm, published about 2100')
feat(N, 'pipe-reuse-out', 'rpipe', '水湳再生水管（園區外）', 'LineString', outer, '兩條直徑 400 mm 的管線，從再生水廠沿環中路二段、廣福路、中科路送到園區東側，其中一段附掛在中科陸橋跨過筏子溪。', 管徑_mm='400 × 2', 長度_m='約 3,500', 位置精度=ROAD, 資料來源=P20)
feat(N, 'pipe-reuse-in', 'rpipe', '水湳再生水管（園區內）', 'LineString', inner, '由中科管理局埋設，從加壓站沿中科路往西，再轉南送往配水池。2023 年 3 月曾公告中科路南側的埋管工程。', 長度_m='約 2,100', 位置精度=ROAD, 資料來源=P20 + '；中科管理局施工公告')
feat(N, 'reuse-plant', 'reuse', '水湳再生水廠', 'Point', PLANT, '在水湳經貿園區北側的公 137 用地，每日可產 1 萬噸再生水，土建預留到 1.5 萬噸。', 位置精度=FIG, 資料來源=P20, _top=1)
feat(N, 'reuse-relay', 'reuse', '再生水加壓站（區界）', 'Point', RELAY, '中科路與西平北巷路口，是市府與中科管理局管線的分界。園區比水湳高，再生水在這裡再加壓。', 位置精度=FIG, 資料來源=P20, _top=1)
feat(N, 'reuse-tank', 'reuse', '再生水配水池（預定位置）', 'Point', TANK, '2020 年計畫書初步規劃在公 11 用地，附圖只標出大概位置。', 位置精度='示意位置，誤差可達數百公尺', 資料來源=P20, _top=1)
# ---- tap water: the 2005 plan takes it from the 1,500 mm main along Highway 10 and County Road 125
road = Net([e for e in load('u2') if set(e['tags'].get('ref', '').split(';')) & {'10', '125'} or e['tags'].get('name', '').startswith('圓環西路')], 380)
RING = [120.7091, 24.2503]
trunk = road.path([RING, [120.6754, 24.2413], [120.6503, 24.2272], [120.6462, 24.2226], [120.6291, 24.2062]])
print('tap water main', round(length(trunk)), 'm')
feat(N, 'pipe-tap', 'trunk', '豐原淨水場送水幹管（台 10 線、縣道 125）', 'LineString', trunk, '2005 年計畫寫明園區從台 10 線與縣道 125 既設的 1,500 mm 幹管取水，這條線依兩條公路繪製。2018 年報導另指豐原圓環到中科有一條 1,750 mm、長 13 公里的幹管，路徑未公開。', 管徑_mm=1500, 位置精度=ROAD, 資料來源=B05 + '；自由時報 2018-06-09')
for i, n, a, b in [('raw', '石岡壩到豐原淨水場（示意）', [120.76944, 24.28151], [120.76095, 24.27507]), ('ring', '豐原淨水場到豐原圓環（示意）', [120.76095, 24.27507], RING), ('shuinan', '水湳水資源回收中心到再生水廠（中水道，示意）', [120.65401, 24.17486], PLANT)]:
    feat(N, 'link-' + i, 'link', n, 'LineString', [a, b], '只表示水的去向，不是管線位置。', 位置精度=LINK, 資料來源={'raw': P23, 'ring': '自由時報 2018-06-09', 'shuinan': P20}[i])
WT = '園區都市計畫的自來水設施用地，用來設配水池與加壓設施。'
for i, r, ha in [('水1', [(790,116),(818,135),(795,168),(771,153),(780,139)], 2.41), ('水2', [(757,158),(764,161),(757,174),(749,169)], .29), ('水3', [(416,721),(480,740),(467.5,781),(451,776),(411,752)], 4.30), ('水4', [(277.5,771),(280.5,785),(271,805),(257.5,814),(242,804)], 1.33), ('水5', [(557,334.5),(581,354),(579,365.5),(562,379.5),(561,392.5),(554.5,409),(527,400),(543,351)], 4.29)]:
    zone(N, 'zone-' + i, 'wzone', f'自來水設施用地（{i}）', f12(r), WT, B05, ha)
zone(N, 'zone-科自6', 'wzone', '自來水事業用地（科自6）', f41([(584,760),(630,768),(616,815),(596,812),(572,777)]), '緊鄰台積電 F15B。', P23)
zone(N, 'zone-科自7', 'wzone', '自來水事業用地（科自7）', f41([(724,384),(846,408),(822,500),(808,490),(782,482),(776,452),(713,416)]), '供擴建二期使用。', P23, 3.30, 狀態='規劃中')
W['features'] = [f for f in W['features'] if f['id'] not in {x['id'] for x in N}] + N
json.dump(W, open('data/dadu-ctsp-water.geojson', 'w', encoding='utf-8', newline='\n'), ensure_ascii=False, separators=(',', ':'))

# ---- power
P = []; U4 = {e['id']: e for e in load('u4')}; O1 = {e['id']: e for e in load('o1')}
centre = lambda e: [round((e['bounds']['minlon'] + e['bounds']['maxlon']) / 2, 6), round((e['bounds']['minlat'] + e['bounds']['maxlat']) / 2, 6)]
for i, mem in enumerate(x for x in O1[18292760]['members'] if x['role'] == 'outer' and x.get('geometry')): feat(P, f'range-{i}', 'range', '中科台中園區範圍', 'LineString', geo(mem), 資料來源=OSM, _osm=1)
zone(P, 'zone-變1', 'pzone', '變電所用地（變1）', f12([(847.5,210),(863,220),(852.5,237),(837.5,227.5)]), '航太變電所所在的用地。', B05, .79)
zone(P, 'zone-變2', 'pplan', '變電所用地（變2）', f12([(635,324.5),(650,318),(658,337),(645,346)]), '2005 年計畫在園區北半部設航太、科甲兩座配電變電所。航太在變1，科甲推定在這裡。2024 年航照看不到變電所。', B05, .71, 狀態='未見設施')
zone(P, 'zone-變3', 'pzone', '變電所用地（變3）', f12([(332.5,774),(347.5,783),(306,850),(295,844),(262.5,819),(271,807.5),(290,819),(312.5,779),(322.5,787)]), '中科超高壓變電所所在的用地。', B05, 4.90)
zone(P, 'zone-科變4', 'pplan', '擴建二期變電所用地（科變4）', f41([(374,502),(404,510),(440,540),(386,682),(316,659)]), '台電將為擴建二期新建超高壓變電所與線路。計畫推估擴建二期用電 925 MW。', P23, 5.00, 狀態='規劃中')
feat(P, 'tunnel', 'ptunnel', '345 kV 電纜潛盾洞道施工段', 'Polygon', [geo(U4.get(1587544268) or O1.get(1587544268) or next(e for e in load('osm') if e['id'] == 1587544268))], '「港風～中科、橫山～中科」345 kV 地下電纜的洞道工程。分三個工區發包，第一工區 2025 年 1 月決標。洞道路線未公開，這裡只標出施工段用地。', 狀態='興建中', 位置精度=EXACT, 資料來源=OSM + '；政府電子採購網')
feat(P, 'es', 'ehv', '中科超高壓變電所', 'Point', centre(U4[504920947]), '園區的主要電源，為供應中科台中園區而建。把 345 kV 降為 161 kV，再送往配電變電所與園區大用戶。初期 3 台 500 MVA 主變壓器，終期規劃 6 台。', 電壓_kV='345／161', 位置精度=EXACT, 資料來源=f'{T6}、{T7}；{B05}；{OSM}', _top=2)
feat(P, 'hangtai', 'dsub', '航太變電所', 'Point', centre(U4[284229848]), '園區北側的配電變電所，以地下電纜接到中科超高壓變電所。', 電壓_kV='161／22.8', 位置精度=EXACT, 資料來源=f'{T6}、{T7}；{OSM}', _top=1)
feat(P, 'guoan', 'dsub', '國安變電所', 'Point', centre(U4[1025371866]), '園區西南側的配電變電所，早於中科超高壓變電所供應園區。', 電壓_kV='161／22.8', 位置精度=EXACT, 資料來源=f'{T6}；{OSM}', _top=1)
for i, n, k, d, src in [(504920946, '中港～中科 345 kV 線', 'l345', '第二路 345 kV 電源，讓園區在一路故障時仍有備援。', f'{T7}；{OSM}'), (341119373, '中火、后里～中科 345 kV 線', 'l345', '從台中發電廠與后里之間的 345 kV 幹線引入中科超高壓變電所。', f'{T6}；{OSM}'), (505580070, '161 kV 線（往國安）', 'l161', '架空線到國安變電所西側後轉入地下。', OSM)]:
    feat(P, f'line-{i}', k, n, 'LineString', geo(U4[i]), d, 電壓_kV=345 if k == 'l345' else 161, 位置精度=EXACT, 資料來源=src)
json.dump({'type': 'FeatureCollection', 'features': P}, open('data/dadu-ctsp-power.geojson', 'w', encoding='utf-8', newline='\n'), ensure_ascii=False, separators=(',', ':'))
print(len(N), 'water features,', len(P), 'power features')
