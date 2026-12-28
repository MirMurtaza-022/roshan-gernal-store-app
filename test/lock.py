"""The PIN lock, recently deleted and the history, on an Android emulator."""
from phone import *

def no_records():
    for _ in range(10):
        words = [label(n) for n in nodes()]
        if 'Write your PIN' in words: break
        time.sleep(1)
    assert 'Write your PIN' in words and not any(re.search('Ali|Rs ', w) for w in words), words

def main():
    adb('install', '-r', 'roshan-gernal-store.apk'); launch(); find('Your khata is empty')
    tap_to('^Add person$', '^WhatsApp number'); field(0, 'Ali'); next_field('3001234567', '300 1234567'); next_field('1000', '1,000'); tap('^Save$'); allow(); find('Rs 1,000')
    sh('input keyevent BACK'); find('^Protect your khata with a PIN$'); shot('lock-1-ask')

    step('make a PIN')
    code = make_pin('2580'); sh(f'am force-stop {PKG}'); launch(); find('^Write your PIN$'); no_records(); shot('lock-2-locked')

    step('5 wrong PINs: the user must wait, also after the app is closed')
    for _ in range(5): type_pin('1397')
    find('^Too many wrong tries'); shot('lock-3-wait')
    sh('input keyevent BACK'); time.sleep(2); assert PKG not in sh('dumpsys activity activities | grep -i ResumedActivity', False)
    launch(); find('^Write your PIN$'); no_records()
    for _ in range(5): type_pin('1397')
    sh(f'am force-stop {PKG}'); launch(); find('^Too many wrong tries')
    end = time.time() + 200
    while True:
        words = [label(n) for n in nodes()]
        if 'Write your PIN' in words and not any(w.startswith('Too many') for w in words): break
        assert time.time() < end, 'the wait does not end'
        time.sleep(3)
    type_pin('2580'); find('Rs 1,000'); find('^Give more to Ali$')

    step('a short time away does not lock, 1 minute away locks')
    sh('input keyevent HOME'); time.sleep(8); launch(); find('^Give more to Ali$')
    sh('input keyevent HOME'); time.sleep(3); sh('input keyevent KEYCODE_APP_SWITCH'); time.sleep(3); shot('lock-4-open-apps'); sh('input keyevent HOME'); time.sleep(65); launch(); find('^Write your PIN$'); no_records()
    type_pin('2580'); find('^Give more to Ali$')

    step('delete asks for the PIN, and the person can come back')
    tap('^Ali'); tap('^Edit person$'); tap_to('^Delete person$', '^Write your PIN$'); sh('input keyevent BACK'); find('^Delete person$')
    tap_to('^Delete person$', '^Write your PIN$'); shot('lock-5-delete'); type_pin('2580'); find('Your khata is empty')
    tap('^Settings$'); tap_far('^Recently deleted$'); find('^30 days left$'); shot('lock-6-deleted'); tap('^Bring back$'); find('^Nothing was deleted')
    sh('input keyevent BACK'); tap_far('^History'); find('^Person brought back: Ali$'); find('^Person deleted: Ali$'); find('^Wrong PIN: 5 times$'); shot('lock-7-history')
    tap('^People$'); find('Rs 1,000')

    step('the recovery code makes a new PIN')
    sh(f'am force-stop {PKG}'); launch(); tap_to('^I forgot the PIN$', '^Write your recovery code$'); field(0, code); tap('^Open$')
    find('^Make a new 4-digit PIN$'); type_pin('3690'); find('^Write the same PIN again$'); type_pin('3690')
    new = label(find(r'^\d{3} \d{3} \d{4}$')).replace(' ', ''); assert new != code; tap('^I wrote it on paper$'); find('Rs 1,000')
    sh(f'am force-stop {PKG}'); launch(); find('^Write your PIN$'); type_pin('2580'); find('^Wrong PIN'); type_pin('3690'); find('Rs 1,000')

    step('turn off the lock')
    tap('^Settings$'); tap_far('^Turn off the lock$'); find('^Write your PIN$'); type_pin('3690'); find('^App lock turned off$')
    sh(f'am force-stop {PKG}'); launch(); find('Rs 1,000')
run(main)
