#!/usr/bin/env python3
"""Threaded static server so concurrent asset requests do not stall."""
import os
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(ROOT)

class Handler(SimpleHTTPRequestHandler):
    def log_message(self, fmt, *args):
        super().log_message(fmt, *args)

if __name__ == "__main__":
    host, port = "127.0.0.1", 8766
    httpd = ThreadingHTTPServer((host, port), Handler)
    print(f"Serving {ROOT} at http://{host}:{port}/")
    httpd.serve_forever()
