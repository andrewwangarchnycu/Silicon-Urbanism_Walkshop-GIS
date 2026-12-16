"""Build the Central Taiwan Science Park (Taichung Park) layers: buildings and water facilities.
usage: python tools/build_ctsp.py <dir>
<dir> holds Overpass results (out geom): o1.json = buildings, landuse, military areas, waterways and ponds in
24.185,120.585,24.24,120.66; o3.json = streets in the park; o4.json = main roads between the park and the Wu River.
Sewers, ponds and the discharge main are digitised from figures 1-5, 2-4 and 1-6 of the park's 2005 runoff
pollution plan (Central Taiwan Science Park Bureau) and fitted to today's streets; the fit error is printed."""
import json, math, sys, numpy as np
sys.stdout.reconfigure(encoding='utf-8')
D = sys.argv[1]; load = lambda n: json.load(open(f'{D}/{n}.json', encoding='utf-8'))['elements']
LAT0, LON0 = 24.21, 120.615; KX, KY = 111320 * math.cos(math.radians(LAT0)), 110780
xy = lambda lon, lat: ((lon - LON0) * KX, (lat - LAT0) * KY)
ll = lambda p: [round(float(p[0]) / KX + LON0, 6), round(float(p[1]) / KY + LAT0, 6)]
ones = lambda p: np.c_[np.array(p, float), np.ones(len(p))]
fit = lambda a, b: np.linalg.lstsq(ones(a), np.array(b, float), rcond=None)[0]

class Roads:
    def __init__(s, els):
        g = [[xy(p['lon'], p['lat']) for p in e['geometry']] for e in els if e['type'] == 'way' and 'highway' in e['tags']]
        seg = [(a, b) for q in g for a, b in zip(q, q[1:])]; s.A = np.array([a for a, _ in seg]); s.V = np.array([b for _, b in seg]) - s.A; s.L = (s.V ** 2).sum(1) + 1e-9
    def near(s, p):
        q = s.A + np.clip(((p - s.A) * s.V).sum(1) / s.L, 0, 1)[:, None] * s.V; d = ((q - p) ** 2).sum(1); i = d.argmin(); return q[i], math.sqrt(d[i])
def dense(v, n): return [(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n) for a, b in zip(v, v[1:]) for k in range(n)] + [v[-1]]
def icp(M, pts, roads, start, floor, name):
    for i in range(60):
        r = [roads.near(p) for p in ones(pts) @ M]; ok = [d < max(floor, start - i * 6) for _, d in r]
        M = fit([p for p, o in zip(pts, ok) if o], [q for (q, _), o in zip(r, ok) if o])
    d = [roads.near(p)[1] for p in ones(pts) @ M]; print(name, 'median', round(float(np.median(d)), 1), 'm, p90', round(float(np.percentile(d, 90)), 1), 'm'); return M

# ---- figure 1-5: sewers (pipe diameter in mm, points in figure pixels)
SEWER = [(1200, [(672,1152),(722,952),(837,983),(932,1016)]), (1200, [(690,1163),(870,1216),(932,1016)]), (1800, [(932,1016),(948,962),(975,885),(1000,830),(1032,775)]),
 (500, [(1032,775),(1096,657)]), (500, [(837,983),(880,905),(905,825),(930,775),(960,725),(985,680),(1000,668),(1045,661),(1060,655),(1070,642)]),
 (400, [(778,781),(905,826)]), (400, [(1096,657),(1165,540)]), (400, [(582,1163),(600,1149),(625,1143),(650,1147),(690,1163)]), (400, [(735,1347),(750,1295),(782,1196)]),
 (300, [(1165,540),(1212,472),(1252,416)]), (300, [(1070,642),(1057,580),(1060,565),(1150,432),(1212,472),(1245,500),(1205,570),(1176,620),(1173,655),(1152,687),(1096,657),(1070,642)]),
 (300, [(932,1016),(1037,1050),(1062,960),(1010,932)]), (300, [(1062,960),(1104,987)])]
M0 = fit([(722,952),(932,1016),(870,1216),(672,1152)], [xy(*p) for p in [(120.61253,24.20996),(120.61908,24.20832),(120.61714,24.20289),(120.61096,24.20439)]])
M15 = icp(M0, [p for i, (_, v) in enumerate(SEWER) if i not in (8, 11, 12) for p in dense(v, 8)], Roads(load('o3')), 160, 35, 'sewers (fig 1-5)')
f15 = lambda v: [ll(p) for p in ones(v) @ M15]
# ---- figure 2-4 shares the park outline with figure 1-5
M24 = fit([(294,967),(1183,135),(1311,227),(267,1166),(908,1274),(1046,1017),(384,1194),(1052,480),(1135,779)], [(331,1152),(1180,358),(1307,447),(305,1341),(919,1443),(1055,1200),(418,1369),(1058,700),(1140,968)])
f24 = lambda v: f15((ones(v) @ M24)[:, :2])[0]
# ---- figure 1-6: 1:50,000 sheet with a 10 km TWD67 grid, then fitted to the main roads
def tm2(E, N):
    a = 6378137.0; f = 1 / 298.257222101; e2 = f * (2 - f); k = .9999; ep = e2 / (1 - e2)
    mu = N / k / (a * (1 - e2/4 - 3*e2**2/64 - 5*e2**3/256)); e1 = (1 - math.sqrt(1 - e2)) / (1 + math.sqrt(1 - e2))
    p = mu + (3*e1/2 - 27*e1**3/32) * math.sin(2*mu) + (21*e1**2/16) * math.sin(4*mu) + 151*e1**3/96 * math.sin(6*mu)
    C = ep * math.cos(p)**2; T = math.tan(p)**2; n = a / math.sqrt(1 - e2*math.sin(p)**2); R = a*(1 - e2) / (1 - e2*math.sin(p)**2)**1.5; d = (E - 250000) / (n*k)
    return 121 + math.degrees((d - (1 + 2*T + C)*d**3/6) / math.cos(p)), math.degrees(p - n*math.tan(p)/R * (d**2/2 - (5 + 3*T + 10*C - 4*C*C - 9*ep)*d**4/24))
sheet = lambda x, y: xy(*tm2(210000 + (x - 1760) * 10000/1602 + 828, 2680000 - (y - 793) * 10000/1602 - 207))
MAIN = [(1928,1035),(1990,1030),(1978,1100),(1960,1160),(1930,1210),(1890,1330),(1828,1500),(1908,1530),(1910,1570),(1870,1655),(1828,1750),(1838,1785),(1827,1835),(1803,1858),(1800,1905),(1810,1945),(1772,2070),(1763,2190),(1745,2225),(1707,2390),(1692,2435),(1670,2490),(1647,2520),(1640,2560),(1652,2610),(1658,2665),(1673,2710),(1643,2785),(1647,2823),(1480,2765),(1402,2730),(1340,2742),(1232,2760),(1215,2740),(1210,2655),(1140,2620),(1030,2565),(910,2490),(885,2440),(877,2395),(838,2415),(800,2393)]
grid = [(0,0),(1000,0),(0,1000)]; R4 = Roads(load('o4')); G0 = fit([(1500,1000),(2000,1000),(1500,2800)], [sheet(1500,1000), sheet(2000,1000), sheet(1500,2800)])
d0 = [R4.near(p)[1] for p in ones(dense(MAIN, 5)) @ G0]; print('main (fig 1-6) by grid only: median', round(float(np.median(d0))), 'm')
M16 = icp(G0, dense(MAIN[3:38], 5), R4, 400, 150, 'main (fig 1-6)')
main = [ll(p) for p in ones(MAIN) @ M16]

OUT, MOUTH = [120.5395, 24.1333], [120.5360, 24.1331]
WWTP = f15([(1095, 800)])[0]; JUNCTION = [120.61253, 24.20996]
plan = lambda x, y: ll((xy(*JUNCTION)[0] + (x - 1945) * 2.02, xy(*JUNCTION)[1] - (y - 935) * 2.02))  # 2023 plan, figure 4-1
B05, B16, P23, EPB, NEWS, OSM = '中科管理局 2005 逕流廢水削減計畫', '中科管理局 2016 環境保護監督小組簡報', '中科擴建二期細部計畫書', '臺中市環保局 111 年烏溪流域報告', '臺中市水利局，工商時報 2024-12-19', 'OpenStreetMap'
EXACT, FIG, EST = '現有地物位置', '由附圖推算，誤差約數十公尺', '示意位置，誤差可達數百公尺'
W = []
def pt(i, kind, name, at, text, src, acc, **k): W.append({'type': 'Feature', 'id': i, 'properties': {'name': name, '_k': kind, '說明': text, **k, '位置精度': acc, '資料來源': src, '_top': 2 if kind == 'out' else 1}, 'geometry': {'type': 'Point', 'coordinates': at}})
def ln(i, kind, name, v, text, src, acc, **k): W.append({'type': 'Feature', 'id': i, 'properties': {'name': name, '_k': kind, '說明': text, **k, '位置精度': acc, '資料來源': src}, 'geometry': {'type': 'LineString', 'coordinates': v}})
pt('outfall', 'out', '中科台中園區放流口', OUT, '園區放流水經專管送到烏溪右岸，再由短水道流入烏溪。2022 年 1–10 月平均每日排放 85,997 立方公尺。', EPB + '；' + B16, FIG)
pt('wwtp', 'plant', '台中園區污水處理廠', WWTP, '處理園區廠商的廢污水，放流水以直徑 2,400 mm 專管送往烏溪。', B05, FIG)
pt('wwtp2', 'plan', '擴建二期污水處理廠（規劃）', plan(1867, 881), '環保設施用地「科環3」。處理後的放流水規劃沿中科路、科雅路接入台中園區既有管線。', P23, FIG)
for i, n, at, ha, m3, to in [('n','北',(1140,685),115.17,129032,'林厝支線三'),('a','A',(1074,790),26.13,17344,'林厝支線二'),('e1','東1',(1053,952),74.69,94236,'林厝支線二'),('b','B',(930,1060),67.80,47072,'大社支線'),('c','C',(887,1133),11.07,17448,'大社支線'),('d','D',(904,1240),25.22,16216,'大社支線'),('w','西',(558,1140),86.25,87406,'下林厝坑支線'),('e','E',(733,700),1.34,2722,'林厝分線')]:
    pt('pond-' + i, 'pond', f'{n}滯洪沉砂池', f24([at]), '收集園區雨水並減緩洪峰，再排入下游水路。數字為 2005 年設計值，現況可能不同。', B05, FIG, **{'集水面積_公頃': ha, '滯洪設計量_m3': m3, '排入水路': to})
pt('pond-18', 'plan', '擴建二期滯洪池公園（規劃）', plan(1958, 795), '公園用地「科公18」約 4.65 公頃，約九成面積兼作滯洪池。', P23, FIG)
pt('intake-shigang', 'intake', '石岡壩（大甲溪取水）', [120.76944, 24.28151], '豐原淨水場的水源。查到的文件裡，園區沒有自設的河川取水口，而是使用自來水。', P23 + '；' + OSM, EXACT)
pt('plant-fengyuan', 'supply', '豐原淨水場', [120.76095, 24.27507], '2005 年計畫由台 10 線與縣道 125 的豐原送水幹管（直徑 1,500 mm）引水到園區。出廠到豐原圓環一段的管線路徑未公開。', B05 + '；' + OSM, EXACT)
pt('plant-liyutan', 'supply', '鯉魚潭給水廠', [120.72994, 24.32169], '與豐原淨水場同為臺中地區的主要自來水來源。', P23 + '；' + OSM, EXACT)
pt('tower', 'supply', '中科水塔', [120.6013, 24.1994], '園區西南側的水塔。', OSM, EXACT)
pt('supply-6', 'supply', '自來水事業用地（科自6）', plan(1790, 835), '都市計畫劃設的自來水設施用地，緊鄰台積電 F15B。', P23, FIG)
pt('supply-7', 'plan', '擴建二期自來水事業用地（科自7）', plan(1983, 452), '約 3.30 公頃，供擴建二期自來水設施使用。', P23, FIG)
pt('reuse-shuinan', 'reuse', '水湳水資源回收中心（再生水）', [120.65401, 24.17486], '2024 年 10 月起供應中科再生水，每日約 1 萬噸。處理後的水先經中水道送到水湳園區北側的再生水廠，再加壓送往中科。', NEWS + '；' + OSM, EXACT)
for i, n, at in [('reuse-futian','福田水資源回收中心',[120.65939,24.10712]),('reuse-wenshan','文山水資源回收中心',[120.61696,24.14063]),('reuse-fengyuan','豐原水資源回收中心',[120.72253,24.23492])]:
    pt(i, 'plan', n + '（規劃來源）', at, '擴建二期計畫書列為未來可調配的再生水來源。', P23 + '；' + OSM, EXACT)
pt('mon-up', 'mon', '水質監測：大度橋（上游）', [120.5819, 24.1060], '放流口上游的對照測站。', B16, EXACT)
pt('mon-mix', 'mon', '水質監測：放流口與烏溪匯流處', MOUTH, '放流水進入烏溪後的測站。', B16, FIG)
pt('mon-down', 'mon', '水質監測：放流口下游約 1 公里', [120.5286, 24.1394], '追蹤放流水進入烏溪後的變化。', B16, EST)
ln('main', 'main', '放流專管（預計路線）', [WWTP] + main + [OUT], '2005 年的預計路線，大致沿縣道 125 與台 1 乙線。實際埋設位置可能不同，不可作為開挖依據。', B05, FIG, **{'管徑_mm': 2400})
ln('outch', 'ditch', '放流水道', [OUT, [120.5380, 24.1331], [120.5368, 24.1328], MOUTH], '從堤防邊通往烏溪的短水道。', '內政部國土測繪中心；' + B16, EXACT)
for n, (mm, v) in enumerate(SEWER): ln(f'sewer-{n+1}', 'sewer', f'污水收集管 {mm} mm', f15(v), '把廠商廢污水送往污水處理廠的園區管線。2005 年配置圖，現況可能不同。', B05, FIG, **{'管徑_mm': mm})

o1 = load('o1'); geo = lambda g: [[round(p['lon'], 6), round(p['lat'], 6)] for p in g]
KIND = {'river': '河川', 'stream': '野溪', 'canal': '圳路', 'drain': '排水路', 'ditch': '溝渠'}; n = 0
for e in o1:
    t = e['tags']
    if e['type'] == 'way' and t.get('waterway') in KIND and any(120.597 < p['lon'] < 120.642 and 24.186 < p['lat'] < 24.232 for p in e['geometry']):
        W.append({'type': 'Feature', 'id': f'w{e["id"]}', 'properties': {'name': t.get('name', '未命名水路'), '_k': 'ditch', '_osm': 1, '水路類型': KIND[t['waterway']], **({'加蓋或地下': '是'} if t.get('tunnel') not in (None, 'no') else {}), '資料來源': OSM}, 'geometry': {'type': 'LineString', 'coordinates': geo(e['geometry'])}}); n += 1
print('waterways', n)

# ---- buildings
def rings(e):
    if e['type'] == 'way': return [geo(e['geometry'])], []
    res = {'outer': [], 'inner': []}
    for role in res:
        left = [geo(m['geometry']) for m in e['members'] if m['role'] == role and 'geometry' in m]
        while left:
            r = left.pop(0)
            while r[0] != r[-1]:
                for i, s in enumerate(left):
                    if s[0] == r[-1]: r += s[1:]
                    elif s[-1] == r[-1]: r += s[::-1][1:]
                    else: continue
                    left.pop(i); break
                else: break
            if r[0] == r[-1] and len(r) > 3: res[role].append(r)
    return res['outer'], res['inner']
def inside(p, r):
    c = False
    for (x1, y1), (x2, y2) in zip(r, r[1:]):
        if (y1 > p[1]) != (y2 > p[1]) and p[0] < (x2 - x1) * (p[1] - y1) / (y2 - y1) + x1: c = not c
    return c
def dist(p, r):
    P = np.array(xy(*p)); q = np.array([xy(*v) for v in r]); V = np.diff(q, axis=0); t = np.clip(((P - q[:-1]) * V).sum(1) / ((V ** 2).sum(1) + 1e-9), 0, 1); return float(np.sqrt(((q[:-1] + t[:, None] * V - P) ** 2).sum(1)).min())
byid = {f'{e["type"][0]}{e["id"]}': e for e in o1}; area = lambda k: rings(byid[k])[0]
SITES = {'F15A': ('台積電 F15A 廠區', 'w376233947'), 'F15B': ('台積電 F15B 廠區', 'w569542645'), 'AP5': ('台積電先進封測五廠廠區', 'w1334435689'), 'F25': ('台積電 F25 新廠工地（原高爾夫球場）', 'w299681689')}
park = [r for k in ('r18292760', 'r18292761') for r in area(k)] if 'r18292760' in byid else []
mil = [r for e in o1 if ('military' in e['tags'] or e['tags'].get('landuse') == 'military') and e['type'] != 'node' for r in rings(e)[0]]
near = park + [r for _, k in SITES.values() for r in area(k)] + [r for k in ('w649329236', 'w649329237', 'w827659591', 'w827659592') for r in area(k)]
B = []; cnt = {}
for key, (name, k) in SITES.items():
    if key == 'F25':
        for r in area(k): B.append({'type': 'Feature', 'id': 'site-F25', 'properties': {'name': name, '_k': 'work', '狀態': '興建中', '說明': '原為高爾夫球場，現為台積電新廠工地。正射影像可能仍是施工前的球場。', '資料來源': OSM + '；步行工作坊'}, 'geometry': {'type': 'Polygon', 'coordinates': [r]}})
        continue
    for r in area(k): B.append({'type': 'Feature', 'id': 'site-' + key, 'properties': {'name': name, '_k': 'site', '資料來源': OSM}, 'geometry': {'type': 'LineString', 'coordinates': r}})
for e in o1:
    t = e['tags']
    if e['type'] == 'node' or 'building' not in t or t['building'] in ('roof', 'no'): continue
    outer, inner = rings(e)
    for r in outer:
        c = [sum(p[0] for p in r[:-1]) / (len(r) - 1), sum(p[1] for p in r[:-1]) / (len(r) - 1)]
        if any(inside(c, m) for m in mil): cnt['military, left out'] = cnt.get('military, left out', 0) + 1; continue
        site = next((s for s, (_, k) in SITES.items() if any(inside(c, q) for q in area(k))), None); name = t.get('name', '')
        if site == 'F25' and not name: continue  # former golf club, now a construction site
        tsmc = site or '台積電' in name; own = any(inside(c, q) for q in near)
        if not tsmc and not own and min(dist(c, q) for q in near) > 300: continue
        kind = 'tsmc' if tsmc else 'park' if own else 'near'; cnt[kind] = cnt.get(kind, 0) + 1
        lv = t.get('building:levels', ''); h = t.get('height', '').replace('m', '').strip()
        known = float(h) if h.replace('.', '').isdigit() else float(lv) * 3.6 if lv.replace('.', '').isdigit() else None
        fab = t['building'] in ('industrial', 'construction') or 'CUP' in name
        p = {'name': name or (f'台積電 {site} 附屬建物' if site else '園區建物' if own else '周邊建物'), '_k': kind, '_h': round(known or (26 if tsmc and fab else 18 if fab else 10), 1)}
        if lv: p['樓層'] = lv
        if t['building'] == 'construction': p['狀態'] = '興建中'
        p['立體高度'] = '依樓層或高度資料' if known else '示意，非實測'; p['資料來源'] = OSM
        B.append({'type': 'Feature', 'id': f'{e["type"][0]}{e["id"]}', 'properties': p, 'geometry': {'type': 'Polygon', 'coordinates': [r] + [i for i in inner if inside(i[0], r)]}})
print('buildings', cnt)
for f, x in (('water', W), ('buildings', B)):
    with open(f'data/dadu-ctsp-{f}.geojson', 'w', encoding='utf-8', newline='\n') as o: json.dump({'type': 'FeatureCollection', 'features': x}, o, ensure_ascii=False, separators=(',', ':'))
    print(f, len(x))
print('names', sorted({f['properties']['name'] for f in B + W}))
for f in W:
    if f['geometry']['type'] == 'Point': print(f['id'], f['geometry']['coordinates'])
