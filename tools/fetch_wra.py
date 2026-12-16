import json,sys,time,urllib.request,urllib.parse,os
sys.stdout.reconfigure(encoding='utf-8')
B="https://maps.wra.gov.tw/arcgis/rest/services/WMS/GIC_WMS/MapServer"
P=dict(geometry="120.46,24.06,120.70,24.36",geometryType="esriGeometryEnvelope",inSR=4326,outSR=4326,where="1=1",f="geojson",outFields="*",geometryPrecision=5)
def go(i,**k):
    fs=[];off=0
    while True:
        u=f"{B}/{i}/query?"+urllib.parse.urlencode({**P,**k,'resultOffset':off})
        r=urllib.request.urlopen(u,timeout=120);b=r.read()
        if b[:1]!=b'{': print(i,'CHALLENGE - stop');sys.exit(1)
        d=json.loads(b)
        if 'features' not in d: print(i,d);break
        fs+=d['features'];time.sleep(1.5)
        if not (d.get('exceededTransferLimit') or d.get('properties',{}).get('exceededTransferLimit')) or not d['features']:break
        off+=len(d['features'])
    json.dump({'type':'FeatureCollection','features':fs},open(f'wra/{i}.json','w',encoding='utf-8'),ensure_ascii=False)
    print(i,len(fs),os.path.getsize(f'wra/{i}.json'),json.dumps(fs[0]['properties'],ensure_ascii=False)[:900] if fs else '')
for i in (0,1,2,3,4,6,16,17,18,22,97,98): go(i)
for i in (12,14,25,99,100,119): go(i,maxAllowableOffset=0.0001)
for i in (113,114,115,116): go(i,maxAllowableOffset=0.0002)
u=urllib.request.urlopen(B+"/legend?f=json",timeout=60).read();open('wra/legend.json','wb').write(u);print('legend',len(u))
