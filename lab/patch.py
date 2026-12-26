"""Scratch only: add the test driver to a built web folder."""
import shutil, sys
from pathlib import Path
www = Path(sys.argv[1])
(www / 'lab').mkdir(exist_ok=True)
for f in ('face.js', 'head.js', 'lab.js', 'page.js'): shutil.copy(Path(__file__).parent / f, www / 'lab' / f)
(www / 'lab/scenario.js').write_text('')
html = (www / 'index.html').read_text()
assert '<title>' in html
html = html.replace('<title>', '<script src="lab/scenario.js"></script><script src="lab/face.js"></script><script src="lab/head.js"></script><script src="lab/lab.js"></script><title>', 1)
(www / 'index.html').write_text(html)
mains = list(www.glob('v/*/src/main.js')) or [www / 'src/main.js']
assert len(mains) == 1
main = mains[0].read_text()
main = main.replace('await tracker.send(image, refined);', 'window.__labSends = (window.__labSends || 0) + 1; await tracker.send(image, refined);')
old = 'function clock() { return performance.now() - pausedMs; }'
if old in main:
    main = main.replace(old, 'window.__now = () => (window.LAB?.slow ? performance.now() * window.LAB.slow : performance.now()); window.__held = 0; window.__holdAt = null; function clock() { return (window.__holdAt ?? window.__now()) - window.__held - pausedMs; }')
has = lambda name: name in main
main += "\nwindow.__lab = { get state() { return gameState; }, get balloon() { return balloonRound; }, "
if has('let rushRound'): main += "get rush() { return rushRound ? { phase: rushRound.phase, number: rushRound.number, kind: rushRound.game.kind, score: rushRound.score, blinks: rushRound.blinks, t: rushRound.phaseTime(clock()), misses: 3 - rushRound.livesLeft(), over: rushRound.over, good: rushRound.phase === 'PLAY' && rushRound.game.good(rushRound.phaseTime(clock()) / 1000) } : null; }, "
if has('const arcade ='): main += "get arcade() { return arcade.active ? arcade.debug(clock()) : null; }, "
main += "get awake() { return typeof wakeLock === 'undefined' ? null : wakeLock.held; }, get sends() { return window.__labSends || 0; } };\n"
mains[0].write_text(main)
aim = mains[0].parent / 'aim.mjs'
if aim.exists(): # for pictures: the flat drawn face can't turn, so the turn is told instead of seen
    t = aim.read_text(); old = 'export function measurePose(landmarks, width = 1, height = 1) {'
    assert old in t
    aim.write_text(t.replace(old, old + ' if (window.LAB?.told && landmarks) return { x: window.labEye.yaw * 0.0172, y: 0.12 + window.labEye.pitch * 0.011 };'))
for name in ('privacy', 'support', 'tos', 'how-to-play', 'notices'):
    page = www / f'{name}.html'; text = page.read_text()
    page.write_text(text.replace('<title>', '<script src="lab/scenario.js"></script><script src="lab/page.js"></script><title>', 1))
