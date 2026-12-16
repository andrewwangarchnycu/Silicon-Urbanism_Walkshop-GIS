"""Rivers linking the seven-day route, from a saved Overpass result (named river ways, "out tags geom").
usage: python tools/build_route_rivers.py <overpass.json>   ->  data/dadu-route-rivers.geojson"""
import json, os, sys
from shapely.geometry import LineString
from shapely.ops import linemerge
OUT = os.path.join(os.path.dirname(__file__), '..', 'data', 'dadu-route-rivers.geojson')
BASIN = {'supply': ['大安溪', '景山溪', '大甲溪', '合歡溪'], 'wu': ['烏溪', '筏子溪', '北港溪', '眉溪', '南港溪', '瑞岩溪'], 'zhuoshui': ['濁水溪', '塔羅灣溪', '霧社溪']}
ways = {}
for e in json.load(open(sys.argv[1], encoding='utf-8'))['elements']:
    if e['tags'].get('waterway') in ('river', 'stream') and len(e.get('geometry', [])) > 1:
        ways.setdefault(e['tags']['name'], []).append(LineString([(p['lon'], p['lat']) for p in e['geometry']]))
out = []
for k, names in BASIN.items():
    for n in names:
        if n not in ways:
            print('missing', n)
            continue
        g = linemerge(ways[n]) if len(ways[n]) > 1 else ways[n][0]
        for i, part in enumerate(getattr(g, 'geoms', [g])):
            if part.length < .005:
                continue
            c = [[round(x, 5), round(y, 5)] for x, y in part.simplify(.0004).coords]
            out.append({'type': 'Feature', 'id': f'{n}-{i}', 'geometry': {'type': 'LineString', 'coordinates': c}, 'properties': {'name': n, '資料來源': 'OpenStreetMap', '_k': k, '_osm': 1}})
with open(OUT, 'w', encoding='utf-8', newline='\n') as f:
    f.write('{"type":"FeatureCollection","features":[\n' + ',\n'.join(json.dumps(x, ensure_ascii=False) for x in out) + '\n]}\n')
print(len(out), 'lines', os.path.getsize(OUT), 'bytes')
