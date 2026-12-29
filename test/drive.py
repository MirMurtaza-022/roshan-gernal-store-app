"""Google Drive backup: a stand-in for Google Drive on this computer, then the real app with the real Google library."""
import gzip, json, threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs
from phone import *

files, asked, state = [], [], {'mode': ''}
class Google(BaseHTTPRequestHandler):
    # Each answer closes its connection, so that "no internet" below is real.
    def log_message(self, *a): pass
    def reply(self, code, body=b''):
        if isinstance(body, dict): body = json.dumps(body).encode()
        self.send_response(code)
        if code != 204: self.send_header('Content-Length', str(len(body)))
        self.end_headers(); self.wfile.write(body)
    def ready(self):
        self.path_, self.q = urlparse(self.path).path, parse_qs(urlparse(self.path).query)
        body = self.rfile.read(int(self.headers.get('Content-Length') or 0))
        if '/drive/v3/' not in self.path_: self.reply(404); return None
        asked.append((self.command, self.path_))
        assert 'Android' not in self.headers['User-Agent'], self.headers['User-Agent']
        if self.headers['Authorization'] != 'Bearer test': self.reply(401); return None
        if state['mode'] == 'full' and self.command == 'POST': self.reply(403, {'error': {'errors': [{'reason': 'storageQuotaExceeded'}]}}); return None
        if state['mode'] == 'auth': self.reply(401); return None
        return body
    def do_GET(self):
        if self.ready() is None: return
        if self.path_ == '/drive/v3/about': return self.reply(200, {'user': {'emailAddress': 'shop@example.com'}})
        if self.path_ == '/drive/v3/files':
            assert self.q['spaces'] == ['appDataFolder'], self.q
            return self.reply(200, {'files': [{k: f[k] for k in ('id', 'name', 'modifiedTime', 'appProperties')} for f in sorted(files, key=lambda f: f['modifiedTime'], reverse=True)]})
        f = next(f for f in files if self.path_ == f"/drive/v3/files/{f['id']}")
        self.reply(200, f['data'])
    def do_POST(self):
        body = self.ready()
        if body is None: return
        mark = self.headers['Content-Type'].split('boundary=')[1].encode()
        _, about, media, end = body.split(b'--' + mark)
        assert end == b'--\r\n', end
        about = json.loads(about.split(b'\r\n\r\n', 1)[1]); assert about['parents'] == ['appDataFolder'], about
        data = media.split(b'\r\n\r\n', 1)[1][:-2]
        files.append({**about, 'id': f'f{len(asked)}', 'modifiedTime': time.strftime('%Y-%m-%dT%H:%M:%S.000Z', time.gmtime()), 'data': data})
        self.reply(200, {'id': files[-1]['id']})
    def do_DELETE(self):
        if self.ready() is None: return
        files[:] = [f for f in files if not self.path_.endswith('/' + f['id'])]
        self.reply(204)

def records(f): return json.loads(gzip.decompress(f['data']))
def names(f): return [p['name'] for p in records(f)['people']]
def settings():
    find('^(Settings|I gave)$')
    if not any(label(n) == 'Settings' for n in nodes()): sh('input keyevent BACK') # The page of a person has no tabs.
    tap('^Settings$'); find('^Shop name')
def tap_last(pattern):
    # The title of a form can have the same text as its button. The button is last.
    find(pattern); press([n for n in nodes() if re.search(pattern, label(n))][-1])
def message(pattern): find(pattern); time.sleep(4) # Then the message is gone and does not cover a button.
def until(test, what, seconds=40):
    end = time.time() + seconds
    while not test():
        assert time.time() < end, what
        time.sleep(1)

def main():
    server = ThreadingHTTPServer(('127.0.0.1', 4173), Google); threading.Thread(target=server.serve_forever, daemon=True).start()
    adb('install', 'update-old.apk'); adb('reverse', 'tcp:4173', 'tcp:4173'); launch(); find('Your khata is empty')

    step('connect with an empty khata: nothing is saved')
    settings(); scroll_to('^Connect Google Drive$'); shot('drive-1-card'); tap_far('^Connect Google Drive$'); find('No backup yet'); find('shop@example.com')
    time.sleep(3); assert not files, 'an empty khata must not be saved'
    tap('^People$')
    tap_to('^Add person$', '^WhatsApp number'); field(0, 'Ali'); next_field('3001234567', '300 1234567'); next_field('1000', '1,000'); tap('^Save$'); allow(); find('Rs 1,000')

    step('the app saves by itself when the user leaves it')
    sh('input keyevent HOME'); until(lambda: files, 'no backup after the user left the app')
    assert len(files) == 1 and names(files[0]) == ['Ali'] and records(files[0])['entries'][0]['amount'] == 100000, files
    assert 'history' not in records(files[0]) and 'device' not in records(files[0])

    step('one file for each day, and only 30 days stay')
    device = files[0]['name'].split('-')[1]
    for d in range(1, 36): files.append({**files[0], 'id': f'old{d}', 'name': f'khanta-{device}-2025-{1 + d // 28:02}-{1 + d % 28:02}.json.gz', 'modifiedTime': f'2025-{1 + d // 28:02}-{1 + d % 28:02}T10:00:00.000Z'})
    files.append({**files[0], 'id': 'other', 'name': 'khanta-0123abcd-2024-01-01.json.gz', 'modifiedTime': '2024-01-01T10:00:00.000Z'})
    first = files[0]['id']
    launch(); settings(); scroll_to('Last backup: Today'); shot('drive-2-on'); tap_far('^Back up now$')
    until(lambda: len(files) == 31, 'more than 30 days of backups stay'); time.sleep(5); ids = {f['id'] for f in files}
    assert first not in ids and 'other' in ids and 'old35' in ids and 'old1' not in ids, ids

    step('Drive is full, then Google wants permission again')
    state['mode'] = 'full'; tap_far('^Back up now$'); message('Your Google Drive is full'); shot('drive-3-full')
    state['mode'] = 'auth'; tap_far('^Back up now$'); message('Google needs your permission')
    tap('^People$'); find('^Google Drive backup needs your help$'); shot('drive-4-home')
    state['mode'] = ''; settings(); n = len(asked); tap_far('^Connect Google Drive$'); until(lambda: ('POST', '/upload/drive/v3/files') in asked[n:], 'no backup after the new permission'); time.sleep(5); find('^Back up now$')
    assert not any('Google needs' in label(x) for x in nodes()), 'the problem is solved'

    step('no internet')
    adb('reverse', '--remove', 'tcp:4173'); tap_far('^Back up now$'); message('Google Drive did not answer'); adb('reverse', 'tcp:4173', 'tcp:4173')

    step('a new phone: connect and get the khata back')
    sh(f'pm clear {PKG}'); time.sleep(4); count = len(files); launch(); find('Your khata is empty')
    settings(); tap_far('^Connect Google Drive$'); find('^Select a backup'); find('People: 1 . Other phone'); shot('drive-5-restore')
    assert len(files) == count, 'the empty phone saved something'
    tap_last('^Restore from Drive$'); allow(); tap('^People$'); find('^Give more to Ali$'); find('Rs 1,000')

    step('stop the backup')
    settings(); tap_far('^Stop Drive backup$'); find('^The app stops saving'); tap_last('^Stop Drive backup$'); scroll_to('^Connect Google Drive$'); n = len(asked)
    sh('input keyevent HOME'); time.sleep(5); assert len(asked) == n, 'the app must not talk to Drive now'

    step('the real app opens Google, or explains the problem')
    adb('uninstall', PKG); adb('install', 'roshan-gernal-store.apk'); sh('cmd connectivity airplane-mode disable'); time.sleep(10); launch(); find('Your khata is empty')
    settings(); tap_far('^Connect Google Drive$')
    seen = ''
    end = time.time() + 90
    while not seen:
        assert time.time() < end, 'no answer from the Google library'
        front = sh('dumpsys activity activities | grep -i ResumedActivity', False)
        if 'com.google.android.gms' in front or 'com.android.settings' in front: seen = 'Google screen: ' + front.strip()[:150]
        else: seen = next((label(n) for n in nodes() if re.search('Google Drive (did not answer|was not connected|backup did not work)|Google needs your permission|This phone needs Google Play', label(n))), '')
    time.sleep(4); shot('drive-6-google'); print('  REAL APP:', seen, flush=True)
    print(sh('logcat -d -s Khata:* | tail -20', False))
    assert n == len(asked), 'the real app must not talk to the stand-in'
run(main)
