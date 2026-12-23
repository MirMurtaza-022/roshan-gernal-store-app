"""Records from version 1 must stay when the user installs the new version on top."""
from phone import *
def main():
    adb('install', 'test/old/v1.apk'); launch(); find('Your khata is empty')
    tap_to('^Add person$', '^WhatsApp number'); field(0, 'Ali'); field(1, '03001234567'); field(2, '1000'); tap('^Save$'); allow(); find('Rs 1,000')
    step('install the new version on top')
    adb('install', '-r', 'roshan-gernal-store.apk'); launch()
    find('^Give more to Ali$'); find('Rs 1,000'); shot('upgrade-home')
    tap_to('^Give more to Ali$', '^I gave: Ali$'); time.sleep(1); field(0, '500'); tap('^Save$'); find('Rs 1,500')
run(main)
