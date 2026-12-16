#!/usr/bin/env python3
"""Tiny local static preview server for viewer/ on http://localhost:8765.

The hero page is fully self-contained: the DevTools prank (red button turns the
DOM into a picture) runs in the browser and needs no OS helper, no menu clicks
and no keyboard shortcuts. Any static server works; this one adds no-cache
headers so local edits show up on refresh and gzip for text assets so local
Lighthouse/PageSpeed runs match production sizes.

Run: python3 scripts/hero_server.py
"""
import gzip
import http.server
import io
import os
import socketserver

ROOT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "viewer")
PORT = 8765
GZIP_TYPES = {".html", ".js", ".css", ".svg", ".json", ".txt", ".xml", ".map", ".glb", ".gltf", ".bin"}
CHARSET_TYPES = {".html", ".js", ".css", ".svg", ".json", ".txt", ".xml", ".map"}


class Handler(http.server.SimpleHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def send_head(self):
        path = self.translate_path(self.path)
        ext = os.path.splitext(path)[1].lower()
        accepts_gzip = "gzip" in (self.headers.get("Accept-Encoding") or "").lower()
        if os.path.isfile(path) and ext in GZIP_TYPES:
            with open(path, "rb") as fh:
                data = fh.read()
            ctype = self.guess_type(path)
            if ext in CHARSET_TYPES:
                ctype += "; charset=utf-8"
            last = self.date_time_string(os.stat(path).st_mtime)
            body = gzip.compress(data, 6) if accepts_gzip and len(data) > 512 else data
            self.send_response(200)
            self.send_header("Content-Type", ctype)
            if accepts_gzip and len(data) > 512:
                self.send_header("Content-Encoding", "gzip")
                self.send_header("Vary", "Accept-Encoding")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Last-Modified", last)
            self.end_headers()
            return io.BytesIO(body) if self.command != "HEAD" else None
        return super().send_head()

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, fmt, *args):
        if len(args) >= 2 and str(args[1]).startswith("4"):
            print("[hero] " + (fmt % args), flush=True)


class Server(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True


if __name__ == "__main__":
    os.chdir(ROOT)
    with Server(("", PORT), Handler) as httpd:
        print(f"serving {ROOT} on http://localhost:{PORT}", flush=True)
        httpd.serve_forever()
