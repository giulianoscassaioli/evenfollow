"""Runs EvenFollow locally on Mac, Windows and Linux, on this computer only."""
import webbrowser
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

PORT = 8123
# Serve only the app files, and only to requests for this exact address.
FILES = {"/", "/index.html", "/style.css", "/app.js", "/core.js", "/worker.js", "/i18n.js", "/sw.js", "/manifest.webmanifest", "/icon-180.png", "/icon-192.png", "/icon-512.png"}
HOSTS = {f"localhost:{PORT}", f"127.0.0.1:{PORT}"}


class Handler(SimpleHTTPRequestHandler):
    # On Windows the registry can give .js the wrong type, and browsers then block it.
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
    print(f"EvenFollow: http://localhost:{PORT}  (Ctrl+C to stop)")
    webbrowser.open(f"http://localhost:{PORT}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
