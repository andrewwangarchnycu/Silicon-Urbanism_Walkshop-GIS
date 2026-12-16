import sys,json,urllib.request,urllib.parse,concurrent.futures as C
sys.stdout.reconfigure(encoding='utf-8')
B="https://maps.wra.gov.tw/arcgis/rest/services/WMS/GIC_WMS/MapServer"
def g(u,**p):
    p.setdefault('f','json')
    for i in range(3):
        try:return json.load(urllib.request.urlopen(u+'?'+urllib.parse.urlencode(p),timeout=60))
        except Exception as e: err=e
    return {'error':str(err)}
m=g(B);print({k:m.get(k) for k in('capabilities','maxRecordCount','supportedQueryFormats','supportedImageFormatTypes','spatialReference')})
box="120.46,24.06,120.70,24.36"
def f(l):
    i=l['id'];d=g(f'{B}/{i}')
    n=g(f'{B}/{i}/query',geometry=box,geometryType='esriGeometryEnvelope',inSR=4326,returnCountOnly='true',where='1=1')
    return i,l['name'],(d.get('geometryType') or d.get('type') or '?'),n.get('count',str(n.get('error'))[:80]),[(x['name'],x.get('alias')) for x in (d.get('fields') or []) if x['name'].lower() not in('shape','objectid')][:14]
with C.ThreadPoolExecutor(4) as e:
    for r in e.map(f,m['layers']):print(*r,sep=' | ')
