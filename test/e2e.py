"""Uses the real signed app on an Android emulator, with the internet off."""
import calendar
from phone import *

def add_contact(name, number):
    sh('content insert --uri content://com.android.contacts/raw_contacts --bind account_type:n: --bind account_name:n:')
    rid = max(map(int, re.findall(r'_id=(\d+)', sh('content query --uri content://com.android.contacts/raw_contacts --projection _id'))))
    data = f'content insert --uri content://com.android.contacts/data --bind raw_contact_id:i:{rid} --bind mimetype:s:vnd.android.cursor.item/'
    sh(f'{data}name --bind data1:s:{name}'); sh(f'{data}phone_v2 --bind data1:s:{number} --bind data2:i:2')

def main():
    adb('install', '-r', 'roshan-gernal-store.apk'); adb('install', '-r', 'stub.apk')
    add_contact('Hamid', '+923111234567'); add_contact('Ali', '0300-1234567')
    launch(); find('Your khata is empty'); shot('01-empty')

    step('write a person who took 1,000')
    tap('^Add person$'); time.sleep(1); shot('02-form')
    field(0, 'Ali'); next_field('03001234567', '300 1234567'); next_field('1000', '1,000'); field_is_clear(); shot('03-form-keyboard')
    tap('^Save$'); allow(); find('Rs 1,000')

    step('get 300')
    tap('^I got$'); time.sleep(1); field(0, '300'); find('Rs 700'); shot('04-got'); tap('^Save$'); find('Remind on WhatsApp'); find('Rs 700'); find(r'\+92 300 1234567'); shot('05-person')

    step('records stay after the app is killed')
    sh(f'am force-stop {PKG}'); launch(); find('^Give more to Ali$'); find('Rs 700')

    step('the same person takes 500 more')
    tap_to('^Give more to Ali$', '^I gave: Ali$'); time.sleep(1); field(0, '500'); find('Rs 1,200'); shot('06-more'); tap('^Save$'); find('^Give more to Ali$'); find('Rs 1,200')

    step('add a person from contacts')
    tap('^Add person$'); tap('^Choose from contacts'); time.sleep(2); shot('07-contacts'); tap('^Hamid'); find('^Hamid$'); time.sleep(1)
    end = time.time() + 12
    while 'mInputShown=true' not in sh('dumpsys input_method'):
        assert time.time() < end, 'keyboard is not open'
        time.sleep(1)
    fields = [n.get('text') for n in edits()]
    assert fields[0] == 'Hamid' and fields[1] == '311 1234567', fields
    field_is_clear(); sh("input text '1000'"); time.sleep(1); field_is_clear(); shot('08-contact-form'); tap('^Save$'); find('^Hamid$'); find('Rs 1,000')
    sh('input keyevent BACK'); find('Rs 2,200'); shot('09-home')

    step('I took goods from a new person')
    tap_to('^Add person$', '^WhatsApp number'); find('^They took$'); tap('^You took$'); time.sleep(1)
    field(0, 'Bilal'); sh('input keyevent ENTER'); time.sleep(1.2); next_field('400'); field_is_clear(); shot('09b-you-took'); tap('^Save$'); find('^You must pay$'); find('Rs 400'); shot('09c-you-took-saved')
    sh('input keyevent BACK'); find('Rs 2,200'); find('Rs 400'); find('^Give more to Bilal$')

    step('select many people, delete them and undo')
    hold('^Hamid'); find('^1 selected$'); tap('^Bilal'); find('^2 selected$'); shot('09d-selected')
    tap('^Delete$'); find('^Delete people: 2$'); shot('09e-delete'); tap('^Delete$'); find('^Deleted: 2'); tap('^Undo$'); find('Rs 2,200'); find('^Give more to Bilal$'); find('^Give more to Hamid$')
    tap('^Select$'); tap('^Select all$'); find('^3 selected$'); sh('input keyevent BACK'); find('^You will get$')
    hold('^Ali'); tap('^Remind$'); find('^Only the people that you selected'); assert not any(label(n) == 'Hamid' for n in nodes()); shot('09f-remind')
    tap('^People$'); find('^Give more to Ali$')

    step('a contact who is already here opens the new amount directly')
    tap('^Add person$'); tap('^Choose from contacts'); time.sleep(2); tap('^Ali'); find('^I gave: Ali$'); shot('10-already')
    tap('^Cancel$')

    step('add a JazzCash account for online payment')
    tap_to('^Reminders$', '^Payment accounts'); tap_to('^Payment accounts', '^Add account$'); tap_to('^Add account$', '^Account mobile number')
    find('^Easypaisa$'); field(0, '034511122', '345 11122'); tap('^Save$'); find('^Write all 10 digits')
    field(0, '239999', '345 1112223'); next_field('Mir'); field_is_clear(); shot('10b-account-form'); tap('^Save$')
    find(r'\+92 345 1112223'); time.sleep(1); shot('10c-accounts'); sh('input keyevent BACK'); find('^Message$')

    step('WhatsApp gets the correct number and message')
    sh('logcat -c'); find('^Message$'); tap('^Send$'); time.sleep(2)
    log = sh('logcat -d -s WAStub:I'); print(log)
    assert '923001234567|Assalam o Alaikum Ali, Roshan Gernal Store' in log and 'Rs 1,200' in log
    assert 'JazzCash: 03451112223 (Mir)' in log
    assert 'https://roshan-gernal-store-app.vercel.app/jazzcash#n=03451112223&h=Mir&s=Roshan+Gernal+Store&l=r&a=1200 ' in log
    find('WhatsApp opened'); shot('11-reminders')
    sh('input keyevent BACK'); find('You will get')

    step('the user edits the message, and WhatsApp gets the new text')
    tap_to('^Reminders$', '^Edit message$'); tap_to('^Edit message$', '^The customer sees this$')
    tap(r'^\+ Shop name$'); time.sleep(1); sh("input text '%sCall%s0300.%sThank%syou'"); time.sleep(2); field_is_clear(); shot('11b-message')
    tap('^Save$'); find('Roshan Gernal Store Call 0300. Thank you'); shot('11c-message-saved')
    sh('logcat -c'); tap('^Send again$'); time.sleep(2)
    log = sh('logcat -d -s WAStub:I'); print(log)
    assert '923001234567|Assalam o Alaikum Ali, ' in log and 'Roshan Gernal Store Call 0300. Thank you' in log and 'Rs 1,200' in log
    assert 'JazzCash: 03451112223 (Mir)' in log
    find('^Edit message$'); sh('input keyevent BACK'); find('You will get')

    step('save a backup, erase the app, restore')
    tap('^Settings$'); find('^Shop name'); sh('input swipe 500 1500 500 300'); time.sleep(1); tap('^Save backup$')
    find('^khanta-backup-.*'); tap('(?i)^save$'); find('^Backup$')
    for _ in range(10):
        files = sh('find /sdcard/ -name "khanta-backup-*.json" -size +0 2>/dev/null', False).split()
        if files: break
        time.sleep(1)
    assert files, 'backup file is missing'
    sh(f'pm clear {PKG}'); time.sleep(4); launch(); find('Your khata is empty')
    tap('^Settings$'); find('^Shop name'); sh('input swipe 500 1500 500 300'); time.sleep(1); tap('^Restore backup$'); time.sleep(2); tap(r'^khanta-backup-.*json'); allow()
    tap('^People$'); find('Rs 2,200'); find('Rs 1,200')
    tap('^Reminders$'); find('JazzCash: 03451112223'); find('Call 0300. Thank you')

    step('Urdu')
    tap('^Settings$'); time.sleep(1); sh('input swipe 500 500 500 1700'); time.sleep(1); tap('^اردو$'); tap('^لوگ$'); find('آپ کو ملیں گے'); shot('12-urdu')

    step('month-end notification')
    adb('root'); time.sleep(4); adb('wait-for-device')
    sh('settings put global auto_time 0'); launch()
    assert f'{PKG}.MONTH_END' in sh('dumpsys alarm'), 'no alarm'
    sh('input keyevent HOME')
    y, m = map(int, sh('date +%Y-%m').strip().split('-'))
    sh(f'date {m:02}{calendar.monthrange(y, m)[1]:02}1905{y}.00'); sh('am broadcast -a android.intent.action.TIME_SET', False); time.sleep(6)
    for _ in range(5):
        sh('cmd statusbar expand-notifications'); time.sleep(2)
        try: find('مہینے کا آخر: یاد دہانی بھیجیں', 8); break
        except AssertionError: pass
    find('مہینے کا آخر: یاد دہانی بھیجیں', 5); shot('13-notification')
    tap('مہینے کا آخر: یاد دہانی بھیجیں'); find('مہینے کے آخر کی یاد دہانی کا وقت ہے'); shot('14-due')
    sh('input keyevent HOME'); sh('input swipe 540 1800 540 500'); time.sleep(3); shot('15-logo')
    assert "label='Khanta'" in subprocess.run('$(ls -d $ANDROID_HOME/build-tools/*/ | tail -1)aapt2 dump badging roshan-gernal-store.apk', shell=True, capture_output=True, text=True).stdout
run(main)
