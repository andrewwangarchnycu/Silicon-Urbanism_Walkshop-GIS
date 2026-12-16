"""Build data/dadu-settlements.geojson and add hand-written entries to data/dadu-springs.geojson.
usage: python tools/build_settlements.py     (run after build_data.py, safe to repeat)

settlements.tsv holds Tables 1-11 of Tien & Chen (2019), doi 10.6677/JTLR.201911_22(2).0003.
Coordinates were digitised from the paper's Figures 6 and 10. Figure 10 was fitted to the ground
with five known sites and the elevations in Table 2; Figure 6 is stretched in print, so it was first
matched to Figure 8 through their shared contour lines. All points were then moved 160 m east, the common offset
from the settlement outlines on the 1904 Taiwan Baotu. Expect errors of about 100 to 300 m."""
import csv, json, os
HERE = os.path.dirname(os.path.abspath(__file__)); DATA = os.path.join(HERE, '..', 'data'); EN = os.path.join(HERE, '..', 'i18n', 'en', 'data-dadu.json')
KIND = {'spring': '崖下湧泉', 'valley': '坑谷出泉', 'well': '井水', 'pond': '埤塘', 'canal': '河圳'}
# Display period 1-5; entries dated across reigns take the latest one, so they never appear too early.
ERA = {'康熙至雍正': 1, '乾隆': 2, '嘉慶': 3, '道光': 4, '道光22年': 4}
def dump(p, o): json.dump(o, open(p, 'w', encoding='utf-8', newline='\n'), ensure_ascii=False, separators=(',', ':'))

fs, names = [], {}
for r in csv.DictReader(open(os.path.join(HERE, 'settlements.tsv'), encoding='utf-8'), delimiter='\t'):
    p = {'name': r['name'], 'kind': r['kind'], '_era': ERA.get(r['era'], 5), '取水方式': KIND[r['kind']], '拓墾年代': r['era'], '圳路': r['canal'], '海拔': float(r['elev']), '坡度': float(r['slope']),
         '簡介': r['note'], '位置說明': '由論文地圖數化，誤差約 100–300 公尺', '來源': '田應平、陳瑩貞（2019）'}
    fs.append({'type': 'Feature', 'id': int(r['id']), 'geometry': {'type': 'Point', 'coordinates': [float(r['lon']), float(r['lat'])]}, 'properties': {k: v for k, v in p.items() if v != ''}})
    names[r['id']] = {'name': r['en'], **({'簡介': r['note_en']} if r['note_en'] else {})}
dump(os.path.join(DATA, 'dadu-settlements.geojson'), {'type': 'FeatureCollection', 'features': fs}); print(len(fs), 'settlements')

extra = json.load(open(os.path.join(HERE, 'springs_extra.json'), encoding='utf-8')); path = os.path.join(DATA, 'dadu-springs.geojson'); d = json.load(open(path, encoding='utf-8'))
new = {e['id'] for e in extra['add']}; d['features'] = [f for f in d['features'] if f['id'] not in new]
for f in d['features']:
    if str(f['id']) in extra['notes']: f['properties']['備註'] = extra['notes'][str(f['id'])]
for f in d['features']:
    if str(f['id']) in extra['move']: f['geometry']['coordinates'] = extra['move'][str(f['id'])]
for e in extra['add']:
    d['features'].append({'type': 'Feature', 'geometry': {'type': 'Point', 'coordinates': [e['lon'], e['lat']]}, 'properties': {k: v for k, v in e.items() if k not in ('id', 'lon', 'lat')}, 'id': e['id']})
dump(path, d); print(len(d['features']), 'springs, wells and ponds')

# English settlement names and notes come from the same table. Keep the file's readable layout.
s = open(EN, encoding='utf-8').read(); cut = s.find(',\n  "d:settlements"')  # must stay the last section
if cut < 0: cut = s.rstrip().rfind('\n}')
body = ',\n'.join(f'    "{k}": {json.dumps(v, ensure_ascii=False)}' for k, v in names.items())
open(EN, 'w', encoding='utf-8', newline='\n').write(s[:cut] + ',\n  "d:settlements": {\n' + body + '\n  }\n}\n'); json.load(open(EN, encoding='utf-8'))
