"""Local-only demo server. No browser API key; Python standard library only."""
import os, json, urllib.request, urllib.error, re
from pathlib import Path
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from urllib.parse import urlsplit
ROOT = Path(__file__).resolve().parent
PORT = int(os.environ.get('PORT', '8080'))
KEY = os.environ.get('GEMINI_API_KEY', '').strip()
MODEL = os.environ.get('GEMINI_MODEL', 'gemini-flash-latest').strip().removeprefix('models/')
if not re.fullmatch(r'[A-Za-z0-9._-]+', MODEL): raise SystemExit('Invalid GEMINI_MODEL')
class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw): super().__init__(*a, directory=str(ROOT), **kw)
    def send_json(self, status, data):
        body = json.dumps(data).encode(); self.send_response(status); self.send_header('Content-Type','application/json'); self.send_header('Cache-Control','no-store'); self.send_header('Content-Length',str(len(body))); self.end_headers(); self.wfile.write(body)
    def do_GET(self):
        if urlsplit(self.path).path == '/api/status': return self.send_json(200, {'configured': bool(KEY), 'model': MODEL})
        return super().do_GET()
    def do_POST(self):
        if urlsplit(self.path).path != '/api/gemini': return self.send_json(404, {'error':'Not found'})
        origin = self.headers.get('Origin')
        allowed = (
            f'http://127.0.0.1:{PORT}',
            f'http://localhost:{PORT}',
            os.environ.get('RENDER_EXTERNAL_URL', '')
        )
        if origin and origin not in allowed:
            return self.send_json(403, {'error': 'Origin not allowed'})
        if not KEY: return self.send_json(503, {'error':'Set GEMINI_API_KEY and restart server'})
        try:
            n = int(self.headers.get('Content-Length','0'))
            if not 0 < n <= 1000000: return self.send_json(413, {'error':'Request too large'})
            body = json.loads(self.rfile.read(n)); assert isinstance(body,dict)
        except (ValueError, AssertionError): return self.send_json(400, {'error':'Invalid JSON'})
        req = urllib.request.Request(f'https://generativelanguage.googleapis.com/v1beta/models/{MODEL}:generateContent', data=json.dumps(body).encode(), headers={'Content-Type':'application/json','x-goog-api-key':KEY}, method='POST')
        try:
            with urllib.request.urlopen(req, timeout=45) as res: return self.send_json(200,json.load(res))
        except urllib.error.HTTPError as e:
            msg = {400:'Invalid model request or tool schema',401:'API key not authorized',403:'API key or project denied',404:'Model unavailable: set GEMINI_MODEL to an available model',429:'Gemini quota or rate limit exceeded'}.get(e.code,'Gemini upstream error')
            return self.send_json(e.code, {'error':msg,'upstream_status':e.code})
        except (OSError, ValueError): return self.send_json(502, {'error':'Could not reach Gemini; check network and try again'})
if __name__ == '__main__':
    print(f'Growth Center: http://127.0.0.1:{PORT}/ | Gemini configured: {bool(KEY)} | model: {MODEL}',flush=True)
    ThreadingHTTPServer(('0.0.0.0',PORT),Handler).serve_forever()
