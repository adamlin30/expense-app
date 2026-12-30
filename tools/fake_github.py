#!/usr/bin/env python3
"""開發測試用：在本機假冒 GitHub Contents API，讓 App 的同步功能可以離線測試（不會碰到真的 repo）。

用法：python3 tools/fake_github.py [資料夾] [埠號]     預設資料夾 ~/Documents/expense-data/data，埠號 8780
App 端：在瀏覽器 console 執行
  localStorage.setItem('expense.apiBase', 'http://127.0.0.1:8780')
  localStorage.setItem('expense.settings', JSON.stringify({repo: 'adamlin30/expense-data', token: 'TESTTOKEN'}))

注意：App 有 CSP，只允許連線到 api.github.com。測試時要略過 CSP（例如 CDP 的 Page.setBypassCSP，或暫時拿掉 index.html 的 CSP meta）。

管理端點（測試用）
  GET  /__admin/stats           各種請求次數與檔案清單
  GET  /__admin/file?name=X     讀取檔案原文
  POST /__admin/offline         {"on": true}  之後的請求都直接斷線，模擬沒有網路
  POST /__admin/inject          {"name": "2026-12.json", "text": "..."}  在下一次 PUT 之前，先讓別人改掉這個檔案，模擬兩人同時上傳
"""
import base64
import hashlib
import json
import os
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, unquote, urlparse

SRC = sys.argv[1] if len(sys.argv) > 1 else os.path.expanduser('~/Documents/expense-data/data')
PORT = int(sys.argv[2]) if len(sys.argv) > 2 else 8780
TOKEN = 'TESTTOKEN'
DIR = '/repos/adamlin30/expense-data/contents/data'

lock = threading.Lock()
files = {}      # name -> {'text', 'sha'}
stats = {'list': 0, 'get': 0, 'put': 0, 'conflict': 0}
offline = False
inject = None
counter = 0


def new_sha(text):
    global counter
    counter += 1
    return hashlib.sha1(f'{counter}{text}'.encode()).hexdigest()


if os.path.isdir(SRC):
    for name in sorted(os.listdir(SRC)):
        if name.endswith('.json'):
            text = open(os.path.join(SRC, name), encoding='utf-8').read()
            files[name] = {'text': text, 'sha': new_sha(text)}


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def reply(self, status, obj=None, raw=None):
        body = raw.encode() if raw is not None else json.dumps(obj, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Headers', '*')
        self.send_header('Access-Control-Allow-Methods', '*')
        self.send_header('Content-Type', 'text/plain; charset=utf-8' if raw is not None else 'application/json')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        if self.command != 'HEAD':
            self.wfile.write(body)

    def body(self):
        n = int(self.headers.get('Content-Length') or 0)
        return json.loads(self.rfile.read(n) or b'{}')

    def do_OPTIONS(self):
        self.reply(204, {})

    def handle_any(self):
        global offline, inject
        u = urlparse(self.path)
        path = unquote(u.path)
        with lock:
            if path.startswith('/__admin/'):
                if path == '/__admin/stats':
                    return self.reply(200, {**stats, 'files': {k: v['sha'][:7] for k, v in files.items()}})
                if path == '/__admin/file':
                    f = files.get(parse_qs(u.query)['name'][0])
                    return self.reply(200, raw=f['text']) if f else self.reply(404, {})
                if path == '/__admin/offline':
                    offline = bool(self.body().get('on'))
                    return self.reply(200, {'offline': offline})
                if path == '/__admin/inject':
                    inject = self.body()
                    return self.reply(200, {'ok': True})
                return self.reply(404, {})
            if offline:
                self.close_connection = True
                self.connection.close()
                return
            if self.headers.get('Authorization') != f'Bearer {TOKEN}':
                return self.reply(401, {'message': 'Bad credentials'})
            if path == DIR:
                stats['list'] += 1
                return self.reply(200, [{'name': n, 'type': 'file', 'sha': f['sha']} for n, f in files.items()])
            if path.startswith(DIR + '/'):
                name = path[len(DIR) + 1:]
                if self.command == 'GET':
                    stats['get'] += 1
                    f = files.get(name)
                    if not f:
                        return self.reply(404, {'message': 'Not Found'})
                    return self.reply(200, {'name': name, 'sha': f['sha'], 'encoding': 'base64', 'content': base64.encodebytes(f['text'].encode()).decode()})
                if self.command == 'PUT':
                    stats['put'] += 1
                    req = self.body()
                    if inject:
                        text = inject['text']
                        files[inject['name']] = {'text': text, 'sha': new_sha(text)}
                        inject = None
                    cur = files.get(name)
                    if cur and not req.get('sha'):
                        stats['conflict'] += 1
                        return self.reply(422, {'message': "Invalid request. \"sha\" wasn't supplied."})
                    if cur and cur['sha'] != req.get('sha'):
                        stats['conflict'] += 1
                        return self.reply(409, {'message': f'{name} does not match {req.get("sha")}'})
                    text = base64.b64decode(req['content']).decode()
                    files[name] = {'text': text, 'sha': new_sha(text)}
                    return self.reply(200, {'content': {'sha': files[name]['sha']}})
            self.reply(404, {'message': 'Not Found'})

    do_GET = do_PUT = do_POST = handle_any


if __name__ == '__main__':
    print(f'假 GitHub API：http://127.0.0.1:{PORT}（{len(files)} 個檔案，token = {TOKEN}）')
    ThreadingHTTPServer(('127.0.0.1', PORT), Handler).serve_forever()
