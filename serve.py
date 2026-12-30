"""Avvia IGManager in locale su Mac, Windows e Linux, solo su questo computer."""
import webbrowser
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

PORT = 8123
# Si servono solo i file dell'app, e solo a chi apre proprio questo indirizzo.
FILES = {"/", "/index.html", "/style.css", "/app.js", "/core.js", "/sw.js", "/manifest.webmanifest", "/icon-180.png", "/icon-192.png", "/icon-512.png"}
HOSTS = {f"localhost:{PORT}", f"127.0.0.1:{PORT}"}


class Handler(SimpleHTTPRequestHandler):
    # Su Windows il tipo dei file .js può arrivare sbagliato dal registro, e il browser li blocca.
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".html": "text/html; charset=utf-8",
        ".js": "text/javascript; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".webmanifest": "application/manifest+json",
    }

    def send_head(self):
        if self.headers.get("Host") not in HOSTS or self.path not in FILES:
            self.send_error(404)
            return None
        return super().send_head()

    def end_headers(self):
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("X-Content-Type-Options", "nosniff")
        super().end_headers()


if __name__ == "__main__":
    server = ThreadingHTTPServer(("127.0.0.1", PORT), partial(Handler, directory=str(Path(__file__).parent)))
    print(f"IGManager: http://localhost:{PORT}  (Ctrl+C per fermare)")
    webbrowser.open(f"http://localhost:{PORT}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
