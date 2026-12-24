"""Opens the payment page in Chrome on the virtual phone, as a customer does from WhatsApp."""
from phone import *
DETAILS = '#n=03451112223&h=Mir&s=Roshan+Gernal+Store&l=r&a=1200'

def open_page(kind):
    sh(f"am start -a android.intent.action.VIEW -d 'http://localhost:4173/{kind}{DETAILS}' com.android.chrome")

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
        open_page('nayapay'); find('Rs 1,200', 90); find('03451112223'); find('^Mir$'); shot('pay-page')

        step('one tap copies the number and opens the app')
        sh('logcat -c'); tap('^Number copy karein aur NayaPay'); time.sleep(5); shot('pay-app')
        log = sh('logcat -d -s PayStub:I'); print(log)
        assert 'https://www.nayapay.com/inapp/home|03451112223' in log

        step('without the app, the store page opens')
        open_page('jazzcash'); tap('^Number copy karein aur JazzCash', 60); time.sleep(8); shot('pay-store')
        screen = ' '.join(label(n) for n in nodes()) + sh('dumpsys activity activities | grep -iE "ResumedActivity|dat=" | head', False)
        print(screen[:1500])
        assert 'play.google.com' in screen or 'com.android.vending' in screen

        step('a damaged link gives clear help')
        sh("am start -a android.intent.action.VIEW -d 'http://localhost:4173/jazzcash#n=0345' com.android.chrome"); find('^This link is not complete', 60)
        print('ALL PASSED')
    except BaseException:
        shot('failure'); print(sh('logcat -d -t 150 -s chromium:* ActivityTaskManager:I', False)); raise
    finally: server.terminate()
main()
