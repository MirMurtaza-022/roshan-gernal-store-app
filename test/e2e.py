"""Uses the real signed app on an Android emulator, with the internet off."""
import os, re, subprocess, sys, time
import xml.etree.ElementTree as ET
PKG = 'com.roshangernalstore.khata'
OUT = 'e2e-out'; os.makedirs(OUT, exist_ok=True)

def sh(cmd, check=True):
    r = subprocess.run(['adb', 'shell', cmd], capture_output=True, text=True, timeout=90)
    if check and r.returncode: raise RuntimeError(f'{cmd}: {r.stdout}{r.stderr}')
    return r.stdout
def shot(name):
    with open(f'{OUT}/{name}.png', 'wb') as f: subprocess.run(['adb', 'exec-out', 'screencap', '-p'], stdout=f, timeout=60)
def nodes():
    sh('uiautomator dump /sdcard/ui.xml', False)
    xml = sh('cat /sdcard/ui.xml', False)
    open(f'{OUT}/last.xml', 'w').write(xml)
    try: found = list(ET.fromstring(xml).iter('node'))
    except ET.ParseError: return []
    return found
def label(n): return n.get('text') or n.get('content-desc') or ''
def find(pattern, timeout=40):
    end = time.time() + timeout
    while True:
        for n in nodes():
            if re.search(pattern, label(n)): return n
        if time.time() > end: raise AssertionError(f'not on screen: {pattern}')
        time.sleep(.5)
def press(n):
    a, b, c, d = map(int, re.findall(r'-?\d+', n.get('bounds')))
    sh(f'input tap {(a + c) // 2} {(b + d) // 2}'); time.sleep(.8)
def tap(pattern, timeout=40): press(find(pattern, timeout))
def field(i, text):
    # The page moves while the keyboard opens, so a tap can miss. Check the text and try again.
    for _ in range(5):
        press([n for n in nodes() if n.get('class') == 'android.widget.EditText'][i]); time.sleep(1)
        now = [n for n in nodes() if n.get('class') == 'android.widget.EditText']
        if now[i].get('focused') != 'true': continue
        sh(f"input text '{text}'"); time.sleep(.7)
        got = [n for n in nodes() if n.get('class') == 'android.widget.EditText'][i].get('text')
        assert got == text, f'field {i} has {got!r}, not {text!r}'
        return
    raise AssertionError(f'field {i} did not get focus')
def settle():
    # A new virtual phone is very busy at first, and Android then closes programs. Wait until it is calm.
    end = time.time() + 240
    while time.time() < end:
        load = float(sh('cat /proc/loadavg').split()[0])
        if load < 4: break
        time.sleep(5)
    print('phone load', load, flush=True)
def launch(): sh(f'am start -n {PKG}/.MainActivity')
def allow():
    try: tap(r'^Allow$', 12)
    except AssertionError: print('  no permission question')
def step(name): print('STEP', name, flush=True)

def main():
    settle()
    step('install, internet off')
    subprocess.run(['adb', 'install', '-r', 'roshan-gernal-store.apk'], check=True)
    subprocess.run(['adb', 'install', '-r', 'stub.apk'], check=True)
    sh('cmd connectivity airplane-mode enable'); time.sleep(3)
    assert sh('settings get global airplane_mode_on').strip() == '1'
    launch(); find('Your khata is empty'); find('Saved on this phone'); shot('1-empty')

    step('add a person who owes 1,000')
    tap('^Add person$'); time.sleep(1)
    field(0, 'Ali'); field(1, '03001234567'); field(2, '1000'); shot('2-form')
    tap('^Save$'); allow(); find('Rs 1,000')

    step('get 300')
    tap('^I got$'); time.sleep(1); field(0, '300'); tap('^Save$'); find('Rs 700'); shot('3-person')

    step('records stay after the app is killed and after an update')
    sh(f'am force-stop {PKG}'); launch(); find('Rs 700')
    subprocess.run(['adb', 'install', '-r', 'roshan-gernal-store.apk'], check=True)
    launch(); find('Rs 700'); shot('4-home')

    step('WhatsApp gets the correct number and message')
    sh('logcat -c'); tap('^Reminders$'); find('^Message$'); tap('^Send$'); time.sleep(2)
    log = sh('logcat -d -s WAStub:I'); print(log)
    assert '923001234567|Assalam o Alaikum Ali, Roshan Gernal Store' in log and 'Rs 700' in log
    find('WhatsApp opened'); shot('5-reminders')

    step('back key goes to the people list')
    sh('input keyevent BACK'); find('You will get')

    step('save a backup, erase the app, restore')
    tap('^Settings$'); tap('^Save backup$'); time.sleep(2); shot('6-save'); tap('(?i)^save$'); time.sleep(3)
    files = sh('find /sdcard/ -name "roshan-gernal-store-*.json" 2>/dev/null', False).split()
    assert files, 'backup file is missing'
    assert '"Ali"' in sh(f'cat {files[0]}')
    sh(f'pm clear {PKG}'); launch(); find('Your khata is empty')
    tap('^Settings$'); tap('^Restore backup$'); time.sleep(2); shot('7-open'); tap(r'^roshan-gernal-store-.*json'); allow()
    tap('^People$'); find('Rs 700'); shot('8-restored')

    step('month-end notification')
    subprocess.run(['adb', 'root'], check=True); time.sleep(4); subprocess.run(['adb', 'wait-for-device'], check=True)
    sh('settings put global auto_time 0'); launch()
    alarms = sh('dumpsys alarm'); assert f'{PKG}.MONTH_END' in alarms, 'no alarm'
    sh('input keyevent HOME')
    now = sh('date +%Y-%m').strip()
    y, m = map(int, now.split('-')); import calendar
    sh(f'date {m:02}{calendar.monthrange(y, m)[1]:02}1905{y}.00'); sh('am broadcast -a android.intent.action.TIME_SET', False); time.sleep(6)
    sh('cmd statusbar expand-notifications'); find('Month end: send reminders'); find('1 person must still pay you'); shot('9-notification')
    tap('Month end: send reminders'); find('Month-end reminders are due now'); shot('10-due')
    assert 'FATAL EXCEPTION' not in sh('logcat -d -s AndroidRuntime:E')
    print('ALL PASSED')

try: main()
except BaseException:
    shot('failure'); print(sh('logcat -d -t 150 -s chromium:* AndroidRuntime:E Khata:*', False)); raise
