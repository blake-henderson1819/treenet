// Paperback-style page flipper for the treenet logbook. Dependency-free: CSS 3D transforms + Web Animations.
// One entry per page. Phones show one page; wide screens show a two-page spread.
(function () {
  "use strict";
  var PI = Math.PI;
  var mqWide = window.matchMedia("(min-width: 900px)");
  var mqReduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  function el(tag, cls, txt) { var n = document.createElement(tag); if (cls) n.className = cls; if (txt != null) n.textContent = txt; return n; }
  function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }
  function ease(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function tf(a) { return "rotateY(" + a + "deg) skewY(" + (Math.sin(a * PI / 180) * 1.4) + "deg)"; }
  function shadeAt(a) { return 0.55 * Math.abs(Math.sin(a * PI / 180)); }

  window.TreenetBook = function (o) {
    var stage = o.stage, view = o.view, prevB = o.prev, nextB = o.next, pagerV = o.pagerVisual, pagerS = o.pagerSr;
    var entries = [], tail = "loading", f = 0, spread = mqWide.matches, animating = false, deferred = [];
    var scrollers = [], pages = [], leaves = [], cast = null, L = 0, cache = new Map(), drag = null;

    // ---------- pages
    function entryPage(e) {
      var key = e.id; if (cache.has(key)) return cache.get(key);
      var art = el("article", "page"), inner = el("div", "page__inner"); inner.tabIndex = 0;
      var head = el("header", "page__head");
      var t = el("time", "page__date", o.fmt(e.createdAt)); t.dateTime = new Date(e.createdAt).toLocaleDateString("en-CA");
      head.append(el("h3", "page__name", e.name || "Anonymous climber"), t); inner.append(head);
      if (e.message) inner.append(el("p", "page__msg", e.message));
      if (e.photoUrl) {
        var fig = el("figure", "page__photo"), img = document.createElement("img");
        img.loading = "lazy"; img.decoding = "async"; img.alt = "Photo left by " + (e.name || "a climber"); img.src = e.photoUrl;
        fig.append(img); inner.append(fig);
      }
      art.append(inner, el("div", "page__folio"));
      watchScroll(inner); cache.set(key, art); return art;
    }
    // fade the bottom edge of a page when there is more to scroll to
    function fade(inner) { inner.classList.toggle("is-scrollable", inner.scrollHeight - inner.scrollTop - inner.clientHeight > 6); }
    function watchScroll(inner) {
      inner.addEventListener("scroll", function () { fade(inner); }, { passive: true });
      inner.addEventListener("load", function () { fade(inner); }, true);
      scrollers.push(inner);
    }
    function fadeAll() { scrollers.forEach(fade); }
    function tailPage() {
      var art = el("article", "page page--tail"), inner = el("div", "page__inner page__inner--tail"); inner.tabIndex = 0;
      var add = function (txt, cls) { var p = el("p", cls || "", txt); inner.append(p); return p; };
      if (tail === "error") {
        add("Couldn't turn the page.", "tail__title"); add("The connection dropped.");
        var b = el("button", "link", "Try again"); b.type = "button"; b.addEventListener("click", function () { o.onRetry(); }); inner.append(b);
      } else if (tail === "empty") {
        add("The first page is blank.", "tail__title"); add("Be the first to sign.");
      } else if (tail === "off") {
        add("The logbook isn't connected yet.", "tail__title"); add("Check back soon.");
      } else if (tail === "end") {
        add("That's the last page.", "tail__title"); add("Add yours with the form above.");
      } else {
        add(tail === "loading" ? "Opening the logbook…" : "Turning to older pages…", "tail__title");
        var d = el("span", "dots"); d.setAttribute("aria-hidden", "true"); d.append(el("i"), el("i"), el("i")); inner.append(d);
      }
      art.append(inner); return art;
    }
    var maxF = function () { var P = entries.length + 1; return spread ? Math.floor((P - 1) / 2) : P - 1; };
    var moreAhead = function () { return tail === "more" || tail === "loading" || tail === "error"; };

    // ---------- build the leaves
    function face(cls) { var d = el("div", "face " + cls); return d; }
    function build() {
      view.textContent = ""; leaves = []; cast = null;
      pages = entries.map(entryPage); pages.push(tailPage());
      var P = pages.length, N = entries.length;
      pages.forEach(function (p, i) {
        p.setAttribute("aria-label", i < N ? "Page " + (i + 1) + " of " + N + (moreAhead() ? "+" : "") : "End of the logbook");
        var fo = p.querySelector(".page__folio"); if (fo) fo.textContent = String(i + 1);
      });
      f = clamp(f, 0, maxF());
      view.classList.toggle("is-spread", spread); stage.classList.toggle("is-spread", spread);
      if (spread) { var base = el("div", "base face"); base.append(pages[0]); base.append(el("div", "shade")); view.append(base); }
      var stack = el("div", "leaves"); view.append(stack);
      cast = el("div", "cast"); stack.append(cast);
      L = spread ? Math.ceil((P - 1) / 2) : P;
      for (var i = 0; i < L; i++) {
        var lf = el("div", "leaf"), fr = face("face--front"), bk = face("face--back");
        var fp = spread ? pages[2 * i + 1] : pages[i], bp = spread ? pages[2 * i + 2] : null;
        if (fp) fr.append(fp); if (bp) bk.append(bp);
        fr.append(el("div", "shade")); bk.append(el("div", "shade"));
        lf.append(fr, bk); stack.append(lf); leaves.push(lf);
      }
      applyState();
    }
    function applyState() {
      leaves.forEach(function (lf, i) {
        var fl = i < f;
        lf.classList.toggle("is-flipped", fl); lf.classList.toggle("is-top", !fl && i === f);
        lf.style.zIndex = fl ? String(i + 1) : String(L + (L - i) + 1); lf.style.transform = "";
        lf.querySelectorAll(".shade").forEach(function (s) { s.style.opacity = ""; });
      });
      if (cast) { cast.style.opacity = ""; }
      var vis = spread ? [2 * f, 2 * f + 1] : [f];
      pages.forEach(function (p, i) {
        var on = vis.indexOf(i) >= 0;
        if (on) { p.removeAttribute("inert"); p.removeAttribute("aria-hidden"); } else { p.setAttribute("inert", ""); p.setAttribute("aria-hidden", "true"); }
      });
      ui(f); fadeAll();
      var v = spread ? 2 * f + 1 : f;
      if (tail === "more" && v >= entries.length - 3) o.onNeedMore();
    }
    function ui(ff) {
      var N = entries.length, plus = moreAhead() ? "+" : "";
      prevB.setAttribute("aria-disabled", String(ff <= 0)); nextB.setAttribute("aria-disabled", String(ff >= maxF()));
      if (!N) { pagerV.textContent = ""; pagerS.textContent = ""; return; }
      var first = spread ? 2 * ff : ff, last = spread ? 2 * ff + 1 : ff;
      var a = Math.min(first, N - 1) + 1, b = Math.min(last, N - 1) + 1;
      pagerV.textContent = (b > a ? a + "–" + b : a) + " / " + N + plus;
      pagerS.textContent = (b > a ? "Pages " + a + " to " + b : "Page " + a) + " of " + N + plus;
    }
    function later(fn) { if (animating) deferred.push(fn); else fn(); }
    function done() { animating = false; var q = deferred; deferred = []; q.forEach(function (fn) { fn(); }); }

    // ---------- animation
    function setAngle(lf, a) {
      lf.style.transform = tf(a);
      lf.querySelectorAll(".shade").forEach(function (s) { s.style.opacity = shadeAt(a); });
      if (cast) cast.style.opacity = shadeAt(a) * 0.9;
    }
    function runFlip(lf, a0, a1, dur) {
      var kf = [], sh = [], N = 28;
      for (var k = 0; k <= N; k++) { var t = k / N, a = a0 + (a1 - a0) * ease(t); kf.push({ transform: tf(a), offset: t }); sh.push({ opacity: shadeAt(a), offset: t }); }
      var opt = { duration: dur, fill: "forwards" };
      var anims = [lf.animate(kf, opt)];
      lf.querySelectorAll(".shade").forEach(function (s) { anims.push(s.animate(sh, opt)); });
      if (cast) anims.push(cast.animate(sh.map(function (x) { return { opacity: x.opacity * 0.9, offset: x.offset }; }), opt));
      stage.__anims = anims;
      return anims[0].finished.then(function () { return anims; });
    }
    function settle(nf, anims) {
      f = nf; applyState();
      (anims || []).forEach(function (a) { try { a.cancel(); } catch (e) {} });
      stage.__anims = null; done();
    }
    function turn(dir) {
      if (animating) return false;
      var nf = f + dir; if (nf < 0 || nf > maxF()) return false;
      animating = true; var lf = leaves[dir > 0 ? f : f - 1]; lf.style.zIndex = "9999"; if (cast) cast.style.zIndex = "9998";
      ui(nf);
      if (mqReduce.matches) {
        f = nf; applyState(); stage.animate([{ opacity: 0.25 }, { opacity: 1 }], { duration: 220 }); done(); return true;
      }
      if (dir < 0) lf.classList.remove("is-flipped");
      runFlip(lf, dir > 0 ? 0 : -180, dir > 0 ? -180 : 0, 850).then(function (an) { settle(nf, an); });
      return true;
    }
    function jump(nf) { f = clamp(nf, 0, maxF()); applyState(); }
    function goTo(targetF) {
      targetF = clamp(targetF, 0, maxF());
      later(function () {
        if (targetF === f) return;
        if (Math.abs(targetF - f) > 1) jump(targetF + (targetF > f ? -1 : 1));
        turn(targetF > f ? 1 : -1);
      });
    }

    // ---------- gestures
    function interactive(t) { return t && t.closest && t.closest("button,a,input,textarea,select,label"); }
    function range() { return view.getBoundingClientRect().width * (spread ? 0.6 : 0.85); }
    stage.addEventListener("pointerdown", function (e) {
      if (animating || (e.pointerType === "mouse" && e.button !== 0) || interactive(e.target)) return;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), mode: null, lx: e.clientX, lt: performance.now(), v: 0 };
    });
    stage.addEventListener("pointermove", function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      var dx = e.clientX - drag.x, dy = e.clientY - drag.y, now = performance.now();
      if (now - drag.lt > 0) { drag.v = (e.clientX - drag.lx) / (now - drag.lt); drag.lx = e.clientX; drag.lt = now; }
      if (!drag.mode) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        if (Math.abs(dx) > Math.abs(dy) * 1.2) {
          var dir = dx < 0 ? 1 : -1, ok = dir > 0 ? f < maxF() : f > 0;
          if (!ok) { drag.mode = "none"; return; }
          drag.mode = mqReduce.matches ? "swipe" : "drag"; drag.dir = dir;
          if (drag.mode === "drag") {
            try { stage.setPointerCapture(e.pointerId); } catch (x) {}
            animating = true; drag.lf = leaves[dir > 0 ? f : f - 1]; drag.lf.style.zIndex = "9999"; if (cast) cast.style.zIndex = "9998";
            setAngle(drag.lf, dir > 0 ? 0 : -180); if (dir < 0) drag.lf.classList.remove("is-flipped");
            stage.classList.add("is-dragging"); var s = window.getSelection && window.getSelection(); if (s) s.removeAllRanges();
          }
        } else { drag.mode = "none"; return; }
      }
      if (drag.mode === "drag") {
        var p = clamp((drag.dir > 0 ? -dx : dx) / range(), 0, 1); drag.p = p;
        drag.a = drag.dir > 0 ? -180 * p : -180 * (1 - p); setAngle(drag.lf, drag.a); e.preventDefault();
      }
    });
    function endDrag(e, cancelled) {
      if (!drag || e.pointerId !== drag.id) return;
      var d = drag; drag = null; stage.classList.remove("is-dragging");
      var dx = e.clientX - d.x;
      if (d.mode === "drag") {
        var p = d.p || 0, dir = d.dir, flick = (dir > 0 ? -d.v : d.v) > 0.45 && p > 0.05;
        var commit = !cancelled && (p > 0.4 || flick), target = commit ? (dir > 0 ? -180 : 0) : (dir > 0 ? 0 : -180);
        var nf = commit ? f + dir : f, cur = d.a == null ? (dir > 0 ? 0 : -180) : d.a;
        ui(nf);
        runFlip(d.lf, cur, target, Math.max(140, 700 * Math.abs(target - cur) / 180)).then(function (an) {
          if (!commit && dir < 0) d.lf.classList.add("is-flipped");
          settle(nf, an);
        });
      } else if (d.mode === "swipe") {
        if (Math.abs(dx) > 40) turn(dx < 0 ? 1 : -1);
      } else if (!d.mode && !cancelled && performance.now() - d.t < 600) {
        var r = view.getBoundingClientRect(), x = (e.clientX - r.left) / r.width;
        if (x > 0.75 && x <= 1.02) turn(1); else if (x < 0.25 && x >= -0.02) turn(-1);
      }
    }
    stage.addEventListener("pointerup", function (e) { endDrag(e, false); });
    stage.addEventListener("pointercancel", function (e) { endDrag(e, true); });
    stage.addEventListener("dragstart", function (e) { e.preventDefault(); });

    prevB.addEventListener("click", function () { turn(-1); });
    nextB.addEventListener("click", function () { turn(1); });
    var inView = true;
    if ("IntersectionObserver" in window) new IntersectionObserver(function (en) { inView = en[0].isIntersecting; }, { threshold: 0.2 }).observe(stage);
    document.addEventListener("keydown", function (e) {
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || !inView) return;
      var t = e.target; if (t && t.closest && t.closest("input,textarea,select,[contenteditable]")) return;
      if (e.key === "ArrowRight") { turn(1); e.preventDefault(); } else if (e.key === "ArrowLeft") { turn(-1); e.preventDefault(); }
    });
    if ("ResizeObserver" in window) new ResizeObserver(function (en) { view.style.setProperty("--ph", en[0].contentRect.height + "px"); fadeAll(); }).observe(view);
    var onMode = function () {
      later(function () { var w = mqWide.matches; if (w === spread) return; f = w ? Math.floor(f / 2) : f * 2; spread = w; build(); });
    };
    if (mqWide.addEventListener) mqWide.addEventListener("change", onMode); else mqWide.addListener(onMode);

    // ---------- public API
    build();
    return {
      setTail: function (s) { later(function () { tail = s; build(); }); },
      append: function (list, t) { later(function () { entries = entries.concat(list); tail = t; build(); }); },
      prepend: function (e) {
        later(function () {
          var wasSpread = spread, oldF = f;
          entries.unshift(e); if (tail === "empty") tail = "end";
          f = spread ? Math.floor((2 * oldF + 1) / 2) : oldF + 1; if (wasSpread && oldF === 0) f = 0;
          if (f > 1) f = 1;
          build();
          if (f > 0) setTimeout(function () { goTo(0); }, 450);
        });
      },
      goTo: goTo, turn: turn, state: function () { return { f: f, spread: spread, animating: animating, n: entries.length, tail: tail }; }
    };
  };
})();
