(() => {
    "use strict";

    const PETAL_COUNT = 50;
    const MAX_PETAL_SIZE = 40;
    const DRIFT_SPEED = [87, 117];
    const FALL_SPEED = [90, 132];
    const MAX_SPIN = 1.8;
    const TOP_SPAWN_CHANCE = 0.6;
    const MAX_FRAME_SECONDS = 0.1;
    const RETRY_DELAY_MS = 2000;

    const petalSrc = document.currentScript.dataset.petalSrc;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const canAnimate = () => !reducedMotion.matches && !document.hidden;
    const randomSpeed = ([min, max]) => min + Math.random() * (max - min);

    let petalImage;
    let canvas;
    let ctx;
    let petals;
    let retryTimer = null;
    let frameId = null;
    let lastTime;

    function placePetal(petal, x, y) {
        petal.x = x;
        petal.y = y;
        petal.size = Math.random() * MAX_PETAL_SIZE;
        petal.angle = Math.random() * 2 * Math.PI;
        return petal;
    }

    function createPetal() {
        const petal = {
            drift: randomSpeed(DRIFT_SPEED),
            fall: randomSpeed(FALL_SPEED),
            spin: Math.random() * MAX_SPIN,
        };
        return placePetal(petal, Math.random(), Math.random());
    }

    function resize() {
        canvas.width = Math.max(1, window.innerWidth);
        canvas.height = Math.max(1, window.innerHeight);
    }

    function animate(now) {
        const dt = Math.min((now - (lastTime ?? now)) / 1000, MAX_FRAME_SECONDS);
        lastTime = now;
        const { width, height } = canvas;
        ctx.clearRect(0, 0, width, height);

        for (const petal of petals) {
            petal.x -= petal.drift * dt / width;
            petal.y += petal.fall * dt / height;
            petal.angle += petal.spin * dt;

            if (petal.x < 0 || petal.y > 1) {
                const fromTop = Math.random() < TOP_SPAWN_CHANCE;
                placePetal(petal, fromTop ? Math.random() : 1, fromTop ? 0 : Math.random());
            }

            ctx.save();
            ctx.translate(petal.x * width, petal.y * height);
            ctx.rotate(petal.angle);
            ctx.drawImage(petalImage, 0, 0, petal.size, petal.size);
            ctx.restore();
        }

        frameId = requestAnimationFrame(animate);
    }

    function loadPetalImage(allowRetry = true) {
        petalImage = new Image();
        petalImage.addEventListener("load", syncAnimation);
        petalImage.addEventListener("error", () => {
            petalImage = null;
            if (!allowRetry || !canAnimate()) return;

            retryTimer = setTimeout(() => {
                retryTimer = null;
                if (canAnimate()) loadPetalImage(false);
            }, RETRY_DELAY_MS);
        });
        petalImage.src = petalSrc;
    }

    function syncAnimation() {
        if (!canAnimate()) {
            clearTimeout(retryTimer);
            retryTimer = null;
            if (frameId === null) return;
            cancelAnimationFrame(frameId);
            frameId = null;
            window.removeEventListener("resize", resize);
            canvas.remove();
            return;
        }

        if (frameId !== null || retryTimer !== null) return;
        if (!petalImage) {
            loadPetalImage();
            return;
        }
        if (!petalImage.complete || !petalImage.naturalWidth) return;

        if (!canvas) {
            canvas = document.createElement("canvas");
            canvas.setAttribute("aria-hidden", "true");
            canvas.style.cssText = "position: fixed; inset: 0; pointer-events: none;";
            ctx = canvas.getContext("2d");
            if (ctx) petals = Array.from({ length: PETAL_COUNT }, createPetal);
        }
        if (!ctx) return;

        resize();
        document.body.append(canvas);
        window.addEventListener("resize", resize);
        lastTime = undefined;
        frameId = requestAnimationFrame(animate);
    }

    reducedMotion.addEventListener("change", syncAnimation);
    document.addEventListener("visibilitychange", syncAnimation);
    syncAnimation();
})();
