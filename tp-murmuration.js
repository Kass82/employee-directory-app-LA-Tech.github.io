/* Adapted from the supplied Murmuration Wordmark: curl-driven birds form only
   the existing TP artwork. Plain JavaScript; no React, packages, or sky layer. */
(function () {
    'use strict';
    const root = document.querySelector('.tp-monogram');
    const canvas = document.getElementById('tp-flock-canvas');
    if (!root || !canvas) return;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const mask = document.createElement('canvas');
    const sample = mask.getContext('2d', { willReadFrequently: true });
    if (!sample) return;
    const artwork = new Image();
    let birds = [], width = 1, height = 1, dpr = 1;
    let raf = 0, last = 0, clock = 0, visible = true, loaded = false;
    let pointer = null, phase = '';
    let seed = 11;
    function random() {
        seed = (seed + 0x6d2b79f5) >>> 0;
        let t = Math.imul(seed ^ seed >>> 15, seed | 1);
        t ^= t + Math.imul(t ^ t >>> 7, t | 61);
        return ((t ^ t >>> 14) >>> 0) / 4294967296;
    }
    const ease = value => { const k = Math.max(0, Math.min(1, value)); return k * k * (3 - 2 * k); };
    function curl(x, y, t) {
        const a = 1.7 * x + t, b = 1.3 * y - .6 * t;
        const c = 2.9 * y + 1.1 * x - .8 * t, d = 4.3 * x - 3.7 * y + 1.3 * t;
        return [
            -1.3 * Math.sin(a) * Math.sin(b) + 1.74 * Math.cos(c) + 1.295 * Math.sin(d),
            -1.7 * Math.cos(a) * Math.cos(b) - .66 * Math.cos(c) + 1.505 * Math.sin(d)
        ];
    }
    function stop() { if (raf) cancelAnimationFrame(raf); raf = 0; }
    function sync() {
        stop();
        if (motion.matches) { root.dataset.flockReady = 'false'; return; }
        if (loaded && birds.length && visible && !document.hidden) {
            last = performance.now(); raf = requestAnimationFrame(frame);
        }
    }
    function layout() {
        if (!loaded || motion.matches) return;
        const rect = root.getBoundingClientRect();
        if (rect.width < 1 || rect.height < 1) return;
        width = Math.round(rect.width); height = Math.round(rect.height);
        dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr);
        mask.width = width; mask.height = height;
        sample.clearRect(0, 0, width, height);
        // Match the static SVG crop: the wordmark is outside this TP-only mask.
        sample.drawImage(artwork, 70, 95, 650, 555, 0, 0, width, height);
        let pixels;
        try { pixels = sample.getImageData(0, 0, width, height).data; }
        catch { stop(); root.dataset.flockReady = 'false'; return; }
        const points = [];
        for (let y = 1; y < height; y += 2) {
            for (let x = 1; x < width; x += 2) {
                if (pixels[(y * width + x) * 4 + 3] > 128) points.push([x, y]);
            }
        }
        if (!points.length) { stop(); root.dataset.flockReady = 'false'; return; }
        for (let i = points.length - 1; i > 0; i--) {
            const j = Math.floor(random() * (i + 1));
            [points[i], points[j]] = [points[j], points[i]];
        }
        const count = width < 110 ? 420 : 650;
        birds = Array.from({ length: count }, (_, i) => {
            const [x, y] = points[i % points.length];
            return { x, y, tx: x, ty: y, vx: 0, vy: 0, wing: random() * Math.PI * 2, depth: .55 + random() * .45 };
        });
        clock = 0; pointer = null;
        paint(1); root.dataset.flockReady = 'true';
        sync();
    }
    function paint(pull) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, width, height);
        for (let pass = 0; pass < 2; pass++) {
            ctx.beginPath();
            for (const bird of birds) {
                if ((bird.depth > .78) !== (pass === 1)) continue;
                const speed = Math.hypot(bird.vx, bird.vy);
                const angle = speed > .1 ? Math.atan2(bird.vy, bird.vx) : bird.wing;
                const size = (.65 + bird.depth * .65) * (1 - .2 * pull);
                const dx = Math.cos(angle) * size, dy = Math.sin(angle) * size;
                const flap = .55 + .45 * Math.sin(bird.wing);
                const nx = -dy * flap, ny = dx * flap;
                ctx.moveTo(bird.x - dx + nx, bird.y - dy + ny);
                ctx.lineTo(bird.x, bird.y);
                ctx.lineTo(bird.x - dx - nx, bird.y - dy - ny);
            }
            ctx.strokeStyle = pass ? '#ffffff' : '#d8c7ff';
            ctx.globalAlpha = pass ? .96 : .75;
            ctx.lineWidth = pass ? 1 : .8;
            ctx.stroke();
        }
        ctx.globalAlpha = 1;
    }
    function frame(now) {
        raf = 0;
        if (motion.matches || document.hidden || !visible) { sync(); return; }
        if (now - last < 1000 / 30) { raf = requestAnimationFrame(frame); return; }
        const elapsed = (now - last) / 1000;
        const dt = Math.min(.05, elapsed); last = now; clock += elapsed;
        const t = clock % 13.8;
        const pull = t < 6 ? 1 : t < 6.8 ? 1 - ease((t - 6) / .8) : t < 10.8 ? 0 : ease((t - 10.8) / 3);
        const nextPhase = t < 6 ? 'holding' : t < 6.8 ? 'scattering' : t < 10.8 ? 'flying' : 'forming';
        if (nextPhase !== phase) { phase = nextPhase; root.dataset.flockPhase = phase; }
        const unit = Math.min(width, height);
        const cx = width * (.5 + .12 * Math.sin(clock * .53));
        const cy = height * (.45 + .1 * Math.sin(clock * .33));
        for (const bird of birds) {
            const flow = curl((bird.x - width / 2) / unit * 2.2, (bird.y - height / 2) / unit * 2.2, clock * .35);
            let ax = (flow[0] * 24 + (cx - bird.x) * 2) * (1 - pull);
            let ay = (flow[1] * 24 + (cy - bird.y) * 3) * (1 - pull);
            ax += ((bird.tx - bird.x) * 18 - bird.vx * 8) * pull;
            ay += ((bird.ty - bird.y) * 18 - bird.vy * 8) * pull;
            if (pointer) {
                const dx = bird.x - pointer.x, dy = bird.y - pointer.y;
                const distance = Math.hypot(dx, dy), radius = unit * .22;
                if (distance < radius) {
                    const push = (1 - distance / radius) * 650;
                    ax += dx / Math.max(distance, 1) * push;
                    ay += dy / Math.max(distance, 1) * push;
                }
            }
            bird.vx = (bird.vx + ax * dt) * (1 - .8 * dt);
            bird.vy = (bird.vy + ay * dt) * (1 - .8 * dt);
            const speed = Math.hypot(bird.vx, bird.vy), cap = unit * 1.5;
            if (speed > cap) { bird.vx *= cap / speed; bird.vy *= cap / speed; }
            bird.x += bird.vx * dt; bird.y += bird.vy * dt;
            bird.wing += dt * (9 + speed * .02);
            if (pull < .05) {
                if (bird.x < -8) bird.x = width + 8; else if (bird.x > width + 8) bird.x = -8;
                if (bird.y < -8) bird.y = height + 8; else if (bird.y > height + 8) bird.y = -8;
            }
        }
        paint(pull);
        raf = requestAnimationFrame(frame);
    }
    root.addEventListener('pointermove', event => {
        if (event.pointerType === 'touch') return;
        const box = root.getBoundingClientRect();
        pointer = { x: event.clientX - box.left, y: event.clientY - box.top };
    });
    root.addEventListener('pointerleave', () => { pointer = null; });
    root.addEventListener('pointercancel', () => { pointer = null; });
    motion.addEventListener('change', () => { if (motion.matches) sync(); else layout(); });
    document.addEventListener('visibilitychange', sync);
    window.addEventListener('pagehide', stop);
    window.addEventListener('pageshow', sync);
    if (window.ResizeObserver) new ResizeObserver(layout).observe(root);
    else window.addEventListener('resize', layout);
    if (window.IntersectionObserver) new IntersectionObserver(entries => {
        visible = entries[0]?.isIntersecting !== false; sync();
    }).observe(root);
    artwork.onload = () => { loaded = true; layout(); };
    artwork.onerror = () => { stop(); root.dataset.flockReady = 'false'; };
    artwork.src = 'img/logo/the-people-logo.png';
})();
