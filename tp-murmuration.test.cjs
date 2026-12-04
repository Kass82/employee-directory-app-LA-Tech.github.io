const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');

function setup({ reduced = false, context = true } = {}) {
    const dom = new JSDOM(fs.readFileSync('index.html', 'utf8'), { runScripts: 'outside-only' });
    const w = dom.window, root = w.document.querySelector('.tp-monogram');
    let now = 0, serial = 0, artwork, hidden = false, intersection;
    const frames = new Map(), samples = [], draws = [];
    const media = { matches: reduced, addEventListener: (_, fn) => { media.change = fn; } };
    w.matchMedia = () => media;
    Object.defineProperty(w.performance, 'now', { value: () => now });
    Object.defineProperty(w.document, 'hidden', { get: () => hidden });
    root.getBoundingClientRect = () => ({ width: 128, height: 110, left: 0, top: 0 });
    w.requestAnimationFrame = fn => { frames.set(++serial, fn); return serial; };
    w.cancelAnimationFrame = id => frames.delete(id);
    w.Image = function () { artwork = this; };
    w.ResizeObserver = class { observe() {} };
    w.IntersectionObserver = class { constructor(fn) { intersection = fn; } observe() {} };
    w.HTMLCanvasElement.prototype.getContext = function () {
        if (!context) return null;
        const canvas = this;
        return { setTransform() {}, clearRect() {}, beginPath() {}, moveTo(x, y) { draws.push([x, y]); }, lineTo() {}, stroke() {},
            drawImage(...args) { samples.push(args.slice(1)); },
            getImageData() {
                const data = new Uint8ClampedArray(canvas.width * canvas.height * 4);
                // A small fixture shape provides opaque mask points without a network image.
                for (let y = 12; y < 95; y++) for (let x = 20; x < 100; x++) {
                    if (x < 35 || y < 25) data[(y * canvas.width + x) * 4 + 3] = 255;
                }
                return { data };
            }
        };
    };
    w.eval(fs.readFileSync('tp-murmuration.js', 'utf8'));
    return { w, root, frames, samples, draws,
        load() { artwork.onload(); }, fail() { artwork.onerror(); },
        step(seconds, interval = 34) {
            for (let i = 0; i < seconds * 1000 / interval; i++) {
                now += interval; const batch = [...frames.values()]; frames.clear(); batch.forEach(fn => fn(now));
            }
        },
        motion(value) { media.matches = value; media.change(); },
        hidden(value) { hidden = value; w.document.dispatchEvent(new w.Event('visibilitychange')); },
        intersect(value) { intersection([{ isIntersecting: value }]); },
        close() { w.dispatchEvent(new w.Event('pagehide')); dom.window.close(); }
    };
}

test('flock samples only TP and cycles while THE PEOPLE stays static', () => {
    const s = setup();
    try {
        const wordmark = s.w.document.querySelector('.tp-wordmark').outerHTML;
        assert.notEqual(s.root.dataset.flockReady, 'true');
        s.load(); assert.equal(s.root.dataset.flockReady, 'true');
        assert.deepEqual(s.samples[0], [70, 95, 650, 555, 0, 0, 128, 110]);
        s.step(6.9); assert.equal(s.root.dataset.flockPhase, 'flying');
        s.step(4.2); assert.equal(s.root.dataset.flockPhase, 'forming');
        s.step(3); assert.equal(s.root.dataset.flockPhase, 'holding');
        assert.equal(s.w.document.querySelector('.tp-wordmark').outerHTML, wordmark);
        assert.ok(s.draws.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y)));
        assert.equal(s.frames.size, 1);
        assert.equal(s.w.document.querySelectorAll('#people-particles').length, 1);
    } finally { s.close(); }
});
test('reduced motion and failed images retain the static TP', () => {
    const s = setup({ reduced: true });
    try {
        s.load(); assert.equal(s.frames.size, 0); assert.notEqual(s.root.dataset.flockReady, 'true');
        s.motion(false); assert.equal(s.frames.size, 1); assert.equal(s.root.dataset.flockReady, 'true');
        s.motion(true); assert.equal(s.frames.size, 0); assert.equal(s.root.dataset.flockReady, 'false');
    } finally { s.close(); }
    const failed = setup();
    try { failed.fail(); assert.equal(failed.frames.size, 0); assert.equal(failed.root.dataset.flockReady, 'false'); }
    finally { failed.close(); }
    const noCanvas = setup({ context: false });
    try { assert.equal(noCanvas.frames.size, 0); assert.notEqual(noCanvas.root.dataset.flockReady, 'true'); }
    finally { noCanvas.close(); }
});
test('hidden and offscreen TP pauses without adding animation loops', () => {
    const s = setup();
    try {
        s.load(); s.hidden(true); assert.equal(s.frames.size, 0);
        s.hidden(false); s.hidden(false); assert.equal(s.frames.size, 1);
        s.intersect(false); assert.equal(s.frames.size, 0);
        s.intersect(true); assert.equal(s.frames.size, 1);
        s.w.dispatchEvent(new s.w.Event('pagehide')); assert.equal(s.frames.size, 0);
        s.w.dispatchEvent(new s.w.Event('pageshow')); assert.equal(s.frames.size, 1);
    } finally { s.close(); }
});
test('slow frames do not stretch the flock timing', () => {
    const s = setup();
    try {
        s.load(); s.step(7, 1000);
        assert.equal(s.root.dataset.flockPhase, 'flying');
        s.step(4, 1000); assert.equal(s.root.dataset.flockPhase, 'forming');
    } finally { s.close(); }
});
