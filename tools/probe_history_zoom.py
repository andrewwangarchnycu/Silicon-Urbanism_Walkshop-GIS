import sys,json,time,math,hashlib,urllib.request,concurrent.futures as C,xml.etree.ElementTree as E
sys.stdout.reconfigure(encoding='utf-8')
o='{http://www.opengis.net/ows/1.1}';w='{http://www.opengis.net/wmts/1.0}'
def tile(lon,lat,z):
    n=2**z;return int((lon+180)/360*n),int((1-math.asinh(math.tan(math.radians(lat)))/math.pi)/2*n)
def get(u):
    try:
        r=urllib.request.urlopen(u,timeout=30);return r.headers.get('content-type'),r.read()
    except Exception as e:return str(e),b''
jobs=[]
for f in('sinica','taichung'):
    for l in E.parse(f'caps/{f}.xml').getroot().findall(f'.//{w}Layer'):
        a=[float(x) for x in l.findtext(f'{o}WGS84BoundingBox/{o}LowerCorner').split()];b=[float(x) for x in l.findtext(f'{o}WGS84BoundingBox/{o}UpperCorner').split()]
        x0,y0,x1,y1=max(a[0],120.50),max(a[1],24.09),min(b[0],120.68),min(b[1],24.31)
        if x0<x1 and y0<y1: jobs.append((f,l.findtext(o+'Identifier'),l.findtext(o+'Title'),l.find(w+'ResourceURL').get('template'),[(x0+x1)/2,(y0+y1)/2],[x0*.7+x1*.3,y0*.6+y1*.4]))
def run(j):
    f,i,t,u,c,c2=j;res={}
    for z in(12,14,15,16,17,18,19):
        best=0
        for p in(c,c2):
            x,y=tile(*p,z);ct,b=get(u.replace('{TileMatrix}',str(z)).replace('{TileCol}',str(x)).replace('{TileRow}',str(y)))
            if ct and 'image' in ct: best=max(best,len(b))
            time.sleep(.05)
        res[z]=best
    return f,i,t,res
out=[]
with C.ThreadPoolExecutor(3) as ex:
    for r in ex.map(run,jobs): out.append(r);print(r[0][0],r[1],r[2],r[3])
json.dump(out,open('zoom.json','w',encoding='utf-8'),ensure_ascii=False)
