"""Takes pictures of the app icon and of the first seconds of a start, and makes sure that the loading screen goes away."""
from phone import *

def drawer():
    sh('input keyevent HOME'); time.sleep(2)
    for _ in range(4):
        sh('input swipe 540 1900 540 500 300'); time.sleep(3)
        n = next((n for n in nodes() if label(n) == 'Khanta'), None)
        if n is not None: return n
    raise AssertionError('no Khanta icon on the phone')

def main():
    adb('install', '-r', 'roshan-gernal-store.apk')
    for name, before in [('first', f'pm clear {PKG}'), ('cold', f'am force-stop {PKG}')]:
        step(f'{name} start'); sh(before); time.sleep(4)
        a, b, c, d = map(int, re.findall(r'-?\d+', drawer().get('bounds'))); shot('logo-1-icon')
        sh(f'input tap {(a + c) // 2} {(b + d) // 2}; for i in 1 2 3 4 5 6 7 8; do screencap -p /sdcard/s$i.png; done')
        for i in range(1, 9): adb('pull', f'/sdcard/s{i}.png', f'{OUT}/logo-2-{name}-{i}.png')
        find('Your khata is empty'); time.sleep(1); shot(f'logo-3-{name}-open')
        assert not any('Smart Business' in label(n) for n in nodes()), 'the loading screen did not go away'
run(main)
