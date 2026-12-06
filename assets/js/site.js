/* Maverick Mushrooms Studio — small site behaviours. No dependencies. */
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

  /* Glowing spores drifting in the background */
  var canvas = document.getElementById("spores");
  if (canvas && !reduceMotion && canvas.getContext) {
    var ctx = canvas.getContext("2d");
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var W = 0, H = 0, spores = [], running = true;
    var colors = ["124,242,201", "85,196,163", "255,194,122", "220,208,226"];
    function resize() {
      W = window.innerWidth; H = window.innerHeight;
      canvas.width = W * dpr; canvas.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      var count = Math.round(Math.min(46, (W * H) / 32000));
      spores = [];
      for (var i = 0; i < count; i++) spores.push(make(true));
    }
    function make(anywhere) {
      return {
        x: Math.random() * W,
        y: anywhere ? Math.random() * H : H + 10,
        r: 0.8 + Math.random() * 2.2,
        vy: 0.12 + Math.random() * 0.35,
        sway: Math.random() * Math.PI * 2,
        swaySpeed: 0.004 + Math.random() * 0.01,
        a: 0.25 + Math.random() * 0.55,
        c: colors[(Math.random() * colors.length) | 0]
      };
    }
    function frame() {
      if (!running) return;
      ctx.clearRect(0, 0, W, H);
      for (var i = 0; i < spores.length; i++) {
        var s = spores[i];
        s.y -= s.vy; s.sway += s.swaySpeed;
        var x = s.x + Math.sin(s.sway) * 14;
        if (s.y < -12) spores[i] = s = make(false);
        var g = ctx.createRadialGradient(x, s.y, 0, x, s.y, s.r * 5);
        g.addColorStop(0, "rgba(" + s.c + "," + s.a + ")");
        g.addColorStop(1, "rgba(" + s.c + ",0)");
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(x, s.y, s.r * 5, 0, Math.PI * 2); ctx.fill();
      }
      requestAnimationFrame(frame);
    }
    resize();
    window.addEventListener("resize", resize);
    document.addEventListener("visibilitychange", function () {
      running = !document.hidden;
      if (running) requestAnimationFrame(frame);
    });
    requestAnimationFrame(frame);
  }

  /* Footer year */
  var y = document.getElementById("year");
  if (y) y.textContent = new Date().getFullYear();
})();
