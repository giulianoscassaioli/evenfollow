"""Avvia IGManager in locale su Mac, Windows e Linux, solo su questo computer."""
import webbrowser
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

PORT = 8123


class Handler(SimpleHTTPRequestHandler):
    # Su Windows il tipo dei file .js può arrivare sbagliato dal registro, e il browser li blocca.
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".html": "text/html; charset=utf-8",
        ".js": "text/javascript; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".webmanifest": "application/manifest+json",
    }


if __name__ == "__main__":
    server = ThreadingHTTPServer(("127.0.0.1", PORT), partial(Handler, directory=str(Path(__file__).parent)))
    print(f"IGManager: http://localhost:{PORT}  (Ctrl+C per fermare)")
    webbrowser.open(f"http://localhost:{PORT}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
