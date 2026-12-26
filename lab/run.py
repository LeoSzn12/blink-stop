"""Scratch only: run the bundled app on simulated iPhones and an iPad; print findings and pictures to the log."""
import base64, json, os, queue, subprocess, sys, threading, time
from pathlib import Path
APP, OLD, PLAN = Path(sys.argv[1]).resolve(), Path(sys.argv[2]).resolve(), json.loads(Path(sys.argv[3]).read_text())
BID = 'com.blinkstop.app'
def sim(*a, timeout=240, check=True):
    r = subprocess.run(['xcrun', 'simctl', *a], capture_output=True, text=True, timeout=timeout)
    if check and r.returncode: print('LAB host simctl', a[0], r.stderr[-300:], flush=True)
    return r.stdout.strip()
def picture(dev, name, width):
    out = f'/tmp/{name}.png'
    sim('io', dev, 'screenshot', '--type=png', out)
    if not os.path.exists(out): return
    jpg = f'/tmp/{name}.jpg'
    args = ['sips', '-s', 'format', 'jpeg', '-s', 'formatOptions', '92' if not width else '70', out, '--out', jpg]
    if width: args[1:1] = ['--resampleWidth', str(width)]
    subprocess.run(args, capture_output=True)
    pics.append((name, jpg))
pics = []
runtime = max((r for r in json.loads(sim('list', 'runtimes', '--json'))['runtimes'] if r.get('isAvailable') and r['name'].startswith('iOS')), key=lambda r: tuple(map(int, r['version'].split('.'))))
types = {d['name']: d['identifier'] for d in json.loads(sim('list', 'devicetypes', '--json'))['devicetypes']}
print('LAB host runtime', runtime['version'], flush=True)
for group in PLAN:
    name = next(n for n in group['device'] if n in types)
    dev = sim('create', 'lab ' + name, types[name], runtime['identifier'])
    print('LAB host device', name, flush=True)
    sim('boot', dev); sim('bootstatus', dev, '-b', timeout=600)
    sim('status_bar', dev, 'override', '--time', '9:41', '--batteryState', 'charged', '--batteryLevel', '100', '--wifiBars', '3', '--cellularBars', '4')
    sim('ui', dev, 'appearance', group.get('appearance', 'light'))
    if group.get('text'): sim('ui', dev, 'content_size', group['text'])
    sim('install', dev, str(APP))
    box = Path(sim('get_app_container', dev, BID, 'app'))
    for s in group['runs']:
        public = box / 'public'
        if s.get('web') == 'old': subprocess.run(['rsync', '-a', '--delete', str(OLD) + '/', str(public) + '/'], check=True)
        elif s.get('web') == 'new': subprocess.run(['rsync', '-a', '--delete', str(APP / 'public') + '/', str(public) + '/'], check=True)
        (public / 'lab').mkdir(exist_ok=True)
        (public / 'lab/ack.txt').write_text('0'); (public / 'lab/scenario.js').write_text('window.LAB=' + json.dumps(s))
        p = subprocess.Popen(['xcrun', 'simctl', 'launch', '--console-pty', '--terminate-running-process', dev, BID], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, errors='replace')
        if s.get('film'): # what the first moments look like
            t0 = time.time()
            for n in range(s['film']): picture(dev, f"{s['name']}-film{n}-{int((time.time() - t0) * 1000)}ms", 300)
        q = queue.Queue(); threading.Thread(target=lambda f=p.stdout: ([q.put(l) for l in f], q.put(None)), daemon=True).start()
        end = time.time() + s.get('limit', 200)
        while time.time() < end:
            try: line = q.get(timeout=1)
            except queue.Empty: continue
            if line is None: print(f'LAB {s["name"]} host: the app stopped', flush=True); break
            ack = lambda: (public / 'lab/ack.txt').write_text(line.split()[-1])
            if 'LABSHOT' in line: picture(dev, line.split('LABSHOT ')[1].split()[0], s.get('width', 420)); ack()
            elif 'LABLATER' in line: time.sleep(5); picture(dev, line.split('LABLATER ')[1].split()[0], 420)
            elif 'LABBG' in line: sim('launch', dev, 'com.apple.Preferences'); time.sleep(4); picture(dev, s['name'] + '-away', 420); sim('launch', dev, BID); time.sleep(2); ack()
            elif 'LABDONE' in line: break
            elif 'LAB' in line or '[error]' in line or '[warn]' in line: print(line.strip()[:700], flush=True)
        else: print(f'LAB {s["name"]} host: ran out of time', flush=True); picture(dev, s['name'] + '-timeout', 420)
        sim('terminate', dev, BID, check=False); p.kill()
    sim('shutdown', dev); sim('delete', dev)
for name, jpg in pics:
    b = base64.b64encode(Path(jpg).read_bytes()).decode()
    for n, i in enumerate(range(0, len(b), 8000)): print(f'IMG {name} {n} {b[i:i+8000]}')
