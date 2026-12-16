"""Build the central Taiwan power layers: plants, substations and lines (dadu-power) and plant sites and
buildings (dadu-power-buildings).
usage: python tools/build_power.py <dir>
<dir> holds Overpass results (out geom): p1.json = power=plant and power=substation; p2.json, p4.json = power=line and
power=cable; p3.json = everything around Taichung Power Plant; p5.json = boundaries of Taichung, Changhua, Nantou and
Miaoli; p6a.json = wind farms. Capacities come from Taipower's generating unit feed
(https://service.taipower.com.tw/data/opendata/apply/file/d006001/001.json), read on 2026-12-16."""
import json, math, sys
sys.stdout.reconfigure(encoding='utf-8')
D = sys.argv[1]; load = lambda n: json.load(open(f'{D}/{n}.json', encoding='utf-8'))['elements']
OSM, FEED = 'OpenStreetMap', '台電即時機組資料（2026-12-16）'
EXACT, SKETCH = '現有地物位置', '依 2024 年航照描繪，誤差約 10–20 公尺'
GUESS = '示意，非實測'
eid = lambda e: e['type'][0] + str(e['id'])
r5 = lambda p: [round(p[0], 5), round(p[1], 5)]

# ---- the four counties; the radar station on Leshan is a military site, so its supply is left out
COUNTY = {r['tags']['name']: [(a, b) for m in r['members'] if m['type'] == 'way' and m['role'] == 'outer'
          for a, b in zip(m['geometry'], m['geometry'][1:])] for r in load('p5')}
def county(x, y):
    for n, S in COUNTY.items():
        c = False
        for a, b in S:
            if (a['lat'] > y) != (b['lat'] > y) and x < (b['lon'] - a['lon']) * (y - a['lat']) / (b['lat'] - a['lat']) + a['lon']: c = not c
        if c: return n
MIL = (121.071, 24.5)
military = lambda x, y: math.hypot((x - MIL[0]) * 101400, (y - MIL[1]) * 110780) < 1500
def rings(e):
    if 'geometry' in e: return [[r5((p['lon'], p['lat'])) for p in e['geometry']]]
    parts = [[r5((p['lon'], p['lat'])) for p in m['geometry']] for m in e.get('members', []) if m.get('geometry') and m['role'] in ('outer', '')]
    out = []
    while parts:
        r = parts.pop(0); go = True
        while r[0] != r[-1] and go:
            go = False
            for i, q in enumerate(parts):
                if q[0] == r[-1] or q[-1] == r[-1]: r = r + (q if q[0] == r[-1] else q[::-1])[1:]; parts.pop(i); go = True; break
        if len(r) > 3 and r[0] == r[-1]: out.append(r)
    return out
def mid(e):
    if 'lat' in e: return r5((e['lon'], e['lat']))
    b = e['bounds']; return r5(((b['minlon'] + b['maxlon']) / 2, (b['minlat'] + b['maxlat']) / 2))
def thin(v, tol=10):
    """Douglas-Peucker, tolerance in metres."""
    if len(v) < 3: return v
    (ax, ay), (bx, by) = v[0], v[-1]; kx, ky = 101400, 110780; dx, dy = (bx - ax) * kx, (by - ay) * ky; L = math.hypot(dx, dy)
    d = [abs((x - ax) * kx * dy - (y - ay) * ky * dx) / L if L else math.hypot((x - ax) * kx, (y - ay) * ky) for x, y in v[1:-1]]
    i = max(range(len(d)), key=d.__getitem__)
    return [v[0], v[-1]] if d[i] < tol else thin(v[:i + 2], tol)[:-1] + thin(v[i + 1:], tol)
out = []
def feat(id, g, c, name, k, **p): out.append({'type': 'Feature', 'id': id, 'geometry': {'type': g, 'coordinates': c}, 'properties': {'name': name, **{a: b for a, b in p.items() if b is not None}, '_k': k}})

# ---- plants: id, OSM object or [lon, lat], name, kind, MW, description, extra source, position note
WIKI = '維基百科'
PLANT = [
 ('taichung', 'w200691649', '台中發電廠', 'coal', 5978, '臺灣中部最大的電廠，燃煤為主，正在以氣換煤。燃煤 3 至 10 號機共 4,400 MW；燃氣 1 號機 1,298 MW；備用氣渦輪機 280 MW。燃煤 1、2 號機已於 2026 年 10 月 1 日除役拆除。燃氣 2 號機已併網試運轉，未計入容量。冷卻用海水。', '中央社與中華日報（2026）、維基百科'),
 ('tongxiao', 'w181171613', '通霄發電廠', 'gas', 3180, '苗栗海岸的燃氣複循環電廠。', None),
 ('xingyuan', 'w915269327', '星元電廠', 'gas', 549, '彰濱工業區的民營燃氣電廠。', None),
 ('xingneng', 'w915288818', '星能彰濱電廠（星彰）', 'gas', 507, '彰濱工業區的民營燃氣電廠。', None),
 ('deji', [121.16528, 24.25417], '大甲溪發電廠：德基', 'hydro', 234, '大甲溪梯級發電的最上游。德基水庫蓄水發電，尾水由青山壩接住，再往下游發電。', WIKI),
 ('qingshan', 'w202162591', '大甲溪發電廠：青山', 'hydro', 368, '地下電廠，引青山壩的水發電。2004 年七二水災淹水停擺，2015 年起試運轉。', WIKI, '由開關場位置推定'),
 ('guguan', 'w513486768', '大甲溪發電廠：谷關', 'hydro', 218, '2001 年桃芝颱風毀損，2008 年復建完成。', WIKI),
 ('tianlun', 'w292500014', '大甲溪發電廠：天輪', 'hydro', 195, '大甲溪各電廠的集中控制中心。天輪壩引水發電，1952 年完工。', WIKI),
 ('maan', [120.84, 24.1825], '大甲溪發電廠：馬鞍', 'hydro', 133, '大甲溪主流上最下游的大型機組。尾水放入天輪後池，再供石岡壩的灌溉與公共用水。', WIKI),
 ('sheliao', 'w266319475', '大甲溪發電廠：社寮角', 'hydro', None, '大甲溪沿線的小型水力電廠。', None),
 ('zhuolan', [120.88139, 24.34972], '卓蘭發電廠', 'hydro', 80, '士林攔河堰引大安溪的水發電，尾水存入鯉魚潭水庫。', WIKI),
 ('jingshan', 'w1232833236', '卓蘭發電廠：景山', 'hydro', 4, '利用鯉魚潭水庫放水發電，尾水回到溢洪道下游。', WIKI),
 ('wanda', 'w172736809', '萬大發電廠', 'hydro', 56, '濁水溪上游的水力電廠。', None),
 ('songlin', 'w512888260', '萬大發電廠：松林', 'hydro', 21, '萬大電廠下游的分廠。', None),
 ('daguan1', 'w976767036', '大觀一廠', 'hydro', 110, '日月潭水力發電的主力，日治時期完工。', None),
 ('daguan2', 'w1105678337', '大觀二廠', 'pump', 1000, '抽蓄電廠。以日月潭為上池，電力有餘時抽水上山，需要時放水發電。', None),
 ('mingtan', 'w515759430', '明潭發電廠', 'pump', 1602, '臺灣最大的抽蓄電廠。以日月潭為上池，水里溪的明潭水庫為下池。', None),
 ('jugong', 'w225470941', '明潭發電廠：鉅工', 'hydro', 44, '日治時期的日月潭第二發電所。', None),
 ('beishan', 'w380570208', '明潭發電廠：北山', 'hydro', None, '南港溪的小型水力機組。', None),
 ('mingjian', 'w519033087', '名間水力發電廠', 'hydro', None, '濁水溪的水力電廠。', None),
 ('zhuoshui', 'w1275525993', '明潭發電廠：濁水', 'hydro', 3.67, '濁水溪灌溉圳路上的小水力機組。', None),
 ('nanan2', 'w1263827104', '明潭發電廠：南岸二', 'hydro', 3.5, '集集攔河堰南岸渠道的小水力機組。', None),
 ('greater1', 'w1333770360', '大彰化離岸風場一（沃一風）', 'wind', 605, '彰化外海的離岸風場。點位是風場範圍的中心。', None),
 ('greater2a', 'w1459169021', '大彰化離岸風場二 a（沃二風）', 'wind', 295, '彰化外海的離岸風場。點位是風場範圍的中心。', None),
 ('formosa2', 'w1343875947', '海能離岸風場', 'wind', 376, '苗栗外海的離岸風場。點位是風場範圍的中心。', None),
 ('formosa1', 'r13131412', '海洋竹南離岸風場', 'wind', 128, '臺灣第一座商轉的離岸風場。點位是風場範圍的中心。', None),
 ('tcport', 'r13131411', '臺中港風力發電站', 'wind', 35, '臺中港沿岸的風機群。點位是機群範圍的中心。', None),
 ('wanggong', 'r13131410', '王功風力發電站', 'wind', 23, '彰化芳苑海岸的風機群。點位是機群範圍的中心。', None),
 ('changbinpv', 'w840955021', '台電彰濱太陽光電廠', 'solar', 100, '彰濱工業區的地面型太陽光電。', None),
 ('lunwei12', 'w933153632', '崙尾東一、二號太陽光電廠', 'solar', 181, '彰濱的海上型太陽光電，容量為直流峰值（MWp）。', None),
 ('lunwei3', 'w1585924904', '崙尾東三號太陽光電廠', 'solar', 67.3, '彰濱的太陽光電，容量為直流峰值（MWp）。', None),
 ('lunwei4', 'w1086384134', '崙尾東四號太陽光電廠', 'solar', 192.3, '彰濱的太陽光電，容量為直流峰值（MWp）。', None),
 ('tccgreen', 'w1068991133', '台泥綠能彰濱基地', 'solar', 17.28, '太陽光電與風力並用。', None),
 ('longjing', 'w996796345', '台電龍井太陽光電', 'solar', None, '台中發電廠東側的太陽光電。', None),
 ('rawpv', 'w996796344', '台中電廠生水池太陽光電', 'solar', None, '架在電廠生水池上的太陽光電。', None),
 ('houli', 'w682011892', '后里垃圾焚化廠', 'other', None, '焚燒垃圾並回收熱能發電。', None),
 ('waipu', 'w1101596093', '外埔綠能生態園區', 'other', None, '以廚餘等生質料源發電。', None)]
FEEDS = {'taichung', 'tongxiao', 'xingyuan', 'xingneng', 'deji', 'qingshan', 'guguan', 'tianlun', 'maan', 'zhuolan', 'wanda', 'songlin', 'daguan1', 'daguan2', 'mingtan', 'jugong', 'greater1', 'greater2a', 'formosa2', 'formosa1', 'tcport', 'wanggong', 'changbinpv'}
FUEL = {'coal': '燃煤、燃氣', 'gas': '燃氣', 'hydro': '水力', 'pump': '抽蓄水力', 'wind': '風力', 'solar': '太陽光電', 'other': '廢棄物、生質能'}
P1 = {eid(e): e for n in ('p1', 'p6a') for e in load(n)}
for id, ref, name, k, mw, d, src, *pos in PLANT:
    s = [FEED] if id in FEEDS else []
    if isinstance(ref, str): s.append(OSM)
    if src: s.append(src)
    feat(id, 'Point', mid(P1[ref]) if isinstance(ref, str) else ref, name, k, 發電方式=FUEL[k], 裝置容量_MW=mw, 說明=d, 位置精度=pos[0] if pos else EXACT if isinstance(ref, str) else '概略位置', 資料來源='、'.join(s), _mw=mw or 1)

# ---- substations
KIND = {'ehv': '超高壓變電所（345 kV）', 'psub': '一次變電所（161／69 kV）', 'dsub': '配電與二次變電所'}
NOT = ('配電室', '自用變電站', '開關場', '高壓電塔', '變電所用地', '配電場', '充電站', '中繼', '發電廠', '雷達')
seen, sites = set(), []
for e in P1.values():
    t = e['tags']; n = t.get('name', '')
    if t.get('power') != 'substation' or not n or n == '變電所' or any(w in n for w in NOT): continue
    c = mid(e); n = n.split('(')[0]
    if not county(*c) or military(*c) or n in seen: continue
    seen.add(n); k = 'ehv' if '超高壓' in n or n == '義和開閉所' else 'psub' if '一次' in n else 'dsub'
    kv = '／'.join(str(int(v) // 1000) if int(v) % 1000 == 0 else v for v in t.get('voltage', '').split(';') if v.isdigit()) or None
    feat(eid(e), 'Point', c, n, k, 類型=KIND[k] if not ('鐵' in n or 'BSS' in t['name'] or '鋼鐵' in n) else '專用變電站', 電壓_kV=kv, 位置精度=EXACT, 資料來源=OSM, _osm=1)
    if k == 'ehv': sites.append((e, n, 'ehv'))

# ---- lines
n = 0
for e in {e['id']: e for f in ('p2', 'p4') for e in load(f)}.values():
    t = e['tags']; g = rings(e)[0]
    if not any(county(*p) for p in g[::max(1, len(g) // 6)] + g[-1:]) or any(military(*p) for p in g) or '樂山' in t.get('name', '') or '行動電話' in t.get('name', ''): continue
    v = max([int(x) // 1000 for x in t.get('voltage', '').split(';') if x.isdigit()] or [0]); k = {345: 'l345', 161: 'l161', 69: 'l69'}.get(v, 'lx')
    cable = t['power'] == 'cable'; n += 1
    feat(eid(e), 'LineString', thin(g), t.get('name', '').rstrip('。') or (f'{v} kV ' if v else '') + ('電纜' if cable else '輸電線'), k, 電壓_kV=v or None, 型式='電纜' if cable else '架空線', 資料來源=OSM, _osm=1, _c=int(cable) or None)
print(len(PLANT), 'plants', len(seen), 'substations', n, 'lines')
json.dump({'type': 'FeatureCollection', 'features': out}, open('data/dadu-power.geojson', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))

# ---- sites and buildings
power, out = out, []
for id, ref, name, k, *_ in PLANT:
    if isinstance(ref, str) and k != 'wind' and id != 'qingshan':
        for i, r in enumerate(rings(P1[ref])): feat(f'site-{id}' + (f'-{i}' if i else ''), 'Polygon', [r], name, 'site', 位置精度=EXACT, 資料來源=OSM, _osm=1)
for e, nm, k in sites:
    for i, r in enumerate(rings(e)): feat(f'sub-{eid(e)}' + (f'-{i}' if i else ''), 'Polygon', [r], nm, k, 類型=KIND['ehv'], 位置精度=EXACT, 資料來源=OSM, _osm=1)
P3 = {e['id']: e for e in load('p3') if e['type'] == 'way'}
SITE = [({'lon': a[0], 'lat': a[1]}, {'lon': b[0], 'lat': b[1]}) for r in rings(P1['w200691649']) for a, b in zip(r, r[1:])]
def inside(e):
    x, y = mid(e); return sum((a['lat'] > y) != (b['lat'] > y) and x < (b['lon'] - a['lon']) * (y - a['lat']) / (b['lat'] - a['lat']) + a['lon'] for a, b in SITE) % 2
BOILER = {346811596, 346811606, 346811600, 346811604, 346811598, 346811595, 346811608, 346811602}
BOIL = '燃煤 1 至 8 號機的鍋爐房之一。1、2 號機已於 2026 年 10 月 1 日除役拆除；圖資未標示各棟機組編號。'
def bld(id, r, name, k, h, pos=EXACT, src=OSM, **p): feat(id, 'Polygon', [r], name, k, **p, 立體高度=GUESS, 位置精度=pos, 資料來源=src, _h=h)
for i, e in P3.items():
    t = e['tags']; m = t.get('man_made')
    if not inside(e) or e['geometry'][0] != e['geometry'][-1]: continue
    r = rings(e)[0]; id = f'w{i}'
    if m == 'chimney': bld(id, r, '煙囪', 'stack', 250, _osm=1)
    elif m == 'storage_tank': bld(id, r, '儲槽', 'tank', 18, _osm=1)
    elif m == 'bunker_silo': feat(id, 'Polygon', [r], '煤場', 'yard', 位置精度=EXACT, 資料來源=OSM, _osm=1)
    elif i in BOILER: bld(id, r, '燃煤機組鍋爐房', 'coal', 75, _osm=1, 說明=BOIL)
    elif i == 346811593: bld(id, r, '燃煤機組汽機房', 'coal', 35, _osm=1)
    elif 'building' in t: bld(id, r, '電廠建物', 'aux', 25, _osm=1)
# ---- drawn over the 2024 aerial photo: image pixels, top left 120.4685, 24.2225, zoom 17
N = 2 ** 17 * 256
def px(v):
    X = (120.4685 + 180) / 360 * N; Y = (1 - math.asinh(math.tan(math.radians(24.2225))) / math.pi) / 2 * N
    r = [r5(((X + x) / N * 360 - 180, math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * (Y + y) / N)))))) for x, y in v]; return r + r[:1]
NLSC = '內政部國土測繪中心正射影像'
GAS = '燃氣複循環機組的廠房，每部約 1,300 MW。1 號機已於 2026 年供電，2 號機試運轉中。航照為施工期間所攝。'
for id, v, name, k, h, d in [
    ('tp-hall910', [(388,182),(558,243),(545,278),(378,217)], '燃煤 9、10 號機汽機房', 'coal', 35, None),
    ('tp-u910a', [(376,222),(424,239),(398,312),(352,294)], '燃煤 9、10 號機鍋爐房', 'coal', 75, None),
    ('tp-u910b', [(478,262),(524,278),(500,348),(456,330)], '燃煤 9、10 號機鍋爐房', 'coal', 75, None),
    ('tp-u910c', [(352,297),(396,313),(382,363),(337,346)], '燃煤 9、10 號機廢氣處理設備', 'aux', 30, None),
    ('tp-u910d', [(447,330),(498,349),(481,398),(432,379)], '燃煤 9、10 號機廢氣處理設備', 'aux', 30, None),
    ('tp-gas1', [(188,668),(236,682),(204,766),(155,748)], '燃氣新機組廠房', 'gas', 35, GAS),
    ('tp-gas2', [(290,698),(332,712),(304,788),(260,772)], '燃氣新機組廠房', 'gas', 35, GAS),
    ('tp-gas3', [(345,705),(400,724),(364,818),(312,799)], '燃氣新機組廠房', 'gas', 35, GAS),
    ('tp-gas4', [(250,588),(288,600),(266,664),(228,651)], '燃氣新機組廠房', 'gas', 45, GAS)]:
    bld(id, px(v), name, k, h, SKETCH, NLSC, 說明=d)
w = lambda v: [list(p) for p in v] + [list(v[0])]
bld('tp-shed', w([(120.4770,24.21925),(120.48168,24.2175),(120.4813,24.2159),(120.47575,24.2173)]), '室內煤倉', 'shed', 30, '依 2024 年航照描繪，誤差約數十公尺', NLSC)
from collections import Counter
print(Counter(f['properties']['_k'] for f in out), Counter(f['properties']['_k'] for f in power))
json.dump({'type': 'FeatureCollection', 'features': out}, open('data/dadu-power-buildings.geojson', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
