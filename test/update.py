"""An old copy of the app finds the new version, shows what is new, downloads it and installs it. Records must stay."""
import json, shutil, urllib.request
from phone import *
NEW = json.load(open('download/update.json', encoding='utf8'))['releases'][0]

def version(): return int(re.search(r'versionCode=(\d+)', sh(f'dumpsys package {PKG}')).group(1))
def open_update():
    tap_to('^New update: version ', '^Update$')

def main():
    shutil.copy('update-new.apk', 'download/roshan-gernal-store.apk')
    adb('install', 'update-old.apk'); assert version() == 1

    step('without a connection there is no message and no error')
    launch(); find('Your khata is empty')
    tap('^Settings$'); find('^Shop name'); sh('input swipe 500 1700 500 300'); time.sleep(1); tap('^Check for updates$'); find('^No internet')
    tap('^People$')
    tap_to('^Add person$', '^WhatsApp number'); field(0, 'Ali'); next_field('3001234567', '300 1234567'); next_field('1000', '1,000'); tap('^Save$'); allow(); find('Rs 1,000')
    sh(f'am force-stop {PKG}')

    server = subprocess.Popen(['node', 'server.js'])
    try:
        adb('reverse', 'tcp:4173', 'tcp:4173')
        for _ in range(20):
            try: urllib.request.urlopen('http://localhost:4173/update.json', timeout=5); break
            except OSError: time.sleep(1)
        step('the message shows the new version and what is new')
        launch(); find(f"^New update: version {re.escape(NEW['version'])}", 60); shot('update-1-home')
        open_update(); find('^' + re.escape(NEW['new']['english'][0])); shot('update-2-new')

        step('the user allows and installs the update')
        tap('^Update$'); n = find('(?i)^allow from this source$|permission from this source'); shot('update-3-allow'); press(n); time.sleep(2)
        sh('input keyevent BACK'); time.sleep(4)
        for _ in range(4):
            # Some Android versions close an app when this permission changes. Then the user opens it and taps Update again.
            if any(re.search('(?i)do you want to (update|install)', label(n)) for n in nodes()): break
            if PKG not in sh('dumpsys activity activities | grep -i ResumedActivity', False): launch()
            shot('update-4-again')
            if any(label(n).startswith('New update') for n in nodes()): open_update()
            if any(label(n) == 'Update' for n in nodes()): tap('^Update$')
            time.sleep(6)
        find('(?i)do you want to (update|install)', 20); shot('update-5-android'); tap('(?i)^(update|install)$')
        end = time.time() + 60
        while version() != NEW['code']:
            assert time.time() < end, 'the new version is not installed'
            time.sleep(2)

        step('the records stay and the message is gone')
        time.sleep(3); launch(); find('^Give more to Ali$'); find('Rs 1,000'); time.sleep(4)
        assert not any('New update' in label(n) for n in nodes()), 'the message must go away'
        shot('update-6-done')
    finally: server.terminate()
run(main)
