/* ==========================================================================
   Page orchestration — CAD renders, smooth scroll, ScrollTrigger choreography,
   BOM ↔ callout linking, floating progress indicator.
   ========================================================================== */
(function () {
  'use strict';
  const $ = (s, c = document) => c.querySelector(s);
  const $$ = (s, c = document) => [...c.querySelectorAll(s)];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const clamp01 = (v) => Math.max(0, Math.min(1, v));

  /* ---------- light / dark toggle ----------
     The head script already chose the starting mode (saved → host flag → device).
     Clicking saves the choice; until then the page follows the device setting live. */
  const rootEl = document.documentElement, themeBtn = $('.theme-toggle');
  const metaTheme = $('meta[name="theme-color"]');
  const savedMode = () => { try { return localStorage.getItem('pks-theme'); } catch (e) { return null; } };
  function setMode(mode, persist) {
    rootEl.dataset.mode = mode;
    if (themeBtn) {
      themeBtn.setAttribute('aria-checked', String(mode === 'dark'));
      themeBtn.title = mode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';
    }
    if (metaTheme) metaTheme.content = mode === 'dark' ? '#0B0F17' : '#F8F9FA';
    if (persist) { try { localStorage.setItem('pks-theme', mode); } catch (e) {} }
    window.dispatchEvent(new CustomEvent('themechange', { detail: mode }));
  }
  setMode(rootEl.dataset.mode === 'dark' ? 'dark' : 'light', false);
  if (themeBtn) themeBtn.addEventListener('click', () => {
    rootEl.classList.add('theme-swap');
    setMode(rootEl.dataset.mode === 'dark' ? 'light' : 'dark', true);
    clearTimeout(setMode.t); setMode.t = setTimeout(() => rootEl.classList.remove('theme-swap'), 650);
  });
  if (window.matchMedia) {
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const follow = () => { if (!savedMode()) setMode(mq.matches ? 'dark' : 'light', false); };
    mq.addEventListener ? mq.addEventListener('change', follow) : mq.addListener(follow);
  }

  /* ---------- cubic-bezier(0.22, 1, 0.36, 1) ---------- */
  function bezier(x1, y1, x2, y2) {
    const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
    const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
    const X = (t) => ((ax * t + bx) * t + cx) * t, Y = (t) => ((ay * t + by) * t + cy) * t, dX = (t) => (3 * ax * t + 2 * bx) * t + cx;
    return (x) => {
      if (x <= 0) return 0; if (x >= 1) return 1;
      let t = x;
      for (let i = 0; i < 8; i++) { const e = X(t) - x; if (Math.abs(e) < 1e-6) return Y(t); const d = dX(t); if (Math.abs(d) < 1e-6) break; t -= e / d; }
      let lo = 0, hi = 1; t = x;
      while (lo < hi - 1e-6) { const v = X(t); if (Math.abs(v - x) < 1e-6) break; v < x ? (lo = t) : (hi = t); t = (lo + hi) / 2; }
      return Y(t);
    };
  }
  const ease = bezier(0.22, 1, 0.36, 1);
  const easeIO = bezier(0.65, 0, 0.35, 1);

  /* ---------- CAD renders (real images from the portfolio PDF) ----------
     Each .render holds its image(s) and callout buttons as static HTML.
     highlight(id): spotlight a part (dims the rest, enlarges its callout).
     setExplode(k): cross-fades base -> alt image (assembled -> exploded / closed -> exposed). */
  const ctrls = new Map();
  $$('.render').forEach((el) => {
    const canvas = $('.render-canvas', el), hs = $$('.hs', el), hasAlt = el.hasAttribute('data-has-alt');
    const c = {
      highlight(id) {
        const h = hs.find((x) => x.dataset.part === id);
        el.classList.toggle('focus', !!h);
        hs.forEach((x) => x.classList.toggle('on', x === h));
        if (h) { canvas.style.setProperty('--hx', h.style.left); canvas.style.setProperty('--hy', h.style.top); }
      },
      setExplode(k) {
        el.style.setProperty('--k', k.toFixed(3));
        if (hasAlt) el.classList.toggle('revealed', k > 0.5);
      }
    };
    c.setExplode(0);
    ctrls.set(el, c);
  });

  /* ---------- staggered turntable phases so views never move in lockstep ---------- */
  $$('.turntable').forEach((t, i) => {
    const dur = parseFloat(getComputedStyle(t).getPropertyValue('--dur')) || 16;
    const delay = -((i * 3.7) % dur);
    t.style.setProperty('--delay', delay + 's');
    const st = t.closest('.stage');
    if (st) { st.style.setProperty('--delay', delay + 's'); st.style.setProperty('--dur', dur + 's'); }
  });

  /* ---------- BOM ↔ hotspot linking ---------- */
  $$('[data-bom]').forEach((el) => {
    const c = ctrls.get(el), list = $(el.dataset.bom);
    if (!list) return;
    const items = $$('[data-part]', list).filter((n) => n.tagName === 'LI');
    const set = (id) => { c.highlight(id); items.forEach((li) => li.classList.toggle('on', li.dataset.part === id)); };
    items.forEach((li) => {
      // hover is mouse-only; touch uses tap-to-toggle (a tap fires both, which used to cancel out)
      li.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') set(li.dataset.part); });
      li.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') set(null); });
      li.addEventListener('click', () => set(li.classList.contains('on') ? null : li.dataset.part));
    });
    $$('.hs', el).forEach((h) => {
      h.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') set(h.dataset.part); });
      h.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') set(null); });
      h.addEventListener('focus', () => set(h.dataset.part));
      h.addEventListener('blur', () => set(null));
      h.addEventListener('click', () => set(h.classList.contains('on') ? null : h.dataset.part));
    });
    // a tap anywhere else clears a touch selection
    document.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'mouse' && !list.contains(e.target) && !el.contains(e.target)) set(null);
    });
  });

  /* ---------- split headings into masked words ---------- */
  function split(el) {
    const walk = (node) => {
      [...node.childNodes].forEach((n) => {
        if (n.nodeType === 3) {
          const frag = document.createDocumentFragment();
          n.textContent.split(/(\s+)/).forEach((part) => {
            if (!part) return;
            if (/^\s+$/.test(part)) { frag.appendChild(document.createTextNode(' ')); return; }
            const w = document.createElement('span'); w.className = 'w';
            const wi = document.createElement('span'); wi.className = 'wi'; wi.textContent = part;
            w.appendChild(wi); frag.appendChild(w);
          });
          n.replaceWith(frag);
        } else if (n.nodeType === 1) walk(n);
      });
    };
    walk(el);
    return $$('.wi', el);
  }

  /* ---------- floating progress indicator ---------- */
  const sections = $$('[data-section]');
  const ticks = $('.progress-ticks'), fillEl = $('.progress-fill'), cur = $('.pc-cur');
  $('.pc-tot').textContent = String(sections.length - 1).padStart(2, '0');
  sections.forEach((s, i) => {
    const li = document.createElement('li');
    li.innerHTML = `<span>${String(i).padStart(2, '0')} · ${s.dataset.section}</span>`;
    li.addEventListener('click', () => scrollToEl(s));
    ticks.appendChild(li);
  });
  const tickEls = [...ticks.children];
  const navLinks = $$('.topnav a');
  let active = -1, lastY = 0;
  function updateProgress() {
    const y = window.scrollY, max = document.documentElement.scrollHeight - innerHeight;
    fillEl.style.transform = `scaleY(${max > 0 ? y / max : 0})`;
    const mid = y + innerHeight * 0.45;
    let idx = 0;
    sections.forEach((s, i) => { if (s.getBoundingClientRect().top + y <= mid) idx = i; });
    if (idx !== active) {
      active = idx;
      tickEls.forEach((t, i) => { t.classList.toggle('on', i === idx); t.classList.toggle('done', i < idx); });
      cur.textContent = String(idx).padStart(2, '0');
      const sid = sections[idx].id || sections[idx].closest('[id]')?.id;
      navLinks.forEach((a) => {
        const href = a.getAttribute('href'), target = href.startsWith('#') ? $(href) : null;
        const inProj = a.getAttribute('href') === '#projects' && /^p\d\d$|^projects$/.test(sid);
        a.classList.toggle('active', inProj || (target && target.id === sid));
      });
    }
    const bar = $('.topbar');
    bar.classList.toggle('scrolled', y > 20);
    // hide on a real downward move; only an upward move (or the top) brings it back,
    // so the slow tail of a smooth scroll no longer makes it flicker in
    if (y > 400 && y > lastY + 2) bar.classList.add('hide');
    else if (y < lastY - 2 || y <= 400) bar.classList.remove('hide');
    lastY = y;
  }

  /* ---------- smooth scroll ---------- */
  let lenis = null;
  function scrollToEl(el) {
    if (lenis) lenis.scrollTo(el, { offset: 0, duration: 1.6, easing: easeIO });
    else el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth' });
  }
  $$('a[href^="#"]').forEach((a) => a.addEventListener('click', (e) => {
    const t = $(a.getAttribute('href'));
    if (!t) return;
    e.preventDefault();
    scrollToEl(t);
  }));

  /* ---------- copy buttons (email / phone) ---------- */
  $$('.copy-btn').forEach((btn) => btn.addEventListener('click', () => {
    const txt = btn.dataset.copy, label = btn.textContent;
    const show = (t) => { btn.textContent = t; btn.classList.add('done'); clearTimeout(btn._t); btn._t = setTimeout(() => { btn.textContent = label; btn.classList.remove('done'); }, 1800); };
    const fallback = () => {   // select the visible text so the visitor can copy it themselves
      const t = btn.parentElement.querySelector('b'), r = document.createRange(); r.selectNodeContents(t);
      const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); show('Selected');
    };
    try { navigator.clipboard.writeText(txt).then(() => show('Copied'), fallback); } catch (e) { fallback(); }
  }));

  /* ---------- experience / education rows share heights so both columns line up ---------- */
  const tlCols = $$('.timeline-wrap .timeline');
  function alignTimeline() {
    const rows = tlCols.map((ol) => [...ol.children]);
    rows.flat().forEach((li) => (li.style.minHeight = ''));
    if (innerWidth <= 900 || rows.length < 2) return;
    const n = Math.max(...rows.map((r) => r.length));
    for (let i = 0; i < n; i++) {
      const cells = rows.map((r) => r[i]).filter(Boolean);
      const h = Math.max(...cells.map((li) => li.getBoundingClientRect().height));
      cells.forEach((li) => (li.style.minHeight = h + 'px'));
    }
  }
  /* ---------- progress line ends at the last tick, above the counter ---------- */
  function sizeProgress() {
    const t = $('.progress-ticks'); if (!t) return;
    $('.progress').style.setProperty('--track-h', t.offsetTop + t.offsetHeight + 'px');
  }
  const relayout = () => { alignTimeline(); sizeProgress(); };
  relayout(); addEventListener('resize', relayout); addEventListener('load', relayout);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(relayout);

  const hasGSAP = window.gsap && window.ScrollTrigger;
  if (!hasGSAP) {
    // Graceful fallback: everything visible, progress still live.
    let raf = 0;
    addEventListener('scroll', () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; updateProgress(); }); }, { passive: true });
    updateProgress();
    $$('[data-count]').forEach((n) => { const d = +n.dataset.dec || 0; n.textContent = (+n.dataset.count).toFixed(d); });
    return;
  }

  gsap.registerPlugin(ScrollTrigger);
  gsap.defaults({ ease });

  if (window.Lenis && !reduce) {
    lenis = new Lenis({ lerp: 0.085, wheelMultiplier: 1, smoothWheel: true });
    lenis.on('scroll', () => { ScrollTrigger.update(); updateProgress(); });
    gsap.ticker.add((t) => lenis.raf(t * 1000));
    gsap.ticker.lagSmoothing(0);
  } else {
    addEventListener('scroll', updateProgress, { passive: true });
  }
  updateProgress();

  const D = reduce ? 0.01 : 1;

  /* hero intro */
  const heroTl = gsap.timeline({ delay: 0.15 });
  $$('.hero [data-split]').forEach((el, i) => heroTl.from(split(el), { yPercent: 110, rotate: 3, duration: 1.3 * D, stagger: 0.07 }, i * 0.22));
  heroTl.from('.hero [data-fade]', { y: 24, opacity: 0, duration: 1.1 * D, stagger: 0.1 }, 0.35);
  heroTl.from('.hero-visual .crop', { scale: 0, opacity: 0, duration: 0.9 * D, stagger: 0.06 }, 0.3);
  gsap.to('.hero-copy', { yPercent: -14, opacity: 0.2, ease: 'none', scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: true } });
  heroTl.from('.hero-canvas', { opacity: 0, y: 30, scale: 0.97, duration: 1.4 * D }, 0.25);
  gsap.to('.hero-canvas', { yPercent: 8, scale: 0.95, ease: 'none', scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: true } });

  /* section heading reveals */
  $$('[data-split]').filter((el) => !el.closest('.hero')).forEach((el) => {
    gsap.from(split(el), { yPercent: 115, rotate: 2.5, duration: 1.25 * D, stagger: 0.045, scrollTrigger: { trigger: el, start: 'top 86%' } });
  });
  $$('[data-fade]').filter((el) => !el.closest('.hero')).forEach((el) => {
    // clearProps hands transform back to CSS afterwards, so :hover lifts work
    gsap.from(el, { y: 40, opacity: 0, duration: 1.2 * D, clearProps: 'transform', scrollTrigger: { trigger: el, start: 'top 88%' } });
  });
  $$('[data-stagger]').forEach((el) => {
    gsap.from(el.children, { y: 34, opacity: 0, duration: 1.1 * D, stagger: 0.06, clearProps: 'transform', scrollTrigger: { trigger: el, start: 'top 84%' } });
  });
  $$('.sec-label').forEach((el) => gsap.from(el, { x: -20, opacity: 0, duration: 1 * D, scrollTrigger: { trigger: el, start: 'top 90%' } }));

  /* counters */
  $$('[data-count]').forEach((n) => {
    const to = +n.dataset.count, dec = +n.dataset.dec || 0, o = { v: 0 };
    gsap.to(o, { v: to, duration: 2 * D, ease: bezier(0.16, 1, 0.3, 1), scrollTrigger: { trigger: n, start: 'top 90%' }, onUpdate: () => (n.textContent = o.v.toFixed(dec)) });
  });

  /* stages glide, scale and shift angle with scroll (outer wrapper; inner turntable keeps looping) */
  $$('[data-glide]').forEach((st) => {
    gsap.fromTo(st,
      { y: 70, scale: 0.94, rotateX: 3, rotateY: -2, transformPerspective: 1600 },
      { y: -40, scale: 1, rotateX: -1, rotateY: 2, ease: 'none', scrollTrigger: { trigger: st, start: 'top bottom', end: 'bottom top', scrub: 1.1 } });
  });
  $$('.card-stage').forEach((st) => {
    gsap.fromTo(st, { y: 30, rotateX: 3, transformPerspective: 1200 }, { y: -16, rotateX: -1, ease: 'none', scrollTrigger: { trigger: st, start: 'top bottom', end: 'bottom top', scrub: 1.2 } });
  });

  /* scroll-scrubbed reveal: closed housing -> exposed architecture. It stays open once revealed,
     so two different camera views never sit half-blended at rest. */
  $$('[data-scrub]').forEach((el) => {
    const c = ctrls.get(el), st = el.closest('.stage');
    ScrollTrigger.create({
      trigger: st, start: 'top 60%', end: 'top 10%', scrub: 1,
      onUpdate: (s) => c.setExplode(easeIO(s.progress))
    });
  });

  /* pinned incinerator sequence: assembled → exploded with sequential part labels */
  $$('[data-pin]').forEach((el) => {
    const c = ctrls.get(el), wrap = $(el.dataset.pin), list = $(el.dataset.bom), stage = el.closest('.stage');
    const items = $$('li', list), meter = $('.em-fill', wrap);
    const mm = gsap.matchMedia();
    const order = ['door', 'exhaust', 'chamber', 'encl', 'coil'];
    mm.add('(min-width: 0px)', () => {
      ScrollTrigger.create({
        trigger: wrap, start: 'top top', end: '+=170%', pin: true, scrub: 1, anticipatePin: 1,
        onUpdate: (s) => {
          const k = ease(clamp01((s.progress - 0.08) / 0.62));
          c.setExplode(k);
          stage.style.setProperty('--k', k.toFixed(3));   // drives the assembled view sliding in
          meter.style.transform = `scaleX(${k})`;
          stage.classList.toggle('exploded', k > 0.5);
          const lit = Math.floor(clamp01((s.progress - 0.12) / 0.7) * 5.999);
          items.forEach((li) => li.classList.toggle('lit', order.indexOf(li.dataset.part) <= lit && s.progress > 0.12));
        }
      });
    });
    gsap.from(stage, { scale: 0.88, opacity: 0, duration: 1.4 * D, scrollTrigger: { trigger: wrap, start: 'top 80%' } });
  });

  /* workflow connector draws in */
  $$('.workflow').forEach((w) => {
    gsap.fromTo($('.wf-fill', w), { scaleX: 0 }, { scaleX: 1, ease: 'none', scrollTrigger: { trigger: w, start: 'top 80%', end: 'top 35%', scrub: 1 } });
    gsap.from($$('.wf-steps li', w), { y: 30, opacity: 0, duration: 1.1 * D, stagger: 0.14, scrollTrigger: { trigger: w, start: 'top 78%' } });
  });

  // Refresh triggers in page order so everything below the pinned incinerator
  // accounts for the pin's extra scroll distance (project 04 used to fire ~1500px early).
  ScrollTrigger.sort();
  ScrollTrigger.refresh();
  addEventListener('load', () => ScrollTrigger.refresh());
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => ScrollTrigger.refresh());
})();
