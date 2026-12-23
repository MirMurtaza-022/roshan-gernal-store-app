"""Starts the app many times: normal cold starts, and starts directly after its data is erased."""
import subprocess, sys, time
PKG = 'com.roshangernalstore.khata'
def sh(cmd, t=30):
    try: return subprocess.run(['adb', 'shell', cmd], capture_output=True, text=True, timeout=t).stdout
    except subprocess.TimeoutExpired: return 'TIMEOUT'
def ready():
    sh('uiautomator dump /sdcard/ui.xml'); return 'Your khata is empty' in sh('cat /sdcard/ui.xml')
def settle():
    # A new virtual phone is very busy at first, and Android then closes programs. Wait until it is calm.
    end = time.time() + 240
    while time.time() < end:
        load = float(sh('cat /proc/loadavg').split()[0])
        if load < 4: break
        time.sleep(5)
    print('phone load', load, flush=True)
settle()
subprocess.run(['adb', 'install', '-r', 'roshan-gernal-store.apk'], check=True)
subprocess.run(['adb', 'root'], check=True); time.sleep(4); subprocess.run(['adb', 'wait-for-device'], check=True)
settle()
sh('cmd connectivity airplane-mode enable')
bad = {'cold': 0, 'erase': 0}
for kind, before in [('cold', f'am force-stop {PKG}'), ('erase', f'pm clear {PKG}')]:
    for i in range(15):
        sh(before); sh('logcat -c'); t = time.time()
        sh(f'am start -n {PKG}/.MainActivity')
        ok = any(ready() or time.sleep(1) for _ in range(12))
        print(kind, i, 'ok' if ok else 'STUCK', f'{time.time() - t:.1f}s', flush=True)
        if not ok:
            bad[kind] += 1
            pid = sh(f'pidof {PKG}').strip(); print('pid', pid or 'NONE: process is dead')
            if pid: print(sh(f'debuggerd -j {pid} | head -60'))
            print(sh(f'logcat -d -b main,system,events,crash | grep -iE "{PKG}|webview|am_proc|am_kill|anr" | tail -50'))
            sh('input keyevent HOME'); sh(before)
            print('second start:', 'ok' if (sh(f'am start -n {PKG}/.MainActivity'), time.sleep(4), ready())[2] else 'STUCK')
print('RESULT', bad)
sys.exit(1 if any(bad.values()) else 0)
