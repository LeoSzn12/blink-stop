// Stands in for the eye tracker so a round can be played the same way every time: it reports the
// eyes, mouth and head turn that player.js sets. Checks marked "real tracker" don't use this.
window.FaceMesh = class {
    initialize() { return Promise.resolve(); }
    setOptions() {}
    reset() {}
    close() {}
    onResults(fn) { this.result = fn; }
    async send({ image }) {
        const p = window.player;
        p.sends++;
        const face = (cx, open) => {
            const at = Array.from({ length: 478 }, () => ({ x: cx, y: 0.52, z: 0 }));
            const put = (ids, x, y) => ids.forEach(i => { at[i] = { x, y, z: 0 }; });
            put([234, 93, 127], cx - 0.196, 0.5); put([454, 323, 356], cx + 0.196, 0.5);
            put([1, 4, 5, 45, 275], cx + p.yaw * 0.0172 * 0.392, 0.5 + (0.12 + p.pitch * 0.011) * 0.294);
            put([10], cx, 0.352); put([152], cx, 0.72);
            const wide = 0.056 * (1 + 0.3 * p.smile), gap = 0.002 + 0.02 * p.smile;
            put([61], cx - wide, 0.63); put([291], cx + wide, 0.63); put([13], cx, 0.63 - gap); put([14], cx, 0.63 + gap);
            [[33, 160, 158, 133, 153, 144], [362, 385, 387, 263, 373, 380]].forEach((ids, side) => {
                const x = cx + (side ? 0.079 : -0.079), h = 0.0098 * Math.max(0.12, open);
                [[-0.044, 0], [-0.015, -h], [0.015, -h], [0.044, 0], [0.015, h], [-0.015, h]].forEach(([dx, dy], i) => put([ids[i]], x + dx, 0.495 + dy));
            });
            return at;
        };
        this.result({ image, multiFaceLandmarks: p.none ? [] : p.two ? [face(0.329, p.open), face(0.671, p.open2)] : [face(0.5, p.open)] });
    }
};
