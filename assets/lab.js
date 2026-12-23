(function () {
    var lab = document.getElementById("lab");
    if (!lab || !window.requestAnimationFrame) return;

    var stage = lab.querySelector(".lab-stage");
    var countEl = lab.querySelector(".lab-count");
    var noteEl = lab.querySelector(".lab-note-text");
    var pauseBtn = lab.querySelector(".lab-pause");
    var sizeBtns = lab.querySelectorAll("[data-agents]");
    var stepEls = lab.querySelectorAll(".lab-steps li");
    var NS = "http://www.w3.org/2000/svg";
    var still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    var NOTES = {
        1: "One agent, one idea at a time.",
        4: "Four agents try more ideas than one.",
        12: "Twelve agents try even more, but many just wait in line."
    };
    /* Seconds an agent spends at each station. Training is the bottleneck. */
    var WORK = [1.1, 1, 3, 1.6, 0.5];
    /* Together these let about 29% of ideas through, the share PreMortem measured. */
    var REJECT = { 1: 0.35, 3: 0.55 };

    var W = 0, H = 0, k = 1, size = 1.25, upper = 0, lower = 0, x0 = 0, xs = [];
    var agents = [], falling = [], tried = 0, kept = 0;
    var clock = 0, pointer = null, svg, layers = {}, machines = [];

    function el(name, attrs, parent) {
        var node = document.createElementNS(NS, name);
        for (var key in attrs) node.setAttribute(key, attrs[key]);
        if (parent) parent.appendChild(node);
        return node;
    }
    function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
    function ease(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
    function rand(a, b) { return a + Math.random() * (b - a); }

    /* --- Simulation ------------------------------------------------------- */

    function newAgent(x) {
        return { x: x, y: lower, mode: "back", dir: 1, next: 0, t: 0, step: rand(0, 6), card: null, hop: 0, land: 0, blink: rand(1, 4), mood: 0 };
    }

    function go(a, mode) { a.mode = mode; a.t = 0; }

    function blocked(a, lane, dir) {
        var gap = 25 * size;
        return agents.some(function (b) {
            if (b === a || b.lane !== lane || (lane === 2 && b.dir !== dir)) return false;
            var d = (b.x - a.x) * dir;
            return d > 0 && d < gap;
        });
    }

    function startWork(a) {
        var i = a.next, m = machines[i];
        go(a, "work");
        m.t = 0;
        m.busy = true;
        m.pass = !(Math.random() < (REJECT[i] || 0));
        if (i === 3) m.errorAt = 1 + Math.floor(Math.random() * 3);
    }

    function finishWork(a) {
        var i = a.next, m = machines[i];
        m.busy = false;
        m.rest = 0;
        if (i === 0) { a.card = { level: 0, drop: 0 }; tried++; }
        if (i === 4) {
            kept++;
            a.card = null;
            a.mood = 1;
            m.level++;
            go(a, "leave");
            return;
        }
        if (!m.pass) {
            falling.push({ x: a.x, y: a.y - 27 * size, vx: rand(12, 30) * k, vy: -70 * k, r: 0, vr: rand(160, 300), life: 0 });
            a.card = null;
            a.mood = -1;
            go(a, "leave");
            return;
        }
        if (i > 0) a.card.level = i;
        a.next++;
        go(a, "walk");
    }

    function step(dt) {
        clock += dt;
        var speed = 92 * k;
        agents.forEach(function (a) { a.lane = a.mode === "walk" || a.mode === "work" ? 1 : a.mode === "back" ? 2 : 0; });

        agents.slice().forEach(function (a) {
            a.t += dt;
            a.blink -= dt;
            if (a.blink < -0.13) a.blink = rand(1.5, 5);
            a.hop = Math.max(0, a.hop - dt);
            a.land = Math.max(0, a.land - dt);
            a.moving = false;
            if (a.card) a.card.drop = Math.min(1, a.card.drop + dt * 4);

            if (a.mode === "walk") {
                a.dir = 1;
                if (a.leaving) { a.fromX = a.x; go(a, "down"); }
                else if (a.x >= xs[a.next]) { a.x = xs[a.next]; startWork(a); }
                else if (!blocked(a, 1, 1)) { a.x += speed * dt; a.step += dt * 13; a.moving = true; }
            } else if (a.mode === "work") {
                machines[a.next].t = a.t / WORK[a.next];
                if (a.t >= WORK[a.next]) finishWork(a);
            } else if (a.mode === "leave") {
                if (a.t > 0.5) { a.fromX = a.x; go(a, "down"); }
            } else if (a.mode === "down") {
                var d = clamp(a.t / 0.42, 0, 1);
                a.dir = -1;
                a.x = a.fromX - 14 * k * d;
                a.y = upper + (lower - upper) * d * d - Math.sin(d * Math.PI) * 13 * k;
                if (d === 1) { a.y = lower; a.land = 0.22; a.mood = 0; a.next = 0; go(a, "back"); }
            } else if (a.mode === "back") {
                a.dir = a.x > x0 ? -1 : 1;
                if (a.leaving && a.x <= x0) {
                    a.x -= speed * 1.4 * dt; a.step += dt * 17; a.moving = true;
                    if (a.x < -30) agents.splice(agents.indexOf(a), 1);
                } else if (Math.abs(a.x - x0) < 3 * k) {
                    a.x = x0;
                    if (!agents.some(function (b) { return b !== a && (b.mode === "up" || (b.lane === 1 && b.x < x0 + 26 * size)); })) go(a, "up");
                } else if (a.leaving || !blocked(a, 2, a.dir)) {
                    a.x += a.dir * speed * 1.55 * dt; a.step += dt * 18; a.moving = true;
                }
            } else if (a.mode === "up") {
                var u = clamp(a.t / 0.46, 0, 1);
                a.dir = 1;
                a.y = lower + (upper - lower) * ease(u) - Math.sin(u * Math.PI) * 18 * k;
                if (u === 1) { a.y = upper; a.land = 0.2; go(a, "walk"); }
            }
        });

        machines.forEach(function (m) {
            if (!m.busy) m.rest += dt;
            m.shown += (m.level - m.shown) * Math.min(1, dt * 7);
        });

        falling = falling.filter(function (f) {
            f.life += dt;
            f.vy += 520 * k * dt;
            f.x += f.vx * dt; f.y += f.vy * dt; f.r += f.vr * dt;
            return f.life < 1.1;
        });
    }

    /* --- Drawing ------------------------------------------------------------ */

    function buildMachine(i) {
        var g = el("g", { "class": "lab-machine", transform: "translate(" + xs[i] + " " + (6 + 31 * k) + ")" }, layers.machines);
        var drop = (upper - 6 - 31 * k);
        el("path", { "class": "lab-frame", d: "M" + -40 * k + " " + 26 * k + "V" + drop + "M" + 40 * k + " " + 26 * k + "V" + drop }, g);
        var s = el("g", { transform: "scale(" + k + ")" }, g);
        el("rect", { "class": "lab-head", x: -46, y: -31, width: 92, height: 62, rx: 10 }, s);
        var m = { g: g, t: 0, busy: false, rest: 9, pass: true, errorAt: 2, level: 0, shown: 0, i: i };
        if (i === 0) {
            for (var p = 0; p < 3; p++) {
                var page = el("g", { transform: "translate(" + (-25 + p * 25) + " 0)" }, s);
                el("rect", { "class": "lab-page", x: -10, y: -17, width: 20, height: 34, rx: 2.5 }, page);
                el("path", { "class": "lab-text", d: "M-6 -10H6M-6 -4H4M-6 2H6M-6 8H1" }, page);
            }
            m.lens = el("g", {}, s);
            el("path", { "class": "lab-lens", d: "M7 7L14 14" }, m.lens);
            el("circle", { "class": "lab-lens lab-glass", r: 9.5 }, m.lens);
        } else if (i === 1) {
            el("path", { "class": "lab-arc no", d: "M-30 17A30 30 0 0 1 -3 -12.8" }, s);
            el("path", { "class": "lab-arc yes", d: "M3 -12.8A30 30 0 0 1 30 17" }, s);
            m.needle = el("path", { "class": "lab-needle", d: "M0 0V-23" }, s);
            el("circle", { "class": "lab-pivot", cx: 0, cy: 17, r: 4 }, s);
        } else if (i === 2) {
            el("path", { "class": "lab-limit", d: "M-36 -11H36" }, s);
            m.wave = el("path", { "class": "lab-wave" }, s);
        } else if (i === 3) {
            el("path", { "class": "lab-chain", d: "M-32 0H32" }, s);
            m.dots = [];
            for (var q = 0; q < 5; q++) {
                var d = el("g", { "class": "lab-dot", transform: "translate(" + (-32 + q * 16) + " 0)" }, s);
                el("circle", { r: 6.4 }, d);
                el("path", { "class": "ok", d: "M-2.7 .2l2 2.1 3.6-4.2" }, d);
                el("path", { "class": "bad", d: "M-2.4 -2.4l4.8 4.8M2.4 -2.4l-4.8 4.8" }, d);
                m.dots.push(d);
            }
        } else {
            m.stairs = el("path", { "class": "lab-stairs" }, s);
            m.tip = el("circle", { "class": "lab-tip", r: 4 }, s);
        }
        return m;
    }

    function drawMachine(m) {
        var t = m.busy ? clamp(m.t, 0, 1) : 1;
        m.g.classList.toggle("busy", m.busy);
        if (m.i === 0) {
            var a = m.busy ? t * Math.PI * 3 : clock * 0.5;
            m.lens.setAttribute("transform", "translate(" + (Math.sin(a) * (m.busy ? 26 : 9)).toFixed(1) + " " + (Math.cos(a * 1.7) * (m.busy ? 7 : 3) - 2).toFixed(1) + ")");
        } else if (m.i === 1) {
            var rest = m.pass ? 48 : -48;
            var swing = m.busy ? rest * ease(t) + Math.sin(t * 20) * 46 * (1 - t) : rest * Math.exp(-Math.max(0, m.rest - 0.7) * 1.5) + Math.sin(clock * 1.4) * 5;
            m.needle.setAttribute("transform", "translate(0 17) rotate(" + swing.toFixed(1) + ")");
        } else if (m.i === 2) {
            var amp = m.busy ? 1 - ease(clamp(t * 1.25 - 0.1, 0, 1)) : 0, path = "";
            for (var x = -36; x <= 36; x += 2) {
                var peak = Math.pow(Math.max(0, Math.sin((x + clock * 38) * 0.19)), 3);
                path += (path ? "L" : "M") + x + " " + (9 - peak * 32 * amp - Math.sin((x + clock * 20) * 0.12) * 1.1).toFixed(1);
            }
            m.wave.setAttribute("d", path);
        } else if (m.i === 3) {
            var shown = m.busy ? Math.floor(t * 5.4) : m.rest < 0.8 ? 5 : 0;
            m.dots.forEach(function (d, j) {
                var bad = !m.pass && j === m.errorAt && shown > j;
                d.setAttribute("class", "lab-dot" + (bad ? " bad" : shown > j && (m.pass || j < m.errorAt) ? " ok" : ""));
            });
        } else {
            var n = 7, first = Math.max(0, m.shown - n), sx = 72 / n, line = "", yy = 0;
            for (var c = 0; c <= n; c++) {
                yy = 19 - clamp(Math.floor(first) + c, 0, m.shown) * 5.4 + first * 5.4;
                line += c ? "V" + yy.toFixed(1) + "H" + (-36 + Math.min(72, (c + 1) * sx)).toFixed(1) : "M-36 " + yy.toFixed(1) + "H" + (-36 + sx).toFixed(1);
            }
            m.stairs.setAttribute("d", line);
            m.tip.setAttribute("transform", "translate(36 " + yy.toFixed(1) + ") scale(" + (m.rest < 0.35 ? 1.5 - m.rest : 1).toFixed(2) + ")");
        }
    }

    function makeCard(parent) {
        var g = el("g", { "class": "lab-card" }, parent);
        el("rect", { x: -9.5, y: -7.5, width: 19, height: 15, rx: 3 }, g);
        el("path", { "class": "lines", d: "M-5.5 -2.5H5.5M-5.5 2.5H2" }, g);
        el("path", { "class": "tick", d: "M-3.8 .3l2.7 2.8 5-5.8" }, g);
        el("path", { "class": "cross", d: "M-3.2 -3.2l6.4 6.4M3.2 -3.2l-6.4 6.4" }, g);
        return g;
    }

    function drawAgent(a) {
        if (!a.g) {
            a.g = el("g", { "class": "lab-agent" }, layers.agents);
            a.feet = el("path", { "class": "feet" }, a.g);
            a.bodyG = el("g", {}, a.g);
            a.arms = el("path", { "class": "arms" }, a.bodyG);
            el("path", { "class": "body", d: "M-9.5 -4V-11a9.5 9.5 0 0 1 19 0V-4a3 3 0 0 1 -3 3h-13a3 3 0 0 1 -3 -3z" }, a.bodyG);
            a.eyes = el("g", {}, a.bodyG);
            [-3.7, 3.7].forEach(function (x) { el("circle", { "class": "eye", cx: x, cy: 0, r: 3.1 }, a.eyes); });
            a.pupils = el("g", {}, a.eyes);
            [-3.7, 3.7].forEach(function (x) { el("circle", { "class": "pupil", cx: x, cy: 0, r: 1.55 }, a.pupils); });
            a.cardG = makeCard(a.bodyG);
        }
        var air = a.mode === "up" || a.mode === "down";
        var hop = a.hop > 0 ? Math.sin(a.hop / 0.45 * Math.PI) * 15 : a.mode === "leave" && a.mood > 0 ? Math.abs(Math.sin(a.t * 12)) * 7 : 0;
        var bob = a.moving ? Math.abs(Math.sin(a.step)) * 1.8 : 0;
        var squash = a.land > 0 ? Math.sin(a.land / 0.22 * Math.PI) * 0.2 : a.moving || air ? 0 : Math.sin(clock * 3 + a.step) * 0.025;
        a.g.setAttribute("transform", "translate(" + a.x.toFixed(1) + " " + (a.y - hop * k).toFixed(1) + ") scale(" + size + ")");
        a.bodyG.setAttribute("transform", "translate(0 " + (-bob).toFixed(2) + ") rotate(" + (a.moving ? Math.sin(a.step) * 3.5 + a.dir * 2 : 0).toFixed(1) + ") scale(" + (1 + squash).toFixed(3) + " " + (1 - squash).toFixed(3) + ")");
        var l = a.moving ? Math.sin(a.step) * 3 : 0, up = air || hop > 0 ? 1.5 : 0;
        a.feet.setAttribute("d", "M-4 -2L" + (-4 + l).toFixed(1) + " " + (-Math.max(0, l) * 0.6 + up).toFixed(1) + "M4 -2L" + (4 - l).toFixed(1) + " " + (-Math.max(0, -l) * 0.6 + up).toFixed(1));

        var ex = a.dir * 1.3, ey = a.mode === "work" ? -1.3 : a.mood < 0 ? 1.4 : 0;
        if (a.mode === "work") ex = 0;
        if (pointer) {
            var dx = pointer.x - a.x, dy = pointer.y - (a.y - 11 * size), dist = Math.hypot(dx, dy) || 1;
            if (dist < 170) { ex = dx / dist * 1.5; ey = dy / dist * 1.5; }
        }
        a.eyes.setAttribute("transform", "translate(" + (a.dir * 0.8).toFixed(1) + " -11) scale(1 " + (a.blink < 0 ? 0.12 : a.mood < 0 ? 0.6 : 1) + ")");
        a.pupils.setAttribute("transform", "translate(" + ex.toFixed(2) + " " + ey.toFixed(2) + ")");

        if (a.card) {
            var drop = ease(a.card.drop);
            a.cardG.setAttribute("class", "lab-card level-" + a.card.level);
            a.cardG.setAttribute("transform", "translate(0 " + (-52 + 23 * drop).toFixed(1) + ")");
            a.arms.setAttribute("d", drop > 0.7 ? "M-9 -8L-11.5 -23M9 -8L11.5 -23" : "M-9 -8L-12 -16M9 -8L12 -16");
        } else {
            a.cardG.setAttribute("class", "lab-card none");
            a.arms.setAttribute("d", a.mood > 0 ? "M-9 -9L-14 -18M9 -9L14 -18" : "M-9 -8L-11.5 -3M9 -8L11.5 -3");
        }
    }

    function draw() {
        machines.forEach(drawMachine);
        agents.forEach(drawAgent);
        while (layers.falling.childNodes.length < falling.length) makeCard(layers.falling);
        while (layers.falling.childNodes.length > falling.length) layers.falling.removeChild(layers.falling.lastChild);
        falling.forEach(function (f, i) {
            var node = layers.falling.childNodes[i];
            node.setAttribute("class", "lab-card failed");
            node.setAttribute("transform", "translate(" + f.x.toFixed(1) + " " + f.y.toFixed(1) + ") rotate(" + f.r.toFixed(0) + ") scale(" + size + ")");
            node.setAttribute("opacity", clamp(2.2 - f.life * 2, 0, 1).toFixed(2));
        });
        countEl.textContent = tried + (tried === 1 ? " idea" : " ideas") + " tried, " + kept + " kept";
        stepEls.forEach(function (li, i) { li.classList.toggle("on", machines[i].busy); });
    }

    /* --- Setup --------------------------------------------------------------- */

    function layout() {
        var width = stage.clientWidth;
        if (!width || width === W) return;
        var prev = W, old = machines;
        W = width;
        k = clamp(W / 760, 0.66, 1);
        size = k * 1.25;
        upper = 6 + 62 * k + 68 * k;
        lower = upper + 60 * k;
        H = Math.ceil(lower + 12 * k);
        xs = [0.1, 0.3, 0.5, 0.7, 0.9].map(function (f) { return f * W; });
        x0 = Math.max(14 * k, xs[0] - 58 * k);

        stage.textContent = "";
        svg = el("svg", { viewBox: "0 0 " + W + " " + H, width: W, height: H }, stage);
        el("path", { "class": "lab-ground", d: "M0 " + (upper + 1) + "H" + W }, svg);
        el("path", { "class": "lab-ground back", d: "M0 " + (lower + 1) + "H" + W }, svg);
        layers = { machines: el("g", {}, svg), falling: el("g", {}, svg), agents: el("g", {}, svg) };
        machines = xs.map(function (x, i) { return buildMachine(i); });
        old.forEach(function (m, i) {
            ["t", "busy", "rest", "pass", "errorAt", "level", "shown"].forEach(function (key) { machines[i][key] = m[key]; });
        });
        falling = [];
        agents.forEach(function (a) {
            a.g = null;
            a.x = a.x * W / prev;
            if (a.mode === "work") a.x = xs[a.next];
            if (a.mode === "down") a.fromX = a.x;
            a.y = a.mode === "back" || a.mode === "down" || a.mode === "up" ? lower : upper;
        });
    }

    function resize(n) {
        var staying = agents.filter(function (a) { return !a.leaving; });
        for (var i = staying.length; i < n; i++) agents.push(newAgent(-20 - (i - staying.length) * 30 * size));
        staying.slice(n).forEach(function (a) { a.leaving = true; });
        sizeBtns.forEach(function (b) { b.setAttribute("aria-pressed", String(+b.dataset.agents === n)); });
        noteEl.textContent = NOTES[n];
    }

    var playing = !still, visible = true, last = 0, frame = 0;

    function tick(now) {
        frame = 0;
        if (!playing || !visible) return;
        var dt = Math.min(0.05, (now - last) / 1000 || 0);
        last = now;
        step(dt);
        prune();
        draw();
        frame = requestAnimationFrame(tick);
    }

    function prune() {
        Array.prototype.slice.call(layers.agents.childNodes).forEach(function (node) {
            if (!agents.some(function (a) { return a.g === node; })) layers.agents.removeChild(node);
        });
    }

    function run() {
        if (frame || !playing || !visible) return;
        last = performance.now();
        frame = requestAnimationFrame(tick);
    }

    function setPlaying(on) {
        playing = on;
        pauseBtn.classList.toggle("paused", !on);
        pauseBtn.setAttribute("aria-label", on ? "Pause animation" : "Play animation");
        run();
    }

    layout();
    if (!W) return;
    resize(4);
    /* Start mid-story, with agents already spread along the line. */
    for (var i = 0; i < 1400; i++) step(0.03);
    draw();
    setPlaying(playing);

    sizeBtns.forEach(function (b) {
        b.addEventListener("click", function () { resize(+b.dataset.agents); if (!playing) setPlaying(true); });
    });
    pauseBtn.addEventListener("click", function () { setPlaying(!playing); });

    stage.addEventListener("pointermove", function (e) {
        var r = stage.getBoundingClientRect();
        pointer = { x: e.clientX - r.left, y: e.clientY - r.top };
    });
    stage.addEventListener("pointerleave", function () { pointer = null; });
    stage.addEventListener("click", function (e) {
        var r = stage.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
        agents.forEach(function (a) { if (Math.hypot(a.x - x, a.y - 12 * size - y) < 30) a.hop = 0.45; });
    });
    stepEls.forEach(function (li, i) {
        li.addEventListener("pointerenter", function () { machines[i].g.classList.add("hover"); });
        li.addEventListener("pointerleave", function () { machines[i].g.classList.remove("hover"); });
    });

    if ("ResizeObserver" in window) new ResizeObserver(function () { layout(); draw(); }).observe(stage);
    if ("IntersectionObserver" in window) {
        new IntersectionObserver(function (entries) { visible = entries[0].isIntersecting; run(); }).observe(stage);
    }
})();
