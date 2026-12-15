#!/usr/bin/env python3
"""Tiny local static preview server for viewer/ on http://localhost:8765.

The hero page is fully self-contained: the DevTools prank (red button turns the
DOM into a picture) runs in the browser and needs no OS helper, no menu clicks
and no keyboard shortcuts. Any static server works; this one just adds
no-cache headers so local edits show up on refresh.

Run: python3 scripts/hero_server.py
"""
import http.server
import os
import socketserver

ROOT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "viewer")
PORT = 8765


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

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
