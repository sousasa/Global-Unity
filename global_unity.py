from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from urllib.request import Request,urlopen
from pathlib import Path
import json,time,threading,webbrowser,sys,os
root=Path(__file__).resolve().parent
urls={'usgs':'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson','nasa':'https://eonet.gsfc.nasa.gov/api/v3/events?status=open&days=30'}
def parse(k,d):
    if k=='usgs':
        return dict(at=d['metadata']['generated'],items=[[f['properties']['time'],f['properties']['place'] or 'Epicentro',f['properties']['mag'],*f['geometry']['coordinates'][:2]] for f in d['features'] if f['properties'].get('mag') is not None])
    rows=[]
    for e in d['events']:
        pts=[g for g in e['geometry'] if g['type']=='Point']
        if not pts:continue
        pt=max(pts,key=lambda v:v['date'])
        rows.append([pt['date'],e['title'],e['categories'][0]['title'],*pt['coordinates'][:2]])
    return dict(at=int(time.time()*1000),items=rows)
def refresh(k):
    while True:
        try:
            with urlopen(Request(urls[k],headers={'User-Agent':'GlobalUnity/1.0'}),timeout=20) as res:
                feeds[k]=parse(k,json.loads(res.read(8000000)))
        except Exception:
            feeds[k]={**feeds[k],'cached':True}
        time.sleep(600)
class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args):pass
    def do_GET(self):
        srv=self.server
        if self.headers.get('Host')!='127.0.0.1:'+str(srv.server_port):return self.send_error(403)
        types={'/':'text/html','/terra.jpg':'image/jpeg','/places.js':'application/javascript','/globe.js':'application/javascript','/unity.png':'image/png','/feeds':'application/json'}
        if self.path.startswith('/clima/'):
            try:
                lat,lon=map(float,self.path[7:].split(','))
                if not (-90<=lat<=90 and -180<=lon<=180):raise ValueError()
                with urlopen(f'https://api.open-meteo.com/v1/forecast?latitude={lat:.4f}&longitude={lon:.4f}&current=temperature_2m&timezone=auto',timeout=6) as res:
                    d=json.load(res)
                data=json.dumps([d['current']['temperature_2m'],d['timezone'],d['current']['time']]).encode()
                self.send_response(200);self.send_header('Content-Type','application/json');self.send_header('Content-Length',str(len(data)));self.end_headers();self.wfile.write(data)
            except Exception:self.send_error(503)
            return
        if self.path not in types:return self.send_error(404)
        srv.last=time.monotonic()
        if self.path=='/feeds':body=json.dumps(feeds).encode()
        else:body=(root/('index.html' if self.path=='/' else self.path[1:])).read_bytes()
        self.send_response(200);self.send_header('Content-Type',types[self.path]);self.send_header('Content-Length',str(len(body)))
        self.send_header('Cache-Control','no-store');self.send_header('X-Frame-Options','DENY')
        self.send_header('Referrer-Policy','no-referrer');self.end_headers();self.wfile.write(body)
if __name__=='__main__':
    feeds=json.loads((root/'cache.json').read_text())
    for k in urls:threading.Thread(target=refresh,args=(k,),daemon=True).start()
    srv=ThreadingHTTPServer(('127.0.0.1',0),Handler);srv.timeout=2;srv.last=time.monotonic()
    url='http://127.0.0.1:%s/'%srv.server_port
    print('Global Unity:',url,flush=True)
    if '--test' not in sys.argv:
        if sys.platform.startswith('linux'):
            import subprocess
            try:subprocess.Popen(['firefox','--new-window',url])
            except OSError:webbrowser.open_new(url)
        else:webbrowser.open_new(url)
    try:
        while time.monotonic()-srv.last<600:srv.handle_request()
    except KeyboardInterrupt:pass
    finally:srv.server_close()
