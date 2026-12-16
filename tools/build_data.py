"""Build data/*.json for the web app from raw downloads.
usage: python tools/build_data.py RAW_DIR
RAW_DIR needs: caps/{sinica,taichung,nlsc}.xml  zoom.json  wra.txt  wra/*.json  dadu/*.csv"""
import sys, json, csv, re, os, glob
import xml.etree.ElementTree as E
import numpy as np, shapely
from shapely.geometry import shape, box, mapping
sys.stdout.reconfigure(encoding='utf-8')
RAW = sys.argv[1]; OUT = os.path.join(os.path.dirname(__file__), '..', 'data')
BB = (120.46, 24.06, 120.70, 24.36)
def load(p): return json.load(open(os.path.join(RAW, p), encoding='utf-8'))
def dump(n, o):
    p = os.path.join(OUT, n); json.dump(o, open(p, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':')); print(n, os.path.getsize(p))
def num(v):
    try: v = float(v)
    except (TypeError, ValueError): return None
    return None if v >= 9999 or v <= -999 else v
def clean(v):
    s = str(v if v is not None else '').strip(); return '' if s in ('NULL', '9999') else s
def fc(fs): return {'type': 'FeatureCollection', 'features': fs}
def ft(g, p): return {'type': 'Feature', 'geometry': g, 'properties': {k: v for k, v in p.items() if v not in (None, '')}}

# ---- springs / wells / ponds (Taichung open data)
fs = []
src = [p for p in glob.glob(os.path.join(RAW, 'dadu', 'best_wish101335_*.csv'))][0]
raw = open(src, 'rb').read()
try: txt = raw.decode('utf-8-sig')
except UnicodeDecodeError: txt = raw.decode('cp950')
for r in csv.DictReader(txt.splitlines()):
    if not r.get('經度'): continue
    fs.append(ft({'type': 'Point', 'coordinates': [float(r['經度']), float(r['緯度'])]}, {'name': r['名稱'], 'kind': r['類型'], '位置': r['位置'], '簡介': r['簡介']}) | {'id': int(r['編號'])})
dump('dadu-springs.geojson', fc(fs)); print({f['properties']['kind'] for f in fs}, len(fs))

# ---- groundwater wells
fs = []
for f in load('wra/17.json')['features']:
    p = f['properties']; fs.append(ft(f['geometry'], dict(name=p['井名'], kind='obs', kindName='地下水觀測井', depth=num(p['井深_m_']), elev=num(p['井頂高_']), wl=num(p['水位高_']), 含水層=clean(p['含水層']), 井址=clean(p['井址']), 管理單位=clean(p['管理單']))))
for f in load('wra/22.json')['features']:
    p = f['properties']; fs.append(ft(f['geometry'], dict(name=p['WELL_NAME'], kind='drought', kindName='抗旱井', depth=num(p['WELL_DEPTH']), 設計出水量=clean(p['DESIGN_WY']), 完工日=clean(p['FIN_TDATE']), 管理單位=clean(p['ORG_MNG']))))
for f in load('wra/16.json')['features']:
    p = f['properties']; fs.append(ft(f['geometry'], dict(name=p['NAME_C'], kind='quality', kindName='地下水質監測井', depth=num(p['D_WELL']), elev=num(p['ELEV_ORI']) or None, 管理單位=clean(p['ORG_NO']))))
for f in fs:
    if not f['properties'].get('depth', 1): f['properties'].pop('depth')
x0, y0, x1, y1 = BB
fs = [f for f in fs if f['geometry'] and x0 <= f['geometry']['coordinates'][0] <= x1 and y0 <= f['geometry']['coordinates'][1] <= y1]
dump('dadu-wells.geojson', fc(fs)); print(len(fs), 'no depth', sum('depth' not in f['properties'] for f in fs), 'max', max(f['properties'].get('depth', 0) for f in fs))

# ---- gauging stations
fs = []
for i, k in ((0, '水位站'), (2, '流量站'), (4, '含沙量站'), (6, '雨量站')):
    for f in load(f'wra/{i}.json')['features']:
        p = f['properties']; fs.append(ft(f['geometry'], {'name': p['NAME_C'], 'kind': k, '站號': p['ST_NO'], '河川': clean(p.get('TRI_NAME')), '地址': clean(p.get('ADDR_C'))}))
dump('dadu-stations.geojson', fc(fs))

# ---- lines clipped to the theme area
bb = box(*BB)
def lines(i, props, tol=.00005):
    r = []
    for f in load(f'wra/{i}.json')['features']:
        g = shape(f['geometry']).intersection(bb).simplify(tol)
        if not g.is_empty: r.append(ft(mapping(shapely.set_precision(g, 1e-5)), props(f['properties'])))
    return r
dump('dadu-rivers.geojson', fc(lines(12, lambda p: {'name': clean(p['NAME']) or '河川水系'})))
dump('dadu-drains.geojson', fc(lines(119, lambda p: {'name': clean(p['DRAIN_NAME']), '公告': clean(p['NOTI_NAME']), '管理單位': clean(p['ORG_MNG'])})))
dump('dadu-dikes.geojson', fc(lines(99, lambda p: {'name': clean(p['Name']), '型式': clean(p['Type']), '河川': clean(p['River']), '現況': clean(p['Status'])})))

# ---- flood potential, sampled to ~80 m cells, class 0-5 per scenario
dx, dy = .0008, .00072
nx, ny = round((x1 - x0) / dx), round((y1 - y0) / dy)
X, Y = np.meshgrid(x0 + (np.arange(nx) + .5) * dx, y0 + (np.arange(ny) + .5) * dy); pts = shapely.points(X.ravel(), Y.ravel())
cols = []
for i in (113, 114, 115, 116):
    c = np.zeros(nx * ny, int); feats = load(f'wra/{i}.json')['features']
    gs = [shapely.make_valid(shape(f['geometry'])) for f in feats]; cl = np.array([f['properties']['Class'] for f in feats])
    a, b = shapely.STRtree(gs).query(pts, predicate='intersects'); np.maximum.at(c, a, cl[b]); cols.append(c)
m = np.stack(cols, 1); k = np.nonzero(m.any(1))[0]
dump('dadu-flood.json', {'origin': [x0, y0], 'step': [dx, dy], 'scenarios': ['200', '350', '500', '650'],
     'cells': [[int(q % nx), int(q // nx), int(''.join(map(str, m[q])))] for q in k]}); print(len(k), 'flood cells', (m > 0).sum(0))

# ---- catalogue
o = '{http://www.opengis.net/ows/1.1}'; w = '{http://www.opengis.net/wmts/1.0}'
L = []
zoom = {r[1]: r[3] for r in load('zoom.json')}
WATER = re.compile('灌溉|埤圳|水利|河川|溪|新圳|水文')
for f, org in (('sinica', '中研院 GIS 中心'), ('taichung', '中研院 GIS 中心・臺中百年歷史地圖')):
    for l in E.parse(os.path.join(RAW, 'caps', f + '.xml')).getroot().findall(f'.//{w}Layer'):
        i, t = l.findtext(o + 'Identifier'), l.findtext(o + 'Title')
        lo, hi = ([float(v) for v in l.findtext(f'{o}WGS84BoundingBox/{o}{c}').split()] for c in ('LowerCorner', 'UpperCorner'))
        u = l.find(w + 'ResourceURL').get('template').replace('{TileMatrix}', '{z}').replace('{TileCol}', '{x}').replace('{TileRow}', '{y}')
        s = {int(z): n for z, n in zoom.get(i, {}).items() if n > 1000}
        hit = [z for z, n in s.items() if z >= 14]
        big = [z for z, n in s.items() if n >= 20000 or n >= .3 * max(s.values())]
        years = [int(y) for y in re.findall(r'(?<![\d,.:])(1[89]\d\d|20[012]\d)(?!\d)', t + ' ' + i.replace('_', ' '))]
        e = dict(id='h:' + i, t=re.sub(r'^\d{4}(~\d{4})?-', '', t).strip(), org=org, g='history', k='xyz', u=u, b=[round(v, 4) for v in lo + hi], mz=max(big) if big else 16)
        if '乾隆' in t: years = [1760]
        if i == 'Admin_1901c': e['mz'] = 16
        if years: e['y'] = years[0]
        if hit: e['dadu'] = 1
        if WATER.search(t) and '鐵道' not in t: e['water'] = 1
        L.append(e)

NL = {'LUIMAP04': ('landwater', '國土利用—水利用地'), 'GeoSensitive': ('geo', None), 'GeoSensitive2': ('geo', None), 'SoilLiquefaction': ('geo', None), 'SoilLiquefaction2': ('geo', None),
      'MOI_HILLSHADE': ('geo', '地形陰影圖'), 'MOI_SHADERMAP': ('geo', '地形渲染圖'), 'MOI_ASPECT': ('geo', None), 'MOI_SLOPEP_LV7_2': ('geo', None), 'MOI_CONTOUR_2': ('geo', None), 'DDEM05': ('geo', None), 'DDEM052': ('geo', None),
      'LUIMAP': ('land', None), 'LUIMAP01': ('land', None), 'LUIMAP02': ('land', None), 'LUIMAP05': ('land', None), 'LUIMAP82': ('land', None), 'LUIMAP95': ('land', None), 'nURBAN1': ('land', None), 'nURBAN2': ('land', None),
      'SHELTERS': ('land', None), 'TOWN': ('land', None), 'Village': ('land', None), 'CITY': ('land', None), 'ROAD': ('land', None), 'B5000': ('land', None)}
for l in E.parse(os.path.join(RAW, 'caps', 'nlsc.xml')).getroot().findall(f'.//{w}Layer'):
    i = l.findtext(o + 'Identifier')
    if i not in NL: continue
    g, t = NL[i]
    L.append(dict(id='n:' + i, t=t or l.findtext(o + 'Title').strip(), org='內政部國土測繪中心', g='land' if g == 'landwater' else g, k='xyz', u=f'https://wmts.nlsc.gov.tw/wmts/{i}/default/GoogleMapsCompatible/{{z}}/{{y}}/{{x}}', mz=18, **({'water': 1} if g == 'landwater' else {})))

W = {  # WRA GIC_WMS layer name: (group, Chinese title)
 'RIVERLIN': ('river', '河川水系（線）'), 'RIVERPOLY': ('river', '河川水系（面）'), 'BASIN': ('river', '河川流域範圍'), 'RVB': ('river', '水利署河川分署轄區'), 'RIVERL': ('river', '河川區域線'), 'RIVREGLN': ('river', '河川區域範圍'), 'rcrossec': ('river', '河川大斷面線'), 'RCROSPIL': ('river', '河川大斷面樁'), 'boundarypoint': ('river', '河川界點'), 'rvframe': ('river', '河川圖籍圖框'), 'wrarb': ('supply', '水資源局轄區'), 'WEBREG': ('supply', '水資源分區（北中南東）'),
 'RIVWLSTA_e': ('station', '河川水位測站（現存）'), 'RIVWLSTA_a': ('station', '河川水位測站（已廢）'), 'RIVQASTA_e': ('station', '河川流量測站（現存）'), 'RIVQASTA_a': ('station', '河川流量測站（已廢）'), 'RIVSESTA': ('station', '河川含沙量測站'), 'ppobsta_wra_e': ('station', '雨量站（現存）'), 'ppobsta_wra_a': ('station', '雨量站（已廢）'), 'hyctide': ('station', '潮位站'), 'hycw': ('station', '近海水文—氣象站'), 'hycbuoy': ('station', '資料浮標站'),
 'gwobwell_e': ('ground', '地下水觀測井（現存）'), 'gwobwell_a': ('ground', '地下水觀測井（歷年）'), 'gwqmosta': ('ground', '地下水質監測井'), 'DRWell': ('ground', '抗旱井'), 'GWREGION': ('ground', '地下水資源分區'), 'gwconare': ('ground', '地下水管制區（第一級）'), 'gwconare2': ('ground', '地下水管制區（第二級）'), 'GWREGIONAQUACtrl1': ('ground', '地下水分層分區（第 1 層）'), 'GWREGIONAQUACtrl2': ('ground', '地下水分層分區（第 2 層）'), 'Salinizationzone': ('ground', '地下水鹽化區'), 'subasta': ('ground', '地層下陷監測井'), 'LASUBSTA': ('ground', '地層下陷測站'), 'SWWRB': ('ground', '水準樁'),
 'SWRESOIR': ('supply', '水庫堰壩位置'), 'ressub': ('supply', '水庫蓄水範圍'), 'reservoir': ('supply', '水庫集水區'), 'reservoir_insidearea': ('supply', '水庫集水區（範圍內）'), 'reservoir_outsidearea': ('supply', '水庫集水區（範圍外）'), 'TWQPROT': ('supply', '自來水水質水量保護區'), 'TWQPROT_insidearea': ('supply', '自來水水質水量保護區（範圍內）'), 'TWQPROT_outsidearea': ('supply', '自來水水質水量保護區（範圍外）'), 'WATRELIN': ('supply', '水利相關機關位置'), 'wratb': ('supply', '臺北水源特定區轄區'),
 'rivdike': ('flood', '堤防護岸'), 'DIKEGATE': ('flood', '水門'), 'PUMP_DRAIN': ('flood', '抽水站'), 'REGDAREA': ('flood', '中央管區域排水設施範圍'), 'REGDAREA_L': ('flood', '中央管區域排水設施範圍線'), 'drframe': ('flood', '區域排水圖籍圖框'),
 'SEAWALLZONE': ('coast', '海堤區域範圍'), 'SEAWALLZONE_L': ('coast', '海堤區域線'), 'emframe': ('coast', '海堤圖籍圖框'), 'CoastalProtectionZone': ('coast', '海岸防護區'), 'CoastalBufferZone': ('coast', '海岸防護緩衝區')}
CNT = {'CH': '彰化', 'CY': '嘉義', 'IL': '宜蘭', 'KH': '高雄', 'ML': '苗栗', 'PT': '屏東', 'TN': '臺南', 'TP': '臺北', 'TY': '桃園', 'YL': '雲林'}
for line in open(os.path.join(RAW, 'wra.txt'), encoding='utf-8'):
    p = line.split(' | ')
    if len(p) < 4 or not p[0].strip().isdigit(): continue
    i, n, c = int(p[0]), p[1], p[3].strip(); s = n.split('.')[-1]
    if n in W: g, t = W[n]
    elif m := re.match(r'flood_(\d+)mm_(\d+)hr', n): g, t = 'flood', f'淹水潛勢 {m[2]} 小時 {m[1]} mm'
    elif m := re.match(r'AVG(\d{4})', n): g, t = 'ground', f'{m[1]} 年平均下陷速率等值線'
    elif s.startswith('CUM'): g, t = 'ground', f'{CNT.get(s[3:], s)}累積下陷量等值線'
    elif m := re.match(r'(\d{3})(n?fp)_(bareland|deep)', n): g, t = 'river', f'{m[1]} 年{"非" if m[2] == "nfp" else ""}汛期河川{"裸露地" if m[3] == "bareland" else "深槽水域"}'
    else: g, t = 'river', n; print('untitled', n)
    e = dict(id=f'w:{i}', t=t, org='經濟部水利署', g=g, k='wra', n=i, water=1)
    if c.isdigit() and int(c): e['dadu'] = 1
    L.append(e)
L.append(dict(id='i:canal', t='農田水利灌排渠道系統圖', org='農業部農田水利署', g='irrigation', k='xyz', mz=19, water=1, dadu=1, u='https://www.iacloud.ia.gov.tw/servergate/sgsgate.ashx/WMS/canal_public?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&LAYERS=canal_public&STYLES=&SRS=EPSG:3857&BBOX={bbox-epsg-3857}&WIDTH=512&HEIGHT=512&FORMAT=image/png&TRANSPARENT=true', ts=512))
dump('catalog.json', L); print(len(L), 'layers;', sum('dadu' in e for e in L), 'in theme area;', [e['t'] for e in L if e['g'] == 'history' and 'y' not in e])
for e in L:
    if e['g'] == 'history' and e.get('dadu'): print(e.get('y'), e['id'], e['t'], e['mz'], 'W' if e.get('water') else '')
leg = {}
for l in load('wra/legend.json')['layers']:
    leg[l['layerId']] = [[x['label'], x['imageData']] for x in l['legend'][:8]]
dump('legend.json', leg)
