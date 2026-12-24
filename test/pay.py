"""Opens the payment page in Chrome on the virtual phone, as a customer does from WhatsApp."""
import json, urllib.request
from phone import *
DETAILS = '#n=03451112223&h=Mir&s=Roshan+Gernal+Store&l=r&a=1200'

def open_page(kind):
    sh(f"am start -a android.intent.action.VIEW -d 'http://localhost:4173/{kind}{DETAILS}' com.android.chrome")

def see(pattern, timeout=90):
    # Chrome can show its own questions on top of the page. Answer them as a customer does.
    end = time.time() + timeout
    while True:
        found = nodes()
        for n in found:
            if re.search(pattern, label(n)): return n
        for n in found:
            if re.search('^(No thanks|No, thanks|Got it|Use without an account)$', label(n)): press(n); break
        assert time.time() < end, f'not on screen: {pattern}'
        time.sleep(.5)

def open_pages():
    adb('forward', 'tcp:9222', 'localabstract:chrome_devtools_remote')
    with urllib.request.urlopen('http://localhost:9222/json', timeout=15) as answer:
        return [p['url'] for p in json.load(answer) if p.get('type') == 'page']

problems = []
def see_store(name):
    time.sleep(1); shot(f'pay-tap-{name}')
    end = time.time() + 75
    while True:
        screen = ' '.join(label(n) for n in nodes()) + sh('dumpsys activity activities | grep -i ResumedActivity', False)
        if 'play.google.com' in screen or 'com.android.vending' in screen: return shot(f'pay-store-{name}')
        if time.time() > end:
            shot(f'pay-store-{name}'); adb('forward', 'tcp:9222', 'localabstract:chrome_devtools_remote')
            print(screen[:600]); print(subprocess.run('curl -s -m 10 localhost:9222/json | grep -E "url|title"', shell=True, capture_output=True, text=True).stdout)
            print(sh('logcat -d | grep -E " (cr_|chromium|ActivityTaskManager: START)" | tail -30', False))
            return problems.append(name)
        time.sleep(2)

def main():
    server = subprocess.Popen(['node', 'server.js'])
    try:
        settle()
        adb('install', '-r', 'pay-stub.apk'); adb('reverse', 'tcp:4173', 'tcp:4173')
        # A real app proves that it owns its web address. The stand-in cannot, so allow it here.
        sh('pm set-app-links-user-selection --user 0 --package com.nayapay.app true all')
        sh("echo 'chrome --disable-fre --no-default-browser-check --no-first-run' > /data/local/tmp/chrome-command-line")
        sh('am set-debug-app --persistent com.android.chrome')

        step('the page shows the amount, number and name')
        open_page('nayapay'); see('Rs 1,200'); see('03451112223'); see('^Mir$'); shot('pay-page')

        step('one tap copies the number and opens the app')
        sh('logcat -c'); press(see('^Number copy karein aur NayaPay')); time.sleep(5); shot('pay-app')
        log = sh('logcat -d -s PayStub:I'); print(log)
        assert 'https://www.nayapay.com/inapp/home|03451112223' in log
        sh('input keyevent BACK'); time.sleep(5)
        # The page must stay, and not go to the store, after the app opened. Ask Chrome itself: after a return
        # from another app, the screen reader data of Chrome on Android 15 can miss the page text.
        front = sh('dumpsys activity activities | grep -i ResumedActivity', False); pages = open_pages(); shot('pay-return'); print(front, pages)
        assert 'com.android.chrome' in front and 'com.android.vending' not in front, front
        assert any('/nayapay#' in p for p in pages) and not any('play.google.com' in p for p in pages), pages

        step('without the app, the store page opens')
        open_page('jazzcash'); time.sleep(3); press(see('^Number copy karein aur JazzCash')); see_store('button')
        open_page('easypaisa'); time.sleep(3); press(see('^App nahin khuli')); see_store('link')
        assert not problems, f'the store page did not open: {problems}'

        step('a damaged link gives clear help')
        sh("am start -a android.intent.action.VIEW -d 'http://localhost:4173/jazzcash#n=0345' com.android.chrome"); see('^This link is not complete')
        print('ALL PASSED')
    except BaseException:
        shot('failure'); print(sh('logcat -d -t 150 -s chromium:* ActivityTaskManager:I', False)); raise
    finally: server.terminate()
main()
