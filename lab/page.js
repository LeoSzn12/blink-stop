// Scratch only: looks at the plain pages (privacy, support...) inside the app.
addEventListener('load', async () => {
  const S = window.LAB || {}; if (S.run !== 'pages' && S.name !== 'pages') return;
  const sleep = ms => new Promise(r => setTimeout(r, ms)); const list = S.list, at = location.pathname.split('/').pop(), i = list.indexOf(at);
  const probe = document.createElement('div'); probe.style.cssText = 'position:fixed;top:0;height:env(safe-area-inset-top,0px)'; document.body.append(probe); await sleep(500);
  const a = document.querySelector('a'), r = a.getBoundingClientRect();
  console.log(`LAB pages ${at}: ${JSON.stringify({ first: a.textContent.trim(), top: Math.round(r.top), bottom: Math.round(r.bottom), safeTop: probe.offsetHeight, overflow: document.documentElement.scrollWidth - innerWidth })}`);
  const id = 100 + i * 2; console.log(`LABSHOT page-${at.replace('.html', '')} ${id}`);
  const end = performance.now() + 20000; while (performance.now() < end) { try { if (+(await (await fetch('lab/ack.txt?' + performance.now())).text()) >= id) break; } catch {} await sleep(80); }
  if (i + 1 < list.length) location.href = list[i + 1]; else console.log('LABDONE');
});
