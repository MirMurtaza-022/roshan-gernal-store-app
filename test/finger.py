"""Saves a finger on the Android emulator and opens the app with it."""
from phone import *

def touch(n):
    adb('emu', 'finger', 'touch', str(n)); time.sleep(.6); adb('emu', 'finger', 'remove'); time.sleep(.6)
def saved(): return bool(re.search(r'"count":[1-9]', sh('dumpsys fingerprint', False)))

def save_finger():
    sh('locksettings set-pin 1111'); sh('am start -a android.settings.FINGERPRINT_ENROLL'); time.sleep(4)
    for i in range(70):
        if saved(): break
        found = nodes(); print(i, [label(n)[:40] for n in found if label(n)], flush=True) # Android does not allow pictures here.
        button = next((n for n in found if re.fullmatch('(?i)more|i agree|agree|start|next|continue|ok|done', label(n))), None)
        if any(n.get('class') == 'android.widget.EditText' for n in found): sh('input text 1111'); sh('input keyevent ENTER'); time.sleep(3)
        elif button is not None: press(button); time.sleep(1.5)
        else: touch(1)
    assert saved(), 'the virtual phone did not save the finger'
    sh('input keyevent HOME')

def main():
    adb('install', '-r', 'roshan-gernal-store.apk'); launch(); find('Your khata is empty'); make_pin('2580')
    assert not any(label(n) == 'Use fingerprint' for n in nodes()), 'no finger is saved yet'
    step('save a finger on the phone'); save_finger()
    sh(f'am force-stop {PKG}'); launch(); find('^Write your PIN$'); type_pin('2580'); find('Your khata is empty')

    step('turn on the fingerprint')
    tap('^Settings$'); tap_far('^Use fingerprint$'); find('^Write your PIN$'); type_pin('2580'); time.sleep(3); touch(1); find('^Fingerprint turned on$')

    step('a wrong finger does not open the app, the saved finger opens it')
    sh(f'am force-stop {PKG}'); launch(); time.sleep(5); shot('finger-1-ask'); touch(2); time.sleep(2)
    assert not any('khata is empty' in label(n) for n in nodes()), 'a wrong finger opened the app'
    touch(1); find('Your khata is empty'); shot('finger-2-open')

    step('the PIN still works')
    sh(f'am force-stop {PKG}'); launch(); time.sleep(5); tap('^Cancel$'); find('^Write your PIN$'); type_pin('2580'); find('Your khata is empty')
run(main)
