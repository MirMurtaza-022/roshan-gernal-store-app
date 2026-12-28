"""Saves a finger on the Android emulator and opens the app with it."""
from phone import *

def touch(n): subprocess.run(['adb', 'emu', 'finger', 'touch', str(n)], check=True); time.sleep(1.2)
def saved(): return bool(re.search(r'"count":[1-9]', sh('dumpsys fingerprint', False)))

def save_finger():
    sh('locksettings set-pin 1111'); sh('am start -a android.settings.FINGERPRINT_ENROLL'); time.sleep(4)
    for i in range(70):
        if saved(): break
        found = nodes(); words = {label(n): n for n in found}
        button = next((words[w] for w in ('More', 'I agree', 'Agree', 'I AGREE', 'Start', 'Next', 'NEXT', 'Continue', 'OK') if w in words), None)
        if i % 8 == 0: shot(f'finger-save-{i}')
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
    tap('^Settings$'); tap_far('^Use fingerprint$'); find('^Write your PIN$'); type_pin('2580'); time.sleep(3); shot('finger-1-turn-on'); touch(1); find('^Fingerprint turned on$')

    step('a wrong finger does not open the app, the saved finger opens it')
    sh(f'am force-stop {PKG}'); launch(); time.sleep(5); shot('finger-2-ask'); touch(2); time.sleep(2)
    assert not any('khata is empty' in label(n) for n in nodes()), 'a wrong finger opened the app'
    touch(1); find('Your khata is empty'); shot('finger-3-open')

    step('the PIN still works')
    sh(f'am force-stop {PKG}'); launch(); time.sleep(5); tap('^Cancel$'); find('^Write your PIN$'); type_pin('2580'); find('Your khata is empty')
run(main)
