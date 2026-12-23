"""Scratch only: add the test driver to a built web folder."""
import shutil, sys
from pathlib import Path
www = Path(sys.argv[1])
(www / 'lab').mkdir(exist_ok=True)
for f in ('face.js', 'lab.js', 'page.js'): shutil.copy(Path(__file__).parent / f, www / 'lab' / f)
(www / 'lab/scenario.js').write_text('')
html = (www / 'index.html').read_text()
assert '<title>' in html
html = html.replace('<title>', '<script src="lab/scenario.js"></script><script src="lab/face.js"></script><script src="lab/lab.js"></script><title>', 1)
(www / 'index.html').write_text(html)
main = (www / 'src/main.js').read_text()
main = main.replace('await tracker.send(image, refined);', 'window.__labSends = (window.__labSends || 0) + 1; await tracker.send(image, refined);')
old = 'function clock() { return performance.now() - pausedMs; }'
assert old in main
main = main.replace(old, 'window.__held = 0; window.__holdAt = null; function clock() { return (window.__holdAt ?? performance.now()) - window.__held - pausedMs; }')
main += "\nwindow.__lab = { get state() { return gameState; }, get balloon() { return balloonRound; }, get rush() { return rushRound ? { phase: rushRound.phase, number: rushRound.number, kind: rushRound.game.kind, score: rushRound.score, blinks: rushRound.blinks, t: rushRound.phaseTime(clock()), misses: 3 - rushRound.livesLeft(), over: rushRound.over, good: rushRound.phase === 'PLAY' && rushRound.game.good(rushRound.phaseTime(clock()) / 1000) } : null; }, get awake() { return typeof wakeLock === 'undefined' ? null : wakeLock.held; }, get sends() { return window.__labSends || 0; } };\n"
(www / 'src/main.js').write_text(main)
for name in ('privacy', 'support', 'tos', 'how-to-play', 'notices'):
    page = www / f'{name}.html'; text = page.read_text()
    page.write_text(text.replace('<title>', '<script src="lab/scenario.js"></script><script src="lab/page.js"></script><title>', 1))
