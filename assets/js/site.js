/* Maverick Mushrooms Studio: small site behaviors. No dependencies. */
(function () {
  "use strict";
  var root = document.documentElement;
  root.classList.remove("no-js");
  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* Header: border on scroll + mobile menu */
  var header = document.querySelector(".site-header");
  var toggle = document.querySelector(".nav-toggle");
  function onScroll() {
    if (header) header.classList.toggle("scrolled", window.scrollY > 8);
  }
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();
  if (toggle) {
    toggle.addEventListener("click", function () {
      var open = document.body.classList.toggle("nav-open");
      toggle.setAttribute("aria-expanded", String(open));
    });
    document.querySelectorAll(".nav-links a").forEach(function (a) {
      a.addEventListener("click", function () {
        document.body.classList.remove("nav-open");
        toggle.setAttribute("aria-expanded", "false");
      });
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && document.body.classList.contains("nav-open")) {
        document.body.classList.remove("nav-open");
        toggle.setAttribute("aria-expanded", "false");
        toggle.focus();
      }
    });
  }

  /* Videos: load when near the viewport, play only while visible */
  var videos = Array.prototype.slice.call(document.querySelectorAll("video[data-src]"));
  function load(v) {
    if (!v.src) { v.src = v.dataset.src; v.load(); }
  }
  if (reduceMotion) {
    // Respect reduced motion: no autoplay, offer controls instead.
    videos.forEach(function (v) { v.controls = true; v.preload = "none"; v.src = v.dataset.src; });
  } else if ("IntersectionObserver" in window) {
    var vio = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        var v = en.target;
        if (en.isIntersecting) {
          load(v);
          var p = v.play();
          if (p && p.catch) p.catch(function () {});
        } else if (!v.paused) {
          v.pause();
        }
      });
    }, { rootMargin: "200px 0px", threshold: 0.15 });
    videos.forEach(function (v) { vio.observe(v); });
  } else {
    videos.forEach(function (v) { load(v); v.play(); });
  }

  /* Reveal-on-scroll */
  var reveals = document.querySelectorAll(".reveal");
  if (!reduceMotion && "IntersectionObserver" in window) {
    var rio = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add("in"); rio.unobserve(en.target); }
      });
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
    reveals.forEach(function (el) { rio.observe(el); });
  } else {
    reveals.forEach(function (el) { el.classList.add("in"); });
  }

  /* Snowfall for the Powder Park title art */
  if (!reduceMotion) {
    document.querySelectorAll(".snowfall").forEach(function (box) {
      for (var i = 0; i < 38; i++) {
        var s = document.createElement("i");
        var size = 2 + Math.random() * 4;
        s.style.left = Math.random() * 100 + "%";
        s.style.width = s.style.height = size + "px";
        s.style.opacity = (0.4 + Math.random() * 0.6).toFixed(2);
        s.style.animationDuration = (5 + Math.random() * 7).toFixed(1) + "s";
        s.style.animationDelay = (-Math.random() * 12).toFixed(1) + "s";
        s.style.setProperty("--drift", (Math.random() * 60 - 30).toFixed(0) + "px");
        box.appendChild(s);
      }
    });
  }

  /* Background spores, and a small toy built on them. Clicking pushes nearby
     spores away. Pushed spores drift together and merge into bigger ones.
     Knocking a spore off the edge of the screen scores a goal. */
  var PALETTE = ["124,242,201", "85,196,163", "255,194,122", "245,154,192", "220,208,226"];
  var game = null;
  var canvas = document.getElementById("spores");
  if (canvas && !reduceMotion && canvas.getContext) game = startSpores(canvas);

  function startSpores(canvas) {
    var ctx = canvas.getContext("2d");
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var W = 0, H = 0, spores = [], rings = [], jobs = [], preview = null, running = true;
    var rafId = 0, last = 0; // one loop only; motion is scaled by elapsed time, not frame count
    var KICK = 150;        // frames a spore stays "in play" after a push
    var TOP = 0;           // bottom of the sticky header, which acts as the top goal
    var MAX_R = 16;
    var GOAL_SPEED = 1.5;  // px per frame at 60 fps a spore needs to score at an edge
    var CAP = 260;         // most spores on screen at once (set per screen size in resize)

    function make(anywhere) {
      return {
        x: Math.random() * W,
        y: anywhere ? Math.random() * H : H + 10,
        r: 0.8 + Math.random() * 2.2, n: 1,
        vy: 0.12 + Math.random() * 0.35,
        sway: Math.random() * Math.PI * 2,
        swaySpeed: 0.004 + Math.random() * 0.01,
        a: 0.25 + Math.random() * 0.55,
        c: PALETTE[(Math.random() * 4) | 0],
        px: 0, py: 0, kick: 0, pop: 0
      };
    }
    function resize() {
      W = window.innerWidth; H = window.innerHeight;
      canvas.width = W * dpr; canvas.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      TOP = header ? header.getBoundingClientRect().height : 0;
      var count = Math.round(Math.min(46, (W * H) / 32000));
      CAP = W * H < 500000 ? 140 : 260;
      // Top up to the base count, but keep any extra spores that goals have added
      while (spores.length < count) spores.push(make(true));
      if (spores.length > CAP) spores.length = CAP;
    }

    // After a goal, as many spores as were scored come in from below (up to the cap):
    // spread along the bottom edge so they don't start in one clump, each kicked up
    // with its own random strength
    function rise(n, rgb) {
      n = Math.min(n, CAP - spores.length);
      if (n <= 0) return;
      var xs = [];
      for (var k = 0; k < n; k++) {
        var s = make(false);
        var gx = W * (k + 0.5) / n + (Math.random() - 0.5) * (W / n) * 0.8;
        s.x = gx - Math.sin(s.sway) * 14;
        s.y = H + 6;
        s.px = (Math.random() - 0.5) * 0.6;
        s.py = -(2.5 + Math.random() * 8.5);
        spores.push(s);
        xs.push(gx);
      }
      dustFx(xs, H, rgb);
    }
    function sx(s) { return s.x + Math.sin(s.sway) * 14; }
    var pvCount = 0;
    function countIn(R) {
      var c = 0;
      for (var i = 0; i < spores.length; i++) if (inRect(spores[i], R)) c++;
      return c;
    }
    function inRect(s, R) { var x = sx(s); return x >= R.l && x <= R.r && s.y >= R.t && s.y <= R.b && s.y > TOP; }

    function merge(s, t, quiet) {
      var ms = s.r * s.r, mt = t.r * t.r, m = ms + mt;
      var x = (sx(s) * ms + sx(t) * mt) / m, y = (s.y * ms + t.y * mt) / m;
      s.px = (s.px * ms + t.px * mt) / m; s.py = (s.py * ms + t.py * mt) / m;
      if (mt > ms) { s.c = t.c; s.sway = t.sway; s.swaySpeed = t.swaySpeed; }
      s.r = Math.min(MAX_R, Math.sqrt(m));
      s.n += t.n;
      s.a = Math.min(0.95, Math.max(s.a, t.a) + 0.08);
      s.kick = Math.max(s.kick, t.kick);
      s.seen = s.seen || t.seen;
      s.x = x - Math.sin(s.sway) * 14; s.y = y;
      if (!quiet) rings.push({ x: x, y: y, r: s.r * 2, life: 1, c: s.c });
    }

    // Box select: two or more separate spores in the box (single or already fused)
    // are pulled to its center and fused into one.
    function fuse(job) {
      var alive = job.m.filter(function (t) { t.gathering = false; return spores.indexOf(t) > -1; });
      if (!alive.length) return;
      var s = alive[0];
      for (var k = 1; k < alive.length; k++) {
        merge(s, alive[k], true);
        spores[spores.indexOf(alive[k])] = make(false);
      }
      s.x = job.cx - Math.sin(s.sway) * 14; s.y = job.cy;
      s.px = s.py = 0; s.kick = job.hint ? 0 : KICK; s.seen = true; s.pop = 1;
      rings.push({ x: job.cx, y: job.cy, r: s.r * 2, life: 1, c: s.c });
      rings.push({ x: job.cx, y: job.cy, r: s.r * 3, life: 1, grow: 70, c: s.c });
      fuseFx(job.cx, job.cy, s.n, s.c);
    }

    function frame(now) {
      if (!running) return;
      // dt = 1 at 60 fps, 0.5 at 120 fps; capped so a stalled tab doesn't jump
      var dt = last ? Math.min(3, (now - last) / 16.667) : 1;
      last = now;
      var fr = Math.pow(0.94, dt);
      ctx.clearRect(0, 0, W, H);
      var i, j, s, t, dx, dy, d;
      for (i = 0; i < spores.length; i++) {
        s = spores[i];
        s.y -= s.vy * dt; s.sway += s.swaySpeed * dt;
        if (s.px || s.py) {
          s.x += s.px * dt; s.y += s.py * dt; s.px *= fr; s.py *= fr;
          if (Math.abs(s.px) + Math.abs(s.py) < 0.02) s.px = s.py = 0;
        }
        if (s.kick) s.kick = Math.max(0, s.kick - dt);
      }
      for (i = jobs.length - 1; i >= 0; i--) {
        var job = jobs[i], ease = 1 - Math.pow(1 - Math.min(1, 0.1 + job.t * 0.025), dt);
        job.t += dt;
        for (j = 0; j < job.m.length; j++) {
          t = job.m[j]; t.px = t.py = 0;
          t.x += (job.cx - sx(t)) * ease; t.y += (job.cy - t.y) * ease;
        }
        if (job.t >= 20) { jobs.splice(i, 1); fuse(job); }
      }
      // Spores in play pull gently on each other, and merge on contact
      for (i = 0; i < spores.length; i++) {
        s = spores[i];
        for (j = i + 1; j < spores.length; j++) {
          t = spores[j];
          if (!s.kick && !t.kick) continue;
          if (s.gathering || t.gathering) continue;
          dx = sx(t) - sx(s); dy = t.y - s.y;
          d = Math.sqrt(dx * dx + dy * dy) || 1;
          if (d < (s.r + t.r) * 2.6) {
            merge(s, t);
            spores[j] = make(false);
            continue;
          }
          if (d < 110) {
            var f = 0.035 * (1 - d / 110) * dt;
            var fs = f * t.r / (s.r + t.r), ft = f * s.r / (s.r + t.r);
            s.px += dx / d * fs; s.py += dy / d * fs;
            t.px -= dx / d * ft; t.py -= dy / d * ft;
          }
        }
      }
      pvCount = preview ? countIn(preview) : 0;
      // Edges: a spore in play that leaves the screen is a goal
      for (i = 0; i < spores.length; i++) {
        s = spores[i];
        var x = sx(s), side = null;
        if (x >= 0 && x <= W && s.y >= TOP && s.y <= H) s.seen = true;
        if (s.kick && s.seen) {
          if (x < 0) side = "left";
          else if (x > W) side = "right";
          else if (s.y - s.r < TOP) side = "top";
          else if (s.y > H) side = "bottom";
        }
        if (side) {
          // Only a spore with real speed scores. Slower ones bounce gently off the edge,
          // so a stray spore nudged by a nearby click doesn't score by accident.
          if (Math.sqrt(s.px * s.px + s.py * s.py) >= GOAL_SPEED) {
            goal(side, x, side === "top" ? TOP : s.y, s.n, s.c);
            // The scored orb leaves; as many as it held come back up from below
            (function (n, c) { setTimeout(function () { rise(n, c); }, 250); })(s.n, s.c);
            spores.splice(i, 1); i--;
            continue;
          }
          if (side === "left")  { s.x += s.r - x;     s.px = Math.abs(s.px) * 0.5; }
          if (side === "right") { s.x += W - s.r - x; s.px = -Math.abs(s.px) * 0.5; }
          if (side === "top")   { s.y = TOP + s.r;    s.py = Math.abs(s.py) * 0.5; }
          if (side === "bottom"){ s.y = H - s.r;      s.py = -Math.abs(s.py) * 0.5; }
          x = sx(s);
        }
        if (s.y < -12 - s.r * 5 || x < -60 || x > W + 60) { spores[i] = make(false); continue; }
        var rr = s.r * (1 + s.pop * 0.9);
        if (s.pop) { s.pop *= Math.pow(0.9, dt); if (s.pop < 0.01) s.pop = 0; }
        var g = ctx.createRadialGradient(x, s.y, 0, x, s.y, rr * 5);
        g.addColorStop(0, "rgba(" + s.c + "," + s.a + ")");
        g.addColorStop(1, "rgba(" + s.c + ",0)");
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(x, s.y, rr * 5, 0, Math.PI * 2); ctx.fill();
        if (s.n > 1) {
          ctx.fillStyle = "rgba(" + s.c + "," + Math.min(1, s.a + 0.25) + ")";
          ctx.beginPath(); ctx.arc(x, s.y, rr * 1.1, 0, Math.PI * 2); ctx.fill();
        }
        if (preview && pvCount > 1 && inRect(s, preview)) {
          ctx.strokeStyle = "rgba(" + s.c + ",0.9)"; ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.arc(x, s.y, rr * 2.2 + 5, 0, Math.PI * 2); ctx.stroke();
        }
      }
      for (i = rings.length - 1; i >= 0; i--) {
        var rg = rings[i];
        rg.life -= 0.04 * dt;
        if (rg.life <= 0) { rings.splice(i, 1); continue; }
        ctx.strokeStyle = "rgba(" + rg.c + "," + (Math.min(1, rg.life) * 0.9).toFixed(2) + ")";
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(rg.x, rg.y, Math.max(0.5, rg.r + (1 - rg.life) * (rg.grow || 34)), 0, Math.PI * 2); ctx.stroke();
      }
      rafId = requestAnimationFrame(frame);
    }

    resize();
    window.addEventListener("resize", resize);
    document.addEventListener("visibilitychange", function () {
      // Cancel whatever is queued before starting again, so hiding and showing
      // the tab never leaves two loops running
      running = !document.hidden;
      cancelAnimationFrame(rafId);
      if (running) { last = 0; rafId = requestAnimationFrame(frame); }
    });
    rafId = requestAnimationFrame(frame);

    return {
      preview: function (R) { preview = R; },
      gather: function (R, hint) {
        // Each spore counts once, whether it is single or already fused.
        // One spore on its own is left alone; two or more fuse.
        // A hint fuse leaves the result out of play, so it can't score.
        var m = [];
        for (var i = 0; i < spores.length; i++) if (inRect(spores[i], R)) m.push(spores[i]);
        if (m.length < 2) return 0;
        m.forEach(function (s) { s.gathering = true; if (!hint) s.kick = KICK; });
        jobs.push({ m: m, hint: !!hint, cx: (R.l + R.r) / 2, cy: (R.t + R.b) / 2, t: 0 });
        return m.length;
      },
      // For click hints with no cursor: a point just beside the tightest spore
      // cluster on screen, so the burst pushes the group along
      hintSpot: function () {
        var best = null, bestN = 0, bx = 0, by = 0;
        for (var i = 0; i < spores.length; i++) {
          var s = spores[i], x = sx(s);
          if (s.gathering || s.y < TOP + 40 || s.y > H - 40 || x < 40 || x > W - 40) continue;
          var n = 0, ax = 0, ay = 0;
          for (var j = 0; j < spores.length; j++) {
            var u = spores[j], ux = sx(u), dx = ux - x, dy = u.y - s.y;
            if (u.y > TOP && dx * dx + dy * dy < 120 * 120) { n++; ax += ux; ay += u.y; }
          }
          if (n > bestN) { bestN = n; best = s; bx = ax / n; by = ay / n; }
        }
        if (!best) return null;
        var ang = Math.random() * Math.PI * 2, off = 50 + Math.random() * 40;
        return {
          x: Math.min(W - 20, Math.max(20, bx + Math.cos(ang) * off)),
          y: Math.min(H - 20, Math.max(TOP + 20, by + Math.sin(ang) * off))
        };
      },
      // For the drag hint: a box around two or more nearby, settled spores
      // where ok(x, y) says the page is open space
      findCluster: function (ok) {
        var best = null, bestN = 1, PAD = 30, MIN = 90;
        for (var i = 0; i < spores.length; i++) {
          var s = spores[i], x = sx(s);
          if (s.kick || s.gathering || s.px || s.py || s.y < TOP + 40 || s.y > H - 40 || x < 40 || x > W - 40 || !ok(x, s.y)) continue;
          var l = x, r = x, t = s.y, b = s.y, n = 1;
          for (var j = 0; j < spores.length; j++) {
            if (j === i) continue;
            var u = spores[j], ux = sx(u);
            if (u.kick || u.gathering || u.y < TOP + 40) continue;
            var dx = ux - x, dy = u.y - s.y;
            if (dx * dx + dy * dy < 160 * 160 && ok(ux, u.y)) {
              n++; l = Math.min(l, ux); r = Math.max(r, ux); t = Math.min(t, u.y); b = Math.max(b, u.y);
            }
          }
          if (n <= bestN) continue;
          var cx = (l + r) / 2, cy = (t + b) / 2;
          var hw = Math.max(MIN / 2, (r - l) / 2 + PAD), hh = Math.max(MIN / 2, (b - t) / 2 + PAD);
          var R = { l: Math.max(8, cx - hw), r: Math.min(W - 8, cx + hw), t: Math.max(TOP + 8, cy - hh), b: Math.min(H - 8, cy + hh) };
          // Every point of a 7x7 grid across the box, edges included, has to be open space
          var clear = true;
          for (var gx = 0; gx < 7 && clear; gx++) for (var gy = 0; gy < 7 && clear; gy++) {
            clear = ok(R.l + 2 + (R.r - R.l - 4) * gx / 6, R.t + 2 + (R.b - R.t - 4) * gy / 6);
          }
          if (clear) { best = R; bestN = n; }
        }
        return best;
      },
      push: function (cx, cy, hint) {
        // Every spore nearby gets a modest push. The closest one gets an
        // extra shove so it can be steered on its own. A hint burst only nudges:
        // it never puts spores in play, so it can't score, merge or fuse anything.
        var best = null, bestD = 260, bdx = 0, bdy = 0;
        for (var i = 0; i < spores.length; i++) {
          var s = spores[i];
          var dx = sx(s) - cx, dy = s.y - cy;
          var d = Math.sqrt(dx * dx + dy * dy) || 1;
          if (d < bestD && s.y > TOP) { best = s; bestD = d; bdx = dx; bdy = dy; }
          if (d < 220) {
            var f = (1 - d / 220) * 4 / Math.sqrt(s.n);
            s.px += dx / d * f; s.py += dy / d * f;
            if (!hint) s.kick = KICK;
          }
        }
        if (best && !hint) {
          var fb = Math.max(2.5, (1 - bestD / 260) * 6) / Math.pow(best.n, 0.25);
          best.px += bdx / bestD * fb; best.py += bdy / bestD * fb;
          best.kick = KICK;
        }
      }
    };
  }

  /* Goal: edge flash, confetti, a "WOW!" pop and the running score */
  var score = 0, scoreEl = null;
  function goal(side, x, y, n, rgb) {
    var vw = window.innerWidth, vh = window.innerHeight;
    var cx = Math.min(Math.max(x, 30), vw - 30), cy = Math.min(Math.max(y, 30), vh - 30);
    var nx = side === "left" ? 1 : side === "right" ? -1 : 0;
    var ny = side === "top" ? 1 : side === "bottom" ? -1 : 0;
    var base = Math.atan2(ny, nx);
    // k grows with the points: 1 for a single spore, about 2.4 for 10, capped at 3
    var k = Math.min(3, 1 + Math.sqrt(n - 1) * 0.45);
    var fx = document.createElement("div");
    fx.className = "goal-fx";
    fx.style.setProperty("--g-c", "rgb(" + rgb + ")");
    fx.style.setProperty("--g-k", k.toFixed(2));
    fx.style.setProperty("--g-o", Math.min(0.85, 0.3 + 0.18 * k).toFixed(2));
    var flashSize = side === "left" || side === "right" ? "width:" + Math.round(110 * k) + "px" : "height:" + Math.round(100 * k) + "px";
    var ring = '<span class="goal-ring" style="left:' + cx + "px;top:" + cy + 'px"></span>';
    var html = '<span class="goal-flash goal-' + side + '" style="' + flashSize + '"></span>' + ring;
    if (n > 5) html += ring.replace("goal-ring", "goal-ring late");
    var bits = Math.round(Math.min(150, 14 * k * k)), reach = 110 * k;
    for (var i = 0; i < bits; i++) {
      var ang = base + (Math.random() - 0.5) * Math.PI * 1.2;
      var dist = 50 + Math.random() * reach;
      var col = PALETTE[(Math.random() * PALETTE.length) | 0];
      html += '<i class="goal-bit" style="left:' + cx + "px;top:" + cy +
        "px;--b-c:rgb(" + col + ");--b-dx:" + (Math.cos(ang) * dist).toFixed(0) + "px;--b-dy:" +
        (Math.sin(ang) * dist).toFixed(0) + "px;--b-t:" + (0.7 + Math.random() * 0.4).toFixed(2) +
        "s;--b-rot:" + ((Math.random() * 2 - 1) * 360).toFixed(0) + "deg;--b-sw:" + ((Math.random() < 0.5 ? -1 : 1) * (8 + Math.random() * 12)).toFixed(1) +
        "px;--b-sp:" + (0.7 + Math.random() * 0.6).toFixed(2) + "s;--b-fy:" + (120 + Math.random() * 90).toFixed(0) + "px;--b-f:" + (2.2 + Math.random() * 1).toFixed(2) +
        "s;--b-s:" + (0.7 + Math.random() * 0.3).toFixed(2) + '"><i><i></i></i></i>';
    }
    var tx = Math.min(Math.max(cx + nx * 120, 90), vw - 90);
    var ty = Math.min(Math.max(cy + ny * 120, 110), vh - 60);
    if (n > 5) {
      html += '<b class="goal-pop" style="left:' + tx + "px;top:" + ty + "px;font-size:" + Math.round(28 * k) +
        'px">WOW!<small>+' + n + "</small></b>";
    } else {
      html += '<b class="goal-pop plus" style="left:' + tx + "px;top:" + ty + "px;font-size:" + Math.round(24 + 6 * k) +
        'px">+' + n + "</b>";
    }
    fx.innerHTML = html;
    document.body.appendChild(fx);
    setTimeout(function () { if (fx.parentNode) fx.parentNode.removeChild(fx); }, 3500); // after the last confetti fades
    if (side === "top" && header) flashClass(header, "goal-hit", 750, rgb);
    var main = document.getElementById("main");
    if (n > 5 && main) {
      main.style.setProperty("--shake", ((k - 1) * 3).toFixed(1) + "px");
      flashClass(main, "goal-shake", 420);
    }

    score += n;
    if (!scoreEl) {
      scoreEl = document.createElement("div");
      scoreEl.className = "spore-score";
      scoreEl.setAttribute("aria-hidden", "true");
      scoreEl.innerHTML = "Spores scored: <b>0</b>";
      document.body.appendChild(scoreEl);
      void scoreEl.offsetWidth;
      scoreEl.classList.add("on");
    }
    var b = scoreEl.querySelector("b");
    b.textContent = score;
    scoreEl.classList.remove("bump"); void scoreEl.offsetWidth; scoreEl.classList.add("bump");
  }

  /* Fuse: rings, a wide spark burst and a count of how many spores joined */
  function fuseFx(x, y, count, rgb) {
    var c = "rgb(" + rgb + ")";
    var b = document.createElement("div");
    b.className = "shroom-burst fuse";
    b.style.transform = "translate(" + x + "px," + y + "px)";
    b.style.setProperty("--sb-c", c);
    var html = '<span class="sb-ring"></span><span class="sb-ring wide"></span>';
    var sparks = Math.min(44, 12 + count * 3);
    for (var i = 0; i < sparks; i++) {
      var ang = (i / sparks) * Math.PI * 2 + (Math.random() - 0.5) * 0.4;
      var dist = 50 + Math.random() * (50 + count * 6);
      var size = (4 + Math.random() * 5).toFixed(1);
      var col = "rgb(" + PALETTE[(Math.random() * PALETTE.length) | 0] + ")";
      html += '<i class="sb-spore" style="background:' + col + ";box-shadow:0 0 10px " + col + ";--sb-dx:" +
        (Math.cos(ang) * dist).toFixed(0) + "px;--sb-dy:" + (Math.sin(ang) * dist).toFixed(0) + "px;--sb-t:" +
        (0.6 + Math.random() * 0.5).toFixed(2) + "s;width:" + size + "px;height:" + size + "px;margin:-" +
        (size / 2) + "px 0 0 -" + (size / 2) + 'px"></i>';
    }
    if (count > 1) html += '<b class="fuse-pop">×' + count + "</b>";
    b.innerHTML = html;
    document.body.appendChild(b);
    setTimeout(function () { if (b.parentNode) b.parentNode.removeChild(b); }, 1300);
  }

  /* Dust: a small puff along the bottom edge under each spore that kicks up */
  function dustFx(xs, y, rgb) {
    var b = document.createElement("div");
    b.className = "shroom-burst dust";
    b.style.transform = "translate(0," + y + "px)";
    b.style.setProperty("--sb-c", "rgb(" + rgb + ")");
    // Up to 3 puffs per spore, and no more than about 70 in all
    var per = Math.max(1, Math.min(3, Math.floor(70 / xs.length)));
    var step = Math.max(1, xs.length / 70), html = "";
    for (var j = 0; j < xs.length; j += step) {
      var x = xs[Math.floor(j)];
      for (var i = 0; i < per; i++) {
        var ang = -Math.PI / 2 + (Math.random() - 0.5) * 1.3;
        var dist = 20 + Math.random() * 50;
        var size = (5 + Math.random() * 9).toFixed(1);
        html += '<i class="sb-spore" style="left:' + x.toFixed(0) + "px;--sb-dx:" + (Math.cos(ang) * dist).toFixed(0) + "px;--sb-dy:" +
          (Math.sin(ang) * dist).toFixed(0) + "px;--sb-t:" + (0.6 + Math.random() * 0.5).toFixed(2) +
          "s;width:" + size + "px;height:" + size + "px;margin:-" + (size / 2) + "px 0 0 -" + (size / 2) + 'px"></i>';
      }
    }
    b.innerHTML = html;
    document.body.appendChild(b);
    setTimeout(function () { if (b.parentNode) b.parentNode.removeChild(b); }, 1500);
  }

  function flashClass(el, cls, ms, rgb) {
    if (rgb) el.style.setProperty("--g-c", "rgb(" + rgb + ")");
    el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls);
    clearTimeout(el["_t" + cls]);
    el["_t" + cls] = setTimeout(function () { el.classList.remove(cls); }, ms);
  }

  /* Any click (except finishing a text selection) pushes the spores, with a ring and a puff */
  if (!reduceMotion) {
    var live = [];
    var suppressClick = false;

    /* Drag on blank space to draw a box; on release the spores inside are fused.
       Drags that start on text, links or media are left alone, so text selection still works. */
    var NOT_BLANK = "a,button,input,textarea,select,label,summary,video,img,iframe,svg,[contenteditable]," +
      "p,h1,h2,h3,h4,h5,h6,li,dt,dd,figcaption,blockquote,code,pre,span,b,strong,em,small,.tag";
    var start = null, box = null, down = null;
    var BOX_HOLD_MS = 150, BOX_MIN = 16;
    // Remember where every press started, so a click can tell a plain click from a drag
    document.addEventListener("mousedown", function (e) { down = { x: e.clientX, y: e.clientY }; }, true);
    function rectOf(a, e) {
      return { l: Math.min(a.x, e.clientX), t: Math.min(a.y, e.clientY),
               r: Math.max(a.x, e.clientX), b: Math.max(a.y, e.clientY) };
    }
    document.addEventListener("mousedown", function (e) {
      if (!game || e.button !== 0 || (e.target.closest && e.target.closest(NOT_BLANK))) return;
      e.preventDefault(); // blank space: a drag here draws a box instead of selecting text
      var sel = window.getSelection && window.getSelection();
      if (sel && sel.removeAllRanges) sel.removeAllRanges(); // what a click on blank space normally does
      start = { x: e.clientX, y: e.clientY, t: Date.now() };
      lastPlay = Date.now();
    });
    window.addEventListener("mousemove", function (e) {
      if (!start) return;
      var dx = e.clientX - start.x, dy = e.clientY - start.y;
      if (!box && dx * dx + dy * dy < 16) return;
      if (!box) { box = document.createElement("div"); box.className = "spore-box"; document.body.appendChild(box); }
      var R = rectOf(start, e);
      box.style.left = R.l + "px"; box.style.top = R.t + "px";
      box.style.width = (R.r - R.l) + "px"; box.style.height = (R.b - R.t) + "px";
      // Opacity follows the box's smaller side: thin or tiny boxes (the kind a quick
      // click while moving leaves behind) are nearly invisible, big ones show at once.
      var side = Math.min(R.r - R.l, R.b - R.t);
      var k = Math.max(0, Math.min(1, (side - 10) / 50));
      var op = 0.05 + 0.95 * k * k * (3 - 2 * k);
      box.style.opacity = op.toFixed(3);
      game.preview(op > 0.35 ? R : null);
    });
    window.addEventListener("mouseup", function (e) {
      if (!start) return;
      var R = rectOf(start, e), b = box, held = Date.now() - start.t;
      start = null; box = null; game.preview(null);
      if (!b) return; // the mouse barely moved: the click handler pulses
      var deliberate = held >= BOX_HOLD_MS && Math.min(R.r - R.l, R.b - R.t) >= BOX_MIN;
      if (!deliberate) {
        // A quick press while moving: drop the faint box and let the click handler pulse
        if (b.parentNode) b.parentNode.removeChild(b);
        return;
      }
      suppressClick = true;
      setTimeout(function () { suppressClick = false; }, 0);
      var count = game.gather(R);
      if (count) dragHintsDone = true; // they've found the box mechanic; no more drag hints
      if (count) {
        b.style.opacity = "";
        void b.offsetWidth;
        b.classList.add("collapse");
      } else {
        b.style.transition = "opacity 0.3s";
        void b.offsetWidth;
        b.style.opacity = "0";
      }
      setTimeout(function () { if (b.parentNode) b.parentNode.removeChild(b); }, 450);
    });

    document.addEventListener("click", function (e) {
      if (e.button !== 0) return;
      if (suppressClick) { suppressClick = false; return; }
      if (e.target.closest && e.target.closest("input,textarea,select")) return;
      // A press that moved and selected text was a text selection, not a click
      var moved = down && Math.abs(e.clientX - down.x) + Math.abs(e.clientY - down.y) > 6;
      var sel = window.getSelection && window.getSelection();
      if (moved && sel && !sel.isCollapsed && String(sel).length) return;
      lastPlay = Date.now();
      pulse(e.clientX, e.clientY);
    });

    /* Every few seconds a burst goes off at the cursor on its own, as a hint that
       clicking does something. With no cursor on the page (touch screens, or the
       mouse is outside the window) it picks a random spot. Hints pause while
       someone is actually playing. */
    var lastPlay = 0, cursor = null;
    var HINT_QUIET_MS = 7000; // no hints for this long after any click or drag
    window.addEventListener("mousemove", function (e) { cursor = { x: e.clientX, y: e.clientY }; }, { passive: true });
    document.addEventListener("mouseout", function (e) { if (!e.relatedTarget) cursor = null; });
    function hintLater(first) {
      setTimeout(function () {
        if (!document.hidden && !start && Date.now() - lastPlay > HINT_QUIET_MS) {
          var x, y;
          var spot = cursor || (game && game.hintSpot());
          if (spot) { x = spot.x; y = spot.y; }
          else {
            var top = header ? header.getBoundingClientRect().height : 0;
            x = window.innerWidth * (0.08 + Math.random() * 0.84);
            y = top + 40 + Math.random() * Math.max(40, window.innerHeight - top - 80);
          }
          pulse(x, y, true);
        }
        hintLater(false);
      }, first ? 1500 + Math.random() * 1500 : 2000 + Math.random() * 2000);
    }
    hintLater(true);

    /* Drag hint: a little while after the click hints start, a pretend cursor draws a
       box over a few spores in open space and fuses them. It runs on its own timer,
       not the click hints' quiet period, and stops for good once the visitor fuses
       spores with a box of their own. Mouse users only, since touch can't draw boxes. */
    var dragHintsDone = !(window.matchMedia && window.matchMedia("(pointer: fine)").matches);
    var DRAG_QUIET_MS = 20000; // no drag hint for this long after any click or drag
    var BUSY = NOT_BLANK + ",.site-header,.screen,.game-card,.mini-card,.lab-box,.work-card,.cta,.facts," +
      ".feature-list,.skill-box,.t-item,.resume-card,.gallery,.monogram,.about-mark,.hero-mark";
    function isOpen(x, y) {
      var el = document.elementFromPoint(x, y);
      return !!el && !(el.closest && el.closest(BUSY));
    }
    function dragHintLater(ms) {
      setTimeout(function () {
        if (dragHintsDone || !game) return;
        var quiet = DRAG_QUIET_MS - (Date.now() - lastPlay);
        if (quiet > 0) { dragHintLater(quiet + 500); return; }
        if (document.hidden || start) { dragHintLater(3000); return; }
        var R = game.findCluster(isOpen);
        if (!R) { dragHintLater(1500); return; }
        playDragHint(R, function () { dragHintLater(5000 + Math.random() * 1500); }); // a new one starts about every 7 s
      }, ms);
    }
    function playDragHint(R, done) {
      var b = document.createElement("div"); b.className = "spore-box";
      var dot = document.createElement("span"); dot.className = "hint-cursor";
      document.body.appendChild(b); document.body.appendChild(dot);
      var t0 = 0, DUR = 750, began = Date.now();
      function cleanUp(delay) {
        setTimeout(function () {
          if (b.parentNode) b.parentNode.removeChild(b);
          if (dot.parentNode) dot.parentNode.removeChild(dot);
        }, delay);
      }
      function step(now) {
        if (start || dragHintsDone || lastPlay > began) { cleanUp(0); game.preview(null); done(); return; } // the visitor took over
        if (!t0) t0 = now;
        var k = Math.min(1, (now - t0) / DUR);
        var e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
        var x = R.l + (R.r - R.l) * e, y = R.t + (R.b - R.t) * e;
        b.style.left = R.l + "px"; b.style.top = R.t + "px";
        b.style.width = (x - R.l) + "px"; b.style.height = (y - R.t) + "px";
        dot.style.left = x + "px"; dot.style.top = y + "px";
        game.preview({ l: R.l, t: R.t, r: x, b: y });
        if (k < 1) { requestAnimationFrame(step); return; }
        setTimeout(function () {
          if (start || lastPlay > began) { cleanUp(0); game.preview(null); done(); return; }
          game.preview(null);
          var count = game.gather(R, true);
          b.classList.add(count ? "collapse" : "fizzle");
          dot.classList.add("out");
          cleanUp(450);
          done();
        }, 200);
      }
      requestAnimationFrame(step);
    }
    dragHintLater(7000);

    // Ring, spore puff and a push on the background spores
    function pulse(x, y, hint) {
      var c = "rgb(" + PALETTE[(Math.random() * 4) | 0] + ")";
      var b = document.createElement("div");
      b.className = "shroom-burst";
      b.style.transform = "translate(" + x + "px," + y + "px)";
      b.style.setProperty("--sb-c", c);
      var html = '<span class="sb-ring"></span>';
      var n = 9 + ((Math.random() * 4) | 0);
      for (var i = 0; i < n; i++) {
        var ang = (i / n) * Math.PI * 2 + (Math.random() - 0.5) * 0.5;
        var dist = 30 + Math.random() * 40;
        var size = (4 + Math.random() * 4).toFixed(1);
        html += '<i class="sb-spore" style="--sb-dx:' + (Math.cos(ang) * dist).toFixed(0) + "px;--sb-dy:" +
          (Math.sin(ang) * dist).toFixed(0) + "px;--sb-t:" + (0.55 + Math.random() * 0.45).toFixed(2) +
          "s;width:" + size + "px;height:" + size + "px;margin:-" + (size / 2) + 'px 0 0 -' + (size / 2) + 'px"></i>';
      }
      b.innerHTML = html;
      document.body.appendChild(b);
      live.push(b);
      if (live.length > 8) { var old = live.shift(); if (old.parentNode) old.parentNode.removeChild(old); }
      setTimeout(function () {
        if (b.parentNode) b.parentNode.removeChild(b);
        var k = live.indexOf(b); if (k > -1) live.splice(k, 1);
      }, 1200);
      if (game) game.push(x, y, hint);
    }
  }

  /* Footer year */
  var y = document.getElementById("year");
  if (y) y.textContent = new Date().getFullYear();
})();
