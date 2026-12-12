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
      watchScroll(inner);
      var im = inner.querySelector("img");
      if (im) { im.loading = "eager"; im.addEventListener("load", function () { scheduleFit(); }); }
      cache.set(key, art); return art;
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
    // ---------- fit: shrink the text until the whole page (photo included) is visible
    var MIN_PX = 10, fitQueued = false;
    function scheduleFit() { if (fitQueued) return; fitQueued = true; requestAnimationFrame(function () { fitQueued = false; fitAll(); }); }
    function setScale(p, s) {
      var n = p.querySelector(".page__name"), d = p.querySelector(".page__date"), m = p.querySelector(".page__msg"), h = p.querySelector(".page__head");
      if (n) n.style.fontSize = (1.45 * s) + "rem";
      if (d) d.style.fontSize = Math.max(0.95 * s, 0.7) + "rem";
      if (m) { var px = Math.max(MIN_PX, 17.92 * s); m.style.fontSize = px + "px"; m.style.lineHeight = (1.45 + 0.25 * s).toFixed(3); }
      if (h) { h.style.paddingBottom = (0.55 * Math.max(s, 0.6)) + "rem"; h.style.marginBottom = (0.9 * Math.max(s, 0.5)) + "rem"; }
    }
    function fitPage(p) {
      var inner = p.querySelector(".page__inner");
      if (!inner || p.classList.contains("page--tail")) return;
      var img = inner.querySelector("img"), fig = inner.querySelector(".page__photo");
      inner.classList.remove("is-nofit"); inner.style.overflowY = "hidden";
      if (fig) { fig.style.flex = ""; fig.style.minHeight = ""; fig.style.height = ""; }
      setScale(p, 1);
      var H = inner.clientHeight; if (H < 20) return;
      var over = function () { return inner.scrollHeight - inner.clientHeight > 1; };
      if (!fig || !img) {
        // text only: shrink until it fits, down to the minimum, then allow scrolling
        var s0 = 1;
        while (over() && 17.92 * (s0 - 0.05) >= MIN_PX - 0.01) { s0 -= 0.05; setScale(p, s0); }
        if (over() && 17.92 * s0 > MIN_PX) setScale(p, MIN_PX / 17.92);
      } else {
        var fw = fig.clientWidth, cs = getComputedStyle(img);
        var bw = parseFloat(cs.borderLeftWidth) + parseFloat(cs.borderRightWidth), bh = parseFloat(cs.borderTopWidth) + parseFloat(cs.borderBottomWidth);
        var nat = img.naturalWidth ? (Math.min(fw, img.naturalWidth + bw) - bw) * img.naturalHeight / img.naturalWidth + bh : 0;
        var fm = getComputedStyle(fig), fmar = parseFloat(fm.marginTop) + parseFloat(fm.marginBottom);
        // space left for the photo at the current text size
        var room = function () {
          fig.style.flex = "0 0 auto"; fig.style.height = "0px"; fig.style.minHeight = "0px";
          var used = parseFloat(getComputedStyle(inner).paddingBottom) || 0;
          for (var k = 0; k < inner.children.length; k++) { var ch = inner.children[k]; if (ch !== fig) used += ch.getBoundingClientRect().height; }
          fig.style.height = "";
          return H - used - fmar;
        };
        var target = nat ? Math.min(nat, Math.max(150, H * 0.42)) : Math.max(150, H * 0.42);
        var s = 1, ok = false;
        for (; 17.92 * s >= MIN_PX - 0.01; s -= 0.025) { setScale(p, s); if (room() >= target - 1) { ok = true; break; } }
        if (!ok) {
          setScale(p, MIN_PX / 17.92);
          // extreme: even minimum text leaves too little room; accept whatever room is left, down to a small floor
        }
        var r = room();
        fig.style.flex = "1 1 auto"; fig.style.minHeight = Math.round(Math.min(nat || 1e9, Math.max(60, H * 0.2))) + "px";
        if (nat && r > nat) { fig.style.flex = "0 0 auto"; fig.style.height = Math.round(nat) + "px"; }
      }
      inner.style.overflowY = "";
      if (over()) inner.classList.add("is-nofit");
      inner.scrollTop = 0; fade(inner);
    }
    function fitAll() { pages.forEach(fitPage); }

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
      applyState(); fitAll();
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
      ui(f); fadeAll(); syncScrub(f);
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
    // ---------- scrubber
    var scrub = o.scrub, scrubTip = o.scrubTip, scrubWrap = o.scrubWrap, scrubbing = false, scrubPage = 0;
    function label(pg) {
      var N = entries.length, e = entries[pg];
      if (!e) return "End of the logbook · after page " + N;
      return "Page " + (pg + 1) + " / " + N + (moreAhead() ? "+" : "") + " · " + (e.name || "Anonymous climber") + " · " + o.fmt(e.createdAt);
    }
    function syncScrub(ff) {
      if (!scrub) return;
      var N = entries.length;
      scrubWrap.hidden = N < 2;
      scrub.max = String(N);
      scrub.disabled = N < 1;
      if (scrubbing) return;
      var pg = Math.min(spread ? 2 * ff : ff, N);
      scrub.value = String(pg);
      scrub.setAttribute("aria-valuetext", label(pg));
    }
    function placeTip() {
      if (!scrubTip) return;
      var w = scrub.clientWidth, th = 30, v = +scrub.value, mx = +scrub.max || 1;
      var x = th / 2 + (w - th) * (v / mx);
      scrubTip.style.left = clamp(x, scrubTip.offsetWidth / 2, w - scrubTip.offsetWidth / 2) + "px";
    }
    function scrubPreview() {
      scrubPage = +scrub.value;
      scrubTip.textContent = label(scrubPage); scrubTip.hidden = false;
      scrub.setAttribute("aria-valuetext", label(scrubPage));
      placeTip();
      if (tail === "more" && scrubPage >= entries.length - 3) o.onNeedMore();
    }
    function scrubCommit() {
      if (!scrubbing) return;
      scrubbing = false; scrubTip.hidden = true;
      var target = Math.min(scrubPage, entries.length);
      var tf = spread ? Math.floor(target / 2) : target;
      goTo(tf);
      later(function () { syncScrub(f); });
    }
    if (scrub) {
      scrub.addEventListener("pointerdown", function () { scrubbing = true; scrubPage = +scrub.value; scrubPreview(); });
      scrub.addEventListener("input", function () {
        if (document.activeElement === scrub || scrubbing) { scrubbing = true; scrubPreview(); }
      });
      ["pointerup", "pointercancel", "change"].forEach(function (ev) { scrub.addEventListener(ev, function () { setTimeout(scrubCommit, 0); }); });
      scrub.addEventListener("blur", function () { setTimeout(scrubCommit, 0); });
      scrub.addEventListener("keydown", function (e) { if (e.key === "Enter") scrubCommit(); });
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
    if ("ResizeObserver" in window) new ResizeObserver(function (en) { view.style.setProperty("--ph", en[0].contentRect.height + "px"); scheduleFit(); }).observe(view);
    var onMode = function () {
      later(function () { var w = mqWide.matches; if (w === spread) return; f = w ? Math.floor(f / 2) : f * 2; spread = w; build(); });
    };
    if (mqWide.addEventListener) mqWide.addEventListener("change", onMode); else mqWide.addListener(onMode);

    // ---------- public API
    build();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(scheduleFit);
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
