#!/usr/bin/env python3
"""Serveur statique minimal pour les tests Kokoro (AVYLISTEN, recherche navigateur).

Usage : python3 -I /home/z/my-project/scripts/kokoro-server.py <dossier> <port>

- Sert les fichiers statiques de <dossier> (SANS en-têtes COOP/COEP).
- Cache-Control: no-store sur les fichiers locaux (pour éviter les fichiers
  de test périmés pendant les itérations).
- POST /save?name=xxx.wav : écrit le corps de la requête dans <dossier>/out/xxx.wav
  (le nom est nettoyé : basename, [A-Za-z0-9_.-] uniquement).
- Journal des requêtes dans <dossier>/out/server.log (une ligne par requête).
"""

import io
import json
import mimetypes
import os
import re
import sys
import time
import urllib.parse
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

ROOT = os.path.abspath(sys.argv[1])
PORT = int(sys.argv[2])
OUT = os.path.join(ROOT, "out")
os.makedirs(OUT, exist_ok=True)
LOG = os.path.join(OUT, "server.log")


def log(line: str) -> None:
    with open(LOG, "a", encoding="utf-8") as fh:
        fh.write(time.strftime("%H:%M:%S") + " " + line + "\n")


class Handler(SimpleHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        # Pas de COOP/COEP volontairement : on teste le mode sans isolement cross-origin.
        super().end_headers()

    def send_head(self):
        path = self.translate_path(self.path)
        if os.path.isdir(path):
            return super().send_head()
        try:
            with open(path, "rb") as fh:
                data = fh.read()
        except OSError:
            self.send_error(404, "File not found")
            return None
        ctype = mimetypes.guess_type(path)
        ctype = ctype[0] or "application/octet-stream"
        if path.endswith((".mjs", ".js")):
            ctype = "text/javascript"
        self.send_response(200)
        self.send_header("Content-Type", ctype + ("; charset=utf-8" if ctype.startswith("text/") else ""))
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        return io.BytesIO(data)

    def _safe_name(self, qs):
        name = os.path.basename((qs.get("name") or ["file.bin"])[0])
        if not re.fullmatch(r"[A-Za-z0-9_.-]{1,80}", name):
            return None
        return name

    def _reply(self, code, body, ctype="application/json"):
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        qs = urllib.parse.parse_qs(parsed.query)
        name = self._safe_name(qs) if qs.get("name") else None
        if parsed.path == "/done" and name:
            path = os.path.join(OUT, name + ".done")
            if os.path.exists(path):
                with open(path, "rb") as fh:
                    self._reply(200, fh.read(), "text/plain; charset=utf-8")
            else:
                self._reply(404, b"pending", "text/plain; charset=utf-8")
            return
        if parsed.path == "/log" and name:
            path = os.path.join(OUT, name + ".log")
            if os.path.exists(path):
                with open(path, "rb") as fh:
                    self._reply(200, fh.read(), "text/plain; charset=utf-8")
            else:
                self._reply(404, b"", "text/plain; charset=utf-8")
            return
        return super().do_GET()

    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)
        qs = urllib.parse.parse_qs(parsed.query)
        if parsed.path not in ("/save", "/log", "/done"):
            self.send_error(404, "Unknown endpoint")
            return
        name = self._safe_name(qs)
        if not name:
            self.send_error(400, "Bad name")
            return
        if parsed.path == "/log":
            name += ".log"
        elif parsed.path == "/done":
            name += ".done"
        length = int(self.headers.get("Content-Length") or "0")
        remaining = length
        dest = os.path.join(OUT, name)
        with open(dest, "wb") as fh:
            while remaining > 0:
                chunk = self.rfile.read(min(remaining, 1 << 20))
                if not chunk:
                    break
                fh.write(chunk)
                remaining -= len(chunk)
        log(f"POST {parsed.path} name={name} bytes={length - remaining}")
        body = json_bytes({"ok": True, "name": name, "bytes": length - remaining})
        self._reply(200, body)

    def log_message(self, fmt, *args):
        log(f"{self.address_string()} {fmt % args}")


def json_bytes(obj) -> bytes:
    return json.dumps(obj).encode("utf-8")


def main():
    mimetypes.add_type("application/wasm", ".wasm")
    mimetypes.add_type("text/javascript", ".mjs")
    srv = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    log(f"--- server start pid={os.getpid()} port={PORT} root={ROOT}")
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        log("--- server stop")


if __name__ == "__main__":
    main()
