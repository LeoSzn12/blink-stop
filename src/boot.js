// Runs on its own, before the game. If the game has not started a while after the page has
// loaded (one of its files broke on the way), say so and offer a reload instead of leaving a
// menu whose buttons do nothing. main.js sets data-ready on <html> as its last step.
(function () {
    var root = document.documentElement;
    function problem() { return document.getElementById('boot-problem'); }
    function show() {
        if (root.dataset.ready) return;
        var box = problem();
        if (box) box.classList.remove('hidden');
    }
    window.addEventListener('load', function () { setTimeout(show, 6000); });
    window.addEventListener('error', function (event) {
        // A script file that failed to load or to link: no need to wait.
        if (event.target && event.target.tagName === 'SCRIPT' && /main\.js/.test(event.target.src || '')) show();
    }, true);
    // iPhone's Text Size setting (Settings > Display) does nothing to a web page by itself. Read
    // it from Apple's own body font, 17 px at the normal setting, and scale the game's text with
    // it, up to a third larger so every screen still fits.
    window.blinkTextScale = function (size) {
        return Math.min(1.3, Math.max(1, size / 17));
    };
    if (window.CSS && CSS.supports && CSS.supports('font', '-apple-system-body') && /iPhone|iPad/.test(navigator.userAgent)) {
        var probe = document.createElement('span');
        probe.style.cssText = 'font:-apple-system-body;position:absolute;visibility:hidden';
        document.body.appendChild(probe);
        var scale = window.blinkTextScale(parseFloat(getComputedStyle(probe).fontSize) || 17);
        probe.remove();
        if (scale > 1.02) root.style.fontSize = Math.round(scale * 100) + '%';
    }
    document.addEventListener('click', function (event) {
        if (event.target && event.target.id === 'boot-reload') location.reload();
    });
    // A newer version arriving while the game is stuck is the way out: take it without being asked.
    if (navigator.serviceWorker && navigator.serviceWorker.addEventListener) {
        navigator.serviceWorker.addEventListener('controllerchange', function () {
            var box = problem();
            if (!root.dataset.ready && box && !box.classList.contains('hidden')) location.reload();
        });
    }
})();
