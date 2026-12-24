(() => {
    "use strict";

    const host = document.currentScript.closest(".christmas-tree");
    const canvas = host.querySelector("canvas");
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) return;

    const playButton = host.querySelector("button");
    const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
    const { PI, cos, sin, pow, exp, max, min, hypot } = Math;
    const TAU = 2 * PI;
    const SCENE_HEIGHT = 760;
    const STAR_Y = 94;
    const CENTER_Y = 354;
    const CAMERA_DISTANCE = 1730;
    const BRANCH_LAYERS = 12;
    const GARLAND_TURNS = 4.68;
    const GARLAND_LIGHTS = 2250;
    const FLOATING_LIGHTS = 520;
    const GROUND_LIGHTS = 690;
    const SNOWFLAKES = 123;

    const ROTATION_SPEED = 0.114;
    const GARLAND_SPEED = 0.086;
    const FLOATING_SPEED = 0.095;
    const SCATTER_DURATION_MS = 6000;
    const SCATTER_SECONDS = SCATTER_DURATION_MS / 1000;
    const BURST_SECONDS = 2.05;
    const SWIRL_SPEED = 0.35;
    const HOVER_SECONDS = 0.86;
    const DRAG_THRESHOLD_PX = 5;
    const HOVER_RADIUS_SQUARED = 80 ** 2;
    const GLOW_THRESHOLD = 5.1;
    const DETAIL_GROUPS = 7;

    let sceneWidth, scale, background;
    let time = 0;
    let rotation = 0.63;
    let velocity = 0;
    let scatterStart = -Infinity;
    let paused = reducedMotion.matches;
    let visible = true;
    let drag, cursor;

    const clamp = (x) => min(1, max(0, x));
    const smooth = (x) => {
        const v = clamp(x);
        return v * v * (3 - 2 * v);
    };

    function easeMotion(x) {
        const t = clamp(x);
        return t * t * t * (10 + t * (6 * t - 15));
    }

    function seededRandom(seed) {
        return () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
    }

    const random = seededRandom(1125);
    const range = (a, b) => a + (b - a) * random();
    const gaussian = () => (random() + random() + random() - 1.5) * 2;

    function createLayer(width, height = width) {
        const layer = document.createElement("canvas");
        layer.width = width;
        layer.height = height;
        return layer;
    }

    function radialSprite(size, stops) {
        const sprite = createLayer(size);
        const context = sprite.getContext("2d");
        const center = size / 2;
        const gradient = context.createRadialGradient(center, center, 0, center, center, center);
        for (const [offset, color] of stops) gradient.addColorStop(offset, color);
        context.fillStyle = gradient;
        context.fillRect(0, 0, size, size);
        return sprite;
    }

    const glow = radialSprite(180, [
        [0, "#ffe1a7"],
        [0.07, "#ffcc83a0"],
        [0.25, "#ffc57843"],
        [0.55, "#ffba620f"],
        [1, "#ffa25300"],
    ]);

    function drawGlow(x, y, radius, alpha) {
        if (alpha < 0.02) return;
        ctx.globalAlpha = clamp(alpha);
        ctx.drawImage(glow, x - radius, y - radius, radius * 2, radius * 2);
    }

    function drawStar(x, y, radius, alpha) {
        ctx.save();
        ctx.translate(x, y);
        ctx.globalAlpha = clamp(alpha);
        ctx.fillStyle = "#ffebbc";
        ctx.beginPath();
        for (let i = 0; i < 4; i++) {
            const length = i % 2 ? radius * 0.7 : radius;
            const width = i % 2 ? radius : radius * 0.7;
            ctx.moveTo(0, -length);
            ctx.bezierCurveTo(0.07 * radius, -0.14 * radius, 0.09 * radius, -0.072 * radius, width, 0);
            ctx.lineTo(0, 0.03 * radius);
            ctx.closePath();
            ctx.rotate(PI / 2);
        }
        ctx.fill();
        ctx.restore();
    }

    function createGrain() {
        const noise = seededRandom(912);
        const tile = createLayer(155);
        const context = tile.getContext("2d");
        const texture = context.createImageData(tile.width, tile.height);
        const pixels = texture.data;
        for (let i = 0; i < pixels.length; i += 4) {
            pixels[i] = pixels[i + 1] = pixels[i + 2] = noise() > 0.5 ? 0 : 255;
            pixels[i + 3] = noise() * 4;
        }
        context.putImageData(texture, 0, 0);
        return tile;
    }

    const grain = createGrain();

    function createBackground() {
        const sky = createLayer(canvas.width, canvas.height);
        const context = sky.getContext("2d");
        context.setTransform(scale, 0, 0, scale, sky.width / 2, 0);
        const fill = context.createRadialGradient(0, 362, 16, 0, 350, 545);
        fill.addColorStop(0, "#131b22");
        fill.addColorStop(0.46, "#090f17");
        fill.addColorStop(1, "#04060a");
        context.fillStyle = fill;
        context.fillRect(-sceneWidth / 2, 0, sceneWidth, SCENE_HEIGHT);
        context.resetTransform();
        context.fillStyle = context.createPattern(grain, "repeat");
        context.fillRect(0, 0, sky.width, sky.height);
        return sky;
    }

    function createLight(center, edge, rim) {
        return radialSprite(48, [
            [0, center],
            [rim * 0.72, center],
            [rim, edge + "ec"],
            [rim * 1.22, edge + "48"],
            [0.72, edge + "12"],
            [1, edge + "00"],
        ]);
    }

    const sand = createLight("#f9be6a", "#efa835", 0.43);
    const silk = createLight("#fff4cd", "#f7cf83", 0.44);
    const gold = createLight("#ffffdb", "#ffbd48", 0.21);
    const white = createLight("#fffffc", "#ffe3b6", 0.32);

    const branches = [];
    const garland = [];
    const floating = [];
    const snow = [];
    const ground = [];

    function addParticle(group, x, y, z, size, opacity, sprite, wavePhase = 0) {
        const height = clamp((625 - y) / 520);
        const azimuth = Math.atan2(x, z) + range(-0.55, 0.55);
        const elevation = range(-1, 1);
        const distance = range(118, 338);
        const phase = range(0, TAU);
        const stagger = phase / TAU;
        const returnStart = 2.1 + 0.78 * height + 0.48 * stagger;
        const returnEnd = SCATTER_SECONDS - 0.48 * (1 - height) - 0.28 * (1 - stagger);
        group.push({
            x,
            y,
            z,
            size,
            opacity,
            sprite,
            wavePhase,
            detail: size > GLOW_THRESHOLD ? 0 : group.length % DETAIL_GROUPS,
            radialFactor: 0.52 / (hypot(x, z) + 1),
            phase,
            speed: range(0.68, 2.7),
            delay: range(0, 0.16) + 0.0001 * y,
            drift: range(-0.12, 0.12),
            azimuth,
            orbit: Math.sqrt(1 - elevation * elevation) * distance,
            offsetY: (CENTER_Y - y) * 0.52 + elevation * distance * 0.48 - 32,
            returnStart,
            returnEnd,
            returnRate: 1 / (returnEnd - returnStart),
        });
    }

    for (let i = 0; i < BRANCH_LAYERS; i++) {
        const depth = i / (BRANCH_LAYERS - 1);
        const branchCount = 8 + i * 2;
        const layerRadius = 14 + 161 * pow(depth, 1.08);
        const base = 151 + 449 * depth;
        for (let j = 0; j < branchCount; j++) {
            const angle = (TAU * (j + random() * 0.45)) / branchCount + 2.39 * i;
            const radius = layerRadius * range(0.88, 1.08);
            const tipY = base + range(-10, 10);
            const branchHeight = 42 + 42 * depth;
            for (let k = 0; k < 14 + i * 2.7; k++) {
                const t = pow(random(), 0.68);
                const theta = angle + 0.58 * (1 - t);
                const jitter = (5.5 + depth * 9) * (1.03 - 0.59 * t);
                const x = radius * t * sin(theta) + gaussian() * jitter;
                const z = radius * t * cos(theta) + gaussian() * jitter;
                const y = tipY - branchHeight * pow(1 - t, 1.42) - 8 * t ** 7 + gaussian() * (4.5 + depth * 4);
                const shade = random();
                const sprite = shade < 0.61 ? sand : shade < 0.88 ? silk : shade < 0.96 ? white : gold;
                const size = (0.93 + 2.32 * random() ** 2) * (sprite === gold ? 1.98 : 1);
                addParticle(branches, x, y, z, size, range(0.45, 0.96) * (0.55 + 0.53 * t), sprite);
            }
            if (random() > 0.37) {
                addParticle(branches, radius * sin(angle), tipY - 7, radius * cos(angle), range(5, 10), 1, gold);
            }
        }
    }

    for (let i = 0; i < GARLAND_LIGHTS; i++) {
        const t = pow((i + random()) / GARLAND_LIGHTS, 0.77);
        const theta = TAU * GARLAND_TURNS * t + 0.15 * sin(11 * t);
        const offset = gaussian() * (i % 3 === 0 ? 1.6 : 6.1) * (0.4 + 0.75 * t);
        const radius = 6 + pow(t, 1.26) * 202 + offset * 0.65;
        const y = 118 + 500 * pow(t, 1.16) + offset;
        const bright = i % 29 === 0;
        const x = radius * sin(theta);
        const z = radius * cos(theta);
        const sprite = bright ? gold : i % 4 === 1 ? sand : silk;
        addParticle(
            garland,
            x,
            y,
            z,
            bright ? range(5.2, 8.3) : range(0.85, 2.93),
            range(0.62, 1) * (0.68 + 0.39 * t) * smooth((1 - t) * 17),
            sprite,
            t * TAU * 4
        );
    }

    for (let i = 0; i < FLOATING_LIGHTS; i++) {
        const depth = pow(random(), 0.72);
        const radius = (10 + depth * 179) * (1 + random() ** 2 * 0.59);
        const angle = random() * TAU;
        const y = 121 + 478 * depth + gaussian() * 23;
        addParticle(floating, radius * sin(angle), y, radius * cos(angle), range(1.16, 3.5), range(0.21, 0.74), silk);
    }

    for (let i = 0; i < GROUND_LIGHTS; i++) {
        const radius = 40 + pow(random(), 0.7) * 234;
        const angle = range(0, TAU);
        const y = 640 + range(-5, 5);
        const phase = range(0, TAU);
        const size = range(0.69, 3.5);
        ground.push({
            x: radius * sin(angle), z: radius * cos(angle), y, phase, size,
            opacity: 1 - radius / 290,
            sprite: size > 2.7 ? white : sand,
        });
    }

    for (let i = 0; i < SNOWFLAKES; i++) {
        snow.push({
            x: random() - 0.5,
            y: range(0, 800),
            speed: range(2, 11),
            phase: range(0, TAU),
            size: range(0.63, 2.45),
        });
    }

    function createLightBatch() {
        if (!window.WebGL2RenderingContext) return;
        const layer = createLayer(1);
        const gl = layer.getContext("webgl2", { antialias: false, depth: false, failIfMajorPerformanceCaveat: true });
        if (!gl) return;

        const program = gl.createProgram();
        function attach(type, source) {
            const shader = gl.createShader(type);
            gl.shaderSource(shader, "#version 300 es\n" + source);
            gl.compileShader(shader);
            gl.attachShader(program, shader);
            gl.deleteShader(shader);
        }
        attach(gl.VERTEX_SHADER, `
            layout(location = 0) in vec4 light;
            layout(location = 1) in float tile;
            uniform vec2 viewport;
            out vec3 sprite;
            void main() {
                gl_Position = vec4(light.xy * vec2(2., -2.) / viewport + vec2(0., 1.), 0., 1.);
                gl_PointSize = ceil(light.z + 1.);
                sprite = vec3(gl_PointSize / light.z, tile, light.w);
            }
        `);
        attach(gl.FRAGMENT_SHADER, `
            precision highp float;
            uniform highp sampler2DArray lights;
            in vec3 sprite;
            out vec4 color;
            void main() {
                vec2 uv = (gl_PointCoord - .5) * sprite.x + .5;
                color = texture(lights, vec3(uv, sprite.y), -.5) * sprite.z;
            }
        `);
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
        gl.useProgram(program);
        const viewport = gl.getUniformLocation(program, "viewport");

        const textures = gl.TEXTURE_2D_ARRAY;
        const sprites = [sand, silk, gold, white];
        const size = sand.width;
        gl.bindTexture(textures, gl.createTexture());
        gl.texImage3D(textures, 0, gl.RGBA8, size, size, sprites.length, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
        sprites.forEach((sprite, i) => {
            sprite.tile = i;
            gl.texSubImage3D(textures, 0, 0, 0, i, size, size, 1, gl.RGBA, gl.UNSIGNED_BYTE, sprite);
        });
        gl.texParameteri(textures, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(textures, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(textures, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.generateMipmap(textures);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE);

        const count = branches.length + garland.length + floating.length + ground.length + snow.length;
        const floatsPerLight = 5;
        const stride = floatsPerLight * Float32Array.BYTES_PER_ELEMENT;
        const data = new Float32Array(count * floatsPerLight);
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
        gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
        gl.enableVertexAttribArray(0);
        gl.enableVertexAttribArray(1);
        gl.vertexAttribPointer(0, 4, gl.FLOAT, false, stride, 0);
        gl.vertexAttribPointer(1, 1, gl.FLOAT, false, stride, 4 * Float32Array.BYTES_PER_ELEMENT);
        if (gl.getError() !== gl.NO_ERROR) return;
        layer.addEventListener("webglcontextlost", () => { batch = null; });

        let index = 0;
        return {
            add(sprite, x, y, radius, opacity) {
                data[index++] = x * scale;
                data[index++] = y * scale;
                data[index++] = radius * 2 * scale;
                data[index++] = opacity;
                data[index++] = sprite.tile;
            },
            draw() {
                if (layer.width !== canvas.width || layer.height !== canvas.height) {
                    layer.width = canvas.width;
                    layer.height = canvas.height;
                    gl.viewport(0, 0, layer.width, layer.height);
                    gl.uniform2f(viewport, layer.width, layer.height);
                }
                gl.clear(gl.COLOR_BUFFER_BIT);
                gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, index);
                gl.drawArrays(gl.POINTS, 0, index / floatsPerLight);
                index = 0;
                ctx.resetTransform();
                ctx.globalAlpha = 1;
                ctx.drawImage(layer, 0, 0);
            },
        };
    }

    let batch = createLightBatch();

    function drawLight(sprite, x, y, radius, opacity) {
        if (opacity < 0.018) return;
        if (batch) return batch.add(sprite, x, y, radius, clamp(opacity));
        ctx.globalAlpha = clamp(opacity);
        ctx.drawImage(sprite, x - radius, y - radius, 2 * radius, 2 * radius);
    }

    let detailLevel = DETAIL_GROUPS;
    let frameLoad = 0.5;

    function measureFrame(renderMs, dt) {
        if (dt <= 0) return;
        const budgetMs = min(dt, 1 / 60) * 1000;
        frameLoad += (min(2, renderMs / budgetMs) - frameLoad) * (1 - exp(-dt * 4));
        if (frameLoad > 0.8) detailLevel = max(3, detailLevel - dt * 3);
        if (frameLoad < 0.4) detailLevel = min(DETAIL_GROUPS, detailLevel + dt);
    }

    function drawParticles(particles, angle, sway, age, hover) {
        const cosine = cos(angle);
        const sine = sin(angle);
        const spread = min(1, sceneWidth / 740);
        for (const p of particles) {
            if (p.detail >= detailLevel) continue;
            let x = p.x * cosine + p.z * sine;
            let z = p.z * cosine - p.x * sine;
            const facing = smooth(0.52 + z * p.radialFactor);
            let y = p.y;
            const pulse = sin(p.phase + p.speed * time);
            let scatter = 0;
            if (age > p.delay && age < p.returnEnd) {
                const elapsed = age - p.delay;
                const t = min(1, elapsed / BURST_SECONDS);
                const burst = easeMotion(t + 0.32 * t * (1 - t));
                const settle = easeMotion((age - p.returnStart) * p.returnRate);
                scatter = burst * (1 - settle);
                const twist = p.azimuth + angle + (elapsed - 2.25) * p.drift;
                x += (p.orbit * spread * sin(twist) - x) * scatter;
                z += (p.orbit * cos(twist) - z) * scatter;
                y += (p.offsetY + 3 * elapsed * elapsed) * scatter;
            }
            y += sway * pulse;
            x += sway * cos(p.phase + time * 0.76);
            const perspective = CAMERA_DISTANCE / (CAMERA_DISTANCE - z);
            let screenX = x * perspective;
            let screenY = CENTER_Y + (y - CENTER_Y + z * 0.053) * perspective;

            let influence = 0;
            if (hover > 0 && scatter < 1) {
                const dx = screenX - cursor.x;
                const dy = screenY - cursor.y;
                const distanceSquared = dx * dx + dy * dy;
                if (distanceSquared < HOVER_RADIUS_SQUARED) {
                    influence = (1 - distanceSquared / HOVER_RADIUS_SQUARED) ** 3 * hover * (1 - scatter) ** 2;
                    screenX += influence * (dx * 0.54 - dy * 0.63);
                    screenY += influence * (dy * 0.54 + dx * 0.63);
                }
            }

            const light = (0.14 + 0.86 * facing) * (1 - scatter) + 0.71 * scatter;
            const wave = p.wavePhase ? (0.5 + 0.5 * cos(p.wavePhase + time * 2.42)) ** 11 : 0;
            const opacity = p.opacity * light * (0.72 + 0.25 * pulse) * (1 + 0.8 * wave + 0.58 * influence);
            const radius = p.size * perspective * (0.9 + 0.16 * pulse + 0.19 * facing + 0.135 * wave);
            drawLight(p.sprite, screenX, screenY, radius, opacity * min(1, detailLevel - p.detail));
            if (p.size > GLOW_THRESHOLD) {
                drawGlow(screenX, screenY, radius * 2.5, (0.34 + 0.18 * wave) * opacity);
                if (pulse > 0.816 && p.size > 6.75) drawStar(screenX, screenY, radius * (pulse - 0.816) * 6.1, opacity);
            }
        }
    }

    function scatterEnvelope(age, returnStart = 2.2) {
        const duration = SCATTER_SECONDS - 0.2 - returnStart;
        return easeMotion(age / 1.85) * (1 - easeMotion((age - returnStart) / duration));
    }

    function drawScene() {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalCompositeOperation = "source-over";
        ctx.globalAlpha = 1;
        ctx.drawImage(background, 0, 0);
        ctx.setTransform(scale, 0, 0, scale, canvas.width / 2, 0);
        ctx.globalCompositeOperation = "lighter";

        const age = time - scatterStart;
        const swell = scatterEnvelope(age);
        for (const p of snow) {
            const x = p.x * sceneWidth + 7 * sin(p.phase + time * 0.34);
            const y = ((p.y + time * p.speed) % 800) - 20;
            drawLight(silk, x, y, p.size, 0.22 + 0.18 * sin(p.phase + time * 0.8));
        }
        const groundCos = cos(rotation * 0.44);
        const groundSin = sin(rotation * 0.44);
        for (const p of ground) {
            const x = p.x * groundCos + p.z * groundSin;
            const z = p.z * groundCos - p.x * groundSin;
            const opacity = (0.41 + 0.34 * sin(p.phase + time)) * p.opacity * (1 - 0.83 * swell);
            drawLight(p.sprite, x, p.y + 0.145 * z, p.size, opacity);
        }

        const hover = paused ? 0 : cursor?.strength ?? 0;
        drawParticles(branches, rotation, 1.93, age, hover);
        drawParticles(garland, rotation + 0.49 + GARLAND_SPEED * time, 1.15, age, hover);
        drawParticles(floating, rotation + FLOATING_SPEED * time, 10, age, hover);

        const power = 1 - scatterEnvelope(age, 3.65);
        const flash = 1 - smooth(Math.abs(age - (SCATTER_SECONDS - 0.4)) / 0.4);
        const pulse = 0.92 + 0.08 * sin(time * 1.4) + 0.25 * flash;
        drawGlow(0, STAR_Y, 93, pulse * 0.7 * power);
        drawGlow(0, STAR_Y, 31, 0.78 * power);
        drawStar(0, STAR_Y, 32 * pulse * power, power);
        ctx.save();
        ctx.translate(0, STAR_Y);
        ctx.rotate(PI * 0.25);
        drawStar(0, 0, 14 * pulse * power, 0.89 * power);
        ctx.restore();
        batch?.draw();
    }

    function resize() {
        const { width, height } = host.getBoundingClientRect();
        if (!width || !height) return;
        const pixels = min(1760, Math.round(width * min(2, max(1.35, devicePixelRatio))));
        const view = Math.round(SCENE_HEIGHT * width / height);
        if (sceneWidth === view && canvas.width === pixels) return;
        sceneWidth = view;
        scale = pixels / view;
        canvas.width = pixels;
        canvas.height = Math.round(scale * SCENE_HEIGHT);
        background = createBackground();
        drawScene();

        if (canvas.hidden) canvas.hidden = playButton.hidden = false;
    }

    let frameId = null;
    let lastDraw;

    function requestDraw() {
        if (frameId === null && visible && !document.hidden) frameId = requestAnimationFrame(renderFrame);
    }

    function renderFrame(now) {
        frameId = null;
        if (!host.isConnected || !background) return;
        if (paused) {
            drawScene();
            return;
        }

        requestDraw();
        const dt = min((now - (lastDraw ?? now)) / 1000, 0.05);
        lastDraw = now;
        time += dt;
        if (cursor) {
            const follow = 1 - exp(-dt * 22);
            cursor.x += (cursor.targetX - cursor.x) * follow;
            cursor.y += (cursor.targetY - cursor.y) * follow;
            const hover = 1 - smooth((time - cursor.at) / HOVER_SECONDS);
            cursor.strength += (hover - cursor.strength) * follow;
            if (!hover && cursor.strength < 0.001) cursor = null;
        }
        if (!drag?.moved) {
            const swirl = SWIRL_SPEED * scatterEnvelope(time - scatterStart);
            rotation += (velocity + ROTATION_SPEED + swirl) * dt;
            velocity *= exp(-dt * 4.5);
        }
        const start = performance.now();
        drawScene();
        measureFrame(performance.now() - start, dt);
    }

    function syncPlayback() {
        cancelAnimationFrame(frameId);
        frameId = null;
        lastDraw = undefined;
        if (!paused) requestDraw();
        canvas.setAttribute("aria-label", paused ? "Rotate Christmas tree" : "Scatter Christmas tree lights");
        playButton.setAttribute("aria-label", paused ? "Play" : "Pause");
        playButton.querySelector("path").setAttribute("d", paused ? "M7 4l12 8-12 8z" : "M6.5 5h3v14h-3zm8 0h3v14h-3z");
    }

    function rotateBy(angle) {
        rotation += angle;
        if (paused) {
            scatterStart = -Infinity;
            requestDraw();
        }
    }

    function activateTree() {
        if (paused) rotateBy(0.39);
        else if (Math.round((time - scatterStart) * 1000) >= SCATTER_DURATION_MS) scatterStart = time;
    }

    playButton.addEventListener("click", () => {
        paused = !paused;
        syncPlayback();
    });

    canvas.addEventListener("pointerdown", (event) => {
        if (event.button !== 0 || !event.isPrimary || drag) return;
        canvas.setPointerCapture(event.pointerId);
        drag = {
            id: event.pointerId,
            x: event.clientX,
            y: event.clientY,
            lastX: event.clientX,
            lastTime: event.timeStamp,
            moved: false,
        };
    });

    canvas.addEventListener("pointermove", (event) => {
        const { clientX, clientY, timeStamp } = event;
        if (!drag) {
            if (paused || event.pointerType !== "mouse") return;
            const rect = canvas.getBoundingClientRect();
            const x = sceneWidth * ((clientX - rect.left) / rect.width - 0.5);
            const y = SCENE_HEIGHT * (clientY - rect.top) / rect.height;
            cursor ??= { x, y, strength: 0 };
            cursor.targetX = x;
            cursor.targetY = y;
            cursor.at = time;
            return;
        }

        if (event.pointerId !== drag.id) return;
        if (!drag.moved) {
            if (hypot(clientX - drag.x, clientY - drag.y) <= DRAG_THRESHOLD_PX) return;
            drag.moved = true;
            velocity = 0;
        }
        const delta = (clientX - drag.lastX) * TAU / canvas.clientWidth;
        rotateBy(delta);
        const dt = max(1, timeStamp - drag.lastTime) / 1000;
        const speed = max(-2, min(2, delta / dt));
        velocity += (speed - velocity) * (1 - exp(-dt * 24));
        drag.lastX = clientX;
        drag.lastTime = timeStamp;
    });

    function releasePointer(event) {
        if (event.pointerId !== drag?.id) return;
        if (event.type === "pointerup" && !drag.moved) activateTree();
        if (drag.moved && (paused || event.timeStamp - drag.lastTime > 88 || event.type !== "pointerup")) velocity = 0;
        drag = null;
    }
    for (const name of ["pointerup", "pointercancel", "lostpointercapture"]) {
        canvas.addEventListener(name, releasePointer);
    }
    canvas.addEventListener("click", (event) => {
        if (event.detail === 0) activateTree();
    });
    canvas.addEventListener("keydown", (event) => {
        if (event.key === " " || event.key === "Enter") {
            event.preventDefault();
            if (!event.repeat) activateTree();
        } else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
            event.preventDefault();
            rotateBy(event.key === "ArrowLeft" ? -0.24 : 0.24);
        }
    });

    document.addEventListener("visibilitychange", syncPlayback);
    reducedMotion.addEventListener?.("change", () => {
        paused = reducedMotion.matches;
        syncPlayback();
    });
    if ("IntersectionObserver" in window) {
        new IntersectionObserver(([entry]) => {
            visible = entry.isIntersecting;
            syncPlayback();
        }).observe(host);
    }
    if ("ResizeObserver" in window) new ResizeObserver(resize).observe(host);
    else window.addEventListener("resize", resize);

    resize();
    syncPlayback();
})();
