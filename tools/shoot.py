# QA screenshots of the Aurum walk in headless Chrome (software WebGL).
#   python3 shoot.py <out dir> <name>:<w>x<h>:<query> ...
# Serves ../web on a local port and answers the jsDelivr three.js URLs from the local r158 checkout,
# so the page runs exactly as it will on the live site.
import sys, os, threading, functools, http.server, socketserver, time
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
WEB = os.environ.get('WEB', ROOT)
THREE = os.environ.get('THREE', os.path.join(ROOT, 'vendor', 'three-src'))   # a local three.js r158 checkout
out = sys.argv[1]; os.makedirs(out, exist_ok=True)

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=WEB)); srv.daemon_threads = True
port = srv.server_address[1]; threading.Thread(target=srv.serve_forever, daemon=True).start()

def cdn(route):
    u = route.request.url; rel = u.split('/three@0.158.0/', 1)[1]
    p = os.path.join(THREE, rel)
    if os.path.exists(p): route.fulfill(path=p, content_type='application/javascript')
    else: print('  missing on disk:', rel); route.abort()

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'])
    for spec in sys.argv[2:]:
        name, size, q = spec.split(':', 2); w, h = map(int, size.split('x'))
        mobile = w < 700
        ctx = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=2 if mobile else 1, is_mobile=mobile, has_touch=mobile)
        pg = ctx.new_page(); logs = []
        pg.on('console', lambda m: logs.append(f'{m.type}: {m.text}') if m.type in ('error', 'warning') else None)
        pg.on('pageerror', lambda e: logs.append(f'pageerror: {e}'))
        pg.route('https://cdn.jsdelivr.net/npm/three@0.158.0/**', cdn)
        t0 = time.time()
        pg.goto(f'http://127.0.0.1:{port}/index.html?{q}', wait_until='load')
        if 'loader=' in q: pg.wait_for_timeout(1500)
        else:
            pg.wait_for_function('window.__revealed === true', timeout=180000)
            pg.wait_for_timeout(4000)        # let the frame loop settle and fonts redraw
        info = pg.evaluate('window.__aurum ? JSON.stringify({calls: __aurum.renderer.info.render.calls, tris: __aurum.renderer.info.render.triangles, tex: __aurum.renderer.info.memory.textures}) : ""')
        pg.screenshot(path=os.path.join(out, name + '.png')); print('  ', info)
        print(f'{name}: {w}x{h} {q}  {time.time() - t0:.1f}s', *(['\n   ' + l for l in logs[:8]] or []))
        ctx.close()
    b.close()
srv.shutdown()
