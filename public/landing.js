'use strict';
(() => {
  const $ = s => document.querySelector(s), still = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const saved = k => { try { return JSON.parse(localStorage.getItem('mehfooz.' + k)); } catch { return null; } };
  let lang = saved('lang') === 'ur' ? 'ur' : 'en', scene = 0;
  const pinned = $('#pinned'), stage = $('#stage'), word = $('#word'), span = $('#word span');
  // One strong colour for each scene. "dark" means dark text.
  const LOOK = [{ bg: [29, 92, 240] }, { bg: [214, 50, 40] }, { bg: [16, 130, 190], }, { bg: [12, 122, 70] }, { bg: [255, 198, 41], dark: true }];
  const upright = matchMedia('(max-width:820px) and (orientation:portrait)'), thin = () => upright.matches;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), ease = t => t * t * (3 - 2 * t);

  function fitWord() {
    span.textContent = TEXT[lang].words[scene];
    span.style.fontSize = '100px';
    const ur = /[\u0600-\u06ff]/.test(span.textContent), beside = ur && !scene && !thin(), sideways = innerHeight <= 500 && !thin(), w = span.offsetWidth || 1;
    const size = Math.min(100 * innerWidth * (scene ? .9 : .94) / w, innerHeight * (ur ? (beside ? .24 : thin() ? .13 : .34) : .62));
    span.style.marginInlineEnd = beside ? '56vw' : '';
    span.style.fontSize = size + 'px'; span.style.lineHeight = ur ? 1.9 : 1;
    const box = size * (ur ? 1.9 : 1), top = thin() ? 74 : 72;
    span.style.top = ((scene || sideways) && !thin() ? Math.max(top, (innerHeight - box) / 2) : top) + 'px';
    word.style.opacity = scene || sideways ? .13 : 1; word.style.color = LOOK[scene].dark ? '#12235a' : '#fff';
  }
  function setScene(n) {
    scene = n;
    document.querySelectorAll('.scene').forEach(s => s.classList.toggle('on', +s.dataset.scene === n));
    pinned.classList.toggle('dark', !!LOOK[n].dark); fitWord();
  }
  function progress() {
    const p = clamp((scrollY - stage.offsetTop) / (stage.offsetHeight - innerHeight), 0, 1) * (LOOK.length - 1);
    const i = Math.min(LOOK.length - 2, Math.floor(p));
    return i + ease(clamp((p - i - .22) / .56, 0, 1)); // each scene rests before the next one starts
  }
  function paint(p) {
    const i = Math.min(LOOK.length - 2, Math.floor(p)), t = p - i, a = LOOK[i].bg, b = LOOK[i + 1].bg;
    const colour = `rgb(${a.map((v, k) => Math.round(v + (b[k] - v) * t))})`;
    pinned.style.backgroundColor = colour; pinned.style.setProperty('--bg', colour);
    const n = Math.round(p); if (n !== scene) setScene(n);
  }
  function draw() {
    const t = TEXT[lang]; document.documentElement.lang = lang; document.documentElement.dir = lang === 'ur' ? 'rtl' : 'ltr';
    document.querySelectorAll('[data-t]').forEach(n => { n.textContent = t[n.dataset.t]; });
    $('#lang').textContent = t.other; $('#lang').lang = lang === 'ur' ? 'en' : 'ur';
    $('#calls').replaceChildren(...['15', '1122', '115', '1020'].map(n => {
      const a = document.createElement('a'), b = document.createElement('b'), s = document.createElement('span');
      a.href = 'tel:' + n; b.textContent = n; s.textContent = t.lines[n]; a.append(b, s); return a;
    }));
    fitWord();
  }
  $('#lang').onclick = () => {
    lang = lang === 'en' ? 'ur' : 'en';
    try { localStorage.setItem('mehfooz.lang', JSON.stringify(lang)); } catch { /* private mode */ }
    draw(); const f = $('.screen iframe'); if (f) f.src = 'app.html';
  };
  $('#next').onclick = () => {
    const step = (stage.offsetHeight - innerHeight) / (LOOK.length - 1);
    scrollTo({ top: scene < LOOK.length - 1 ? stage.offsetTop + step * (scene + 1) : $('#try').offsetTop, behavior: still ? 'auto' : 'smooth' });
  };
  fetch('/api/config').then(r => r.json()).then(c => { if (c.voice) { $('#voiceNote').dataset.t = 's3n'; draw(); } }).catch(() => {});
  draw(); setScene(0); document.fonts.ready.then(fitWord);
  window.MEHFOOZ = { thin, progress, paint, still, ease, clamp, rtl: () => lang === 'ur' };
  addEventListener('scroll', () => { if (!window.MEHFOOZ.live) paint(progress()); }, { passive: true });
  addEventListener('resize', fitWord); paint(progress());

  // The real app, inside the phone. Loaded only when the visitor gets close to it.
  new IntersectionObserver((es, ob) => {
    if (!es[0].isIntersecting || innerWidth <= 820) return;
    ob.disconnect(); const f = document.createElement('iframe');
    f.src = 'app.html'; f.title = 'Mehfooz app'; f.allow = 'geolocation; microphone'; $('.screen').append(f);
  }, { rootMargin: '300px' }).observe($('#try'));

  // Words and colours work at once; the 3D city arrives after them.
  const load = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = no; document.body.append(s); });
  load('vendor/three.min.js').then(() => load('city.js')).catch(() => {});
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
