"""Shared helpers: control the app on an Android emulator through adb."""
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
    sh('rm -f /sdcard/ui.xml; uiautomator dump /sdcard/ui.xml', False)
    xml = sh('cat /sdcard/ui.xml', False)
    open(f'{OUT}/last.xml', 'w').write(xml)
    try: found = list(ET.fromstring(xml).iter('node'))
    except ET.ParseError: return []
    busy = next((label(n) for n in found if "isn't responding" in label(n)), None)
    if busy:
        # The virtual phone is too slow. This is a failure only if it is our app.
        assert not re.search('Roshan|Khanta', busy), busy
        print('  virtual phone:', busy, flush=True)
        for n in found:
            if label(n) == 'Wait': press(n)
        return []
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
def hold(pattern):
    a, b, c, d = map(int, re.findall(r'-?\d+', find(pattern).get('bounds'))); x, y = (a + c) // 2, (b + d) // 2
    sh(f'input swipe {x} {y} {x} {y} 1200'); time.sleep(1)
def scroll_to(pattern):
    # Move the page until the item is fully between the title and the tabs.
    for _ in range(10):
        for n in nodes():
            if re.search(pattern, label(n)):
                a, b, c, d = map(int, re.findall(r'-?\d+', n.get('bounds')))
                if b > 250 and d < 2100 and d - b > 40: return n
        sh('input swipe 500 1500 500 900 400'); time.sleep(1)
    raise AssertionError(f'not on the page: {pattern}')
def tap_far(pattern): press(scroll_to(pattern))
def type_pin(pin):
    for _ in range(10):
        keys = {label(n): n for n in nodes() if re.fullmatch(r'\d', label(n))}
        if len(keys) == 10: break
        time.sleep(1)
    for d in pin: press(keys[d])
    time.sleep(1.5)
def make_pin(pin):
    tap('^Settings$'); tap_far('^Make a PIN$'); find('^Make a new 4-digit PIN$'); type_pin(pin); find('^Write the same PIN again$'); type_pin(pin)
    code = label(find(r'^\d{3} \d{3} \d{4}$')).replace(' ', ''); shot('lock-code'); tap('^I wrote it on paper$'); find('^App lock turned on$')
    return code
def tap_to(pattern, result):
    # A message from a slow virtual phone can block a tap. Tap again only if the new screen did not open.
    for _ in range(4):
        tap(pattern)
        try: return find(result, 10)
        except AssertionError: pass
    raise AssertionError(f'{pattern} did not open {result}')
def edits():
    for _ in range(8):
        found = [n for n in nodes() if n.get('class') == 'android.widget.EditText']
        if found: return found
        time.sleep(2)
    raise AssertionError('no text field on screen')
def field(i, text, shows=None):
    # The page moves while the keyboard opens, so a tap can miss. Check the text and try again.
    for _ in range(5):
        press(edits()[i]); time.sleep(1)
        now = edits()
        if now[i].get('focused') != 'true': continue
        sh(f"input text '{text}'")
        wait_text(lambda: edits()[i].get('text'), shows or text)
        return
    raise AssertionError(f'field {i} did not get focus')
def settle():
    # A new virtual phone is very busy at first, and Android then closes programs. Wait until it is calm.
    # Messages about other slow programs cover our app and take the typed letters: hide them.
    # run() and startup.py check our own app for crashes and stops.
    sh('settings put global hide_error_dialogs 1')
    end, calm = time.time() + 300, 0
    while time.time() < end:
        load = float(sh('cat /proc/loadavg').split()[0])
        calm = calm + 1 if load < 3 else 0
        if calm == 2: break
        time.sleep(8)
    print('phone load', load, flush=True)
def field_is_clear():
    # The field in use must be fully above the Save button when the keyboard is open.
    for _ in range(6):
        all_nodes = nodes(); box = lambda n: list(map(int, re.findall(r'-?\d+', n.get('bounds'))))
        used = [box(n) for n in all_nodes if n.get('class') == 'android.widget.EditText' and n.get('focused') == 'true']
        save = [box(n) for n in all_nodes if label(n) == 'Save']
        if used and save and used[0][3] <= save[0][1] and used[0][3] - used[0][1] > 60: return
        time.sleep(1)
    raise AssertionError(f'Save covers the field: {used} {save}')
def next_field(text, shows=None):
    sh('input keyevent ENTER'); time.sleep(1.2)
    now = [n for n in edits() if n.get('focused') == 'true']
    assert now, 'Enter did not go to the next field'
    sh(f"input text '{text}'")
    wait_text(lambda: next((n.get('text') for n in edits() if n.get('focused') == 'true'), None), shows or text)
def launch(): sh(f'am start -n {PKG}/.MainActivity')
def allow():
    # The notification question can ignore an early tap. Tap until it is gone.
    try: find(r'^Allow$', 25)
    except AssertionError: return print('  no permission question')
    for _ in range(6):
        n = next((n for n in nodes() if label(n) == 'Allow'), None)
        if n is None: return
        time.sleep(1); press(n); time.sleep(2)
    raise AssertionError('the notification question did not close')
def wait_text(read, text):
    # A slow virtual phone shows typed characters late.
    for _ in range(10):
        got = read()
        if got == text: return
        time.sleep(1)
    raise AssertionError(f'the field has {got!r}, not {text!r}')
def step(name): print('STEP', name, flush=True)

def adb(*args): subprocess.run(['adb', *args], check=True)
def run(main):
    try:
        settle(); sh('cmd connectivity airplane-mode enable'); time.sleep(3)
        assert sh('settings get global airplane_mode_on').strip() == '1'
        sh('logcat -G 8M', False)
        main()
        crashes = sh('logcat -d -b crash', False)
        if crashes.strip(): print('CRASH LOG', crashes[-6000:])
        assert PKG not in crashes, 'our app crashed'
        stops = [x for x in sh('logcat -d -b events', False).splitlines() if 'am_anr' in x and PKG in x]
        assert not stops, f'our app stopped responding: {stops}'
        print('ALL PASSED')
    except BaseException:
        shot('failure'); print(sh('logcat -d -s chromium:* AndroidRuntime:E Khata:* | tail -60', False)); raise
