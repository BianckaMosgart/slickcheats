(() => {
  'use strict';

  const STIFFNESS = 180;
  const DAMPING = 19;

  // Inject minimal SplitText styles once
  const style = document.createElement('style');
  style.id = 'cs-split-text-css';
  style.textContent = `
    .split-parent {
      overflow: visible;
    }
    .split-word {
      display: inline-block;
      white-space: nowrap;
    }
    .split-char {
      display: inline-block;
      will-change: transform, opacity;
      transition: color .2s ease;
    }
    .split-char.is-pre {
      opacity: 0;
      transform: translate3d(0, 36px, 0);
      filter: blur(4px);
    }
    .split-char.is-in {
      opacity: 1;
      transform: translate3d(0, 0, 0);
      filter: blur(0px);
      transition:
        transform var(--st-dur, 950ms) cubic-bezier(0.215, 0.61, 0.355, 1) var(--st-delay, 0ms),
        opacity var(--st-dur, 950ms) cubic-bezier(0.215, 0.61, 0.355, 1) var(--st-delay, 0ms),
        filter var(--st-dur, 950ms) cubic-bezier(0.215, 0.61, 0.355, 1) var(--st-delay, 0ms);
    }
    .split-char.is-settled {
      will-change: auto;
    }
    .theme-hero-highlight {
      -webkit-background-clip: border-box !important;
      background-clip: border-box !important;
      background: none !important;
      -webkit-text-fill-color: initial !important;
      color: #4da3ff !important;
    }
    .theme-hero-highlight .split-char,
    .cs-rotator-word {
      background: linear-gradient(180deg, #7cc2ff 0%, #4da3ff 52%, #297ef0 100%);
      -webkit-background-clip: text;
      background-clip: text;
      color: transparent;
      -webkit-text-fill-color: transparent;
      font-style: normal;
    }
    .theme-hero-line.has-rotator {
      display: inline-flex;
      flex-wrap: wrap;
      align-items: baseline;
      justify-content: center;
      column-gap: 0.22em;
    }
    .cs-rotator {
      position: relative;
      display: inline-grid;
      align-items: baseline;
      justify-items: start;
      vertical-align: bottom;
      overflow: hidden;
      height: 1.16em;
      padding-bottom: 0.1em;
      margin-bottom: -0.1em;
      transition: width 580ms cubic-bezier(0.16, 1, 0.3, 1);
    }
    .cs-rotator-word {
      grid-area: 1 / 1;
      display: inline-block;
      white-space: nowrap;
      line-height: 1.05;
      will-change: transform, opacity;
      transform: translate3d(0, 108%, 0);
      opacity: 0;
      pointer-events: none;
    }
    .cs-rotator-word.is-active {
      transform: translate3d(0, 0, 0);
      opacity: 1;
      pointer-events: auto;
      transition:
        transform 580ms cubic-bezier(0.16, 1, 0.3, 1),
        opacity 480ms cubic-bezier(0.16, 1, 0.3, 1);
    }
    .cs-rotator-word.is-exit {
      transform: translate3d(0, -108%, 0);
      opacity: 0;
      transition:
        transform 580ms cubic-bezier(0.16, 1, 0.3, 1),
        opacity 420ms cubic-bezier(0.16, 1, 0.3, 1);
    }
    .cs-rotator-word.is-instant {
      transition: none !important;
    }
  `;
  document.head.appendChild(style);

  const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Recursively split text nodes inside `el` into word/char spans while preserving child elements (e.g., colored <span>, <br>)
  function splitElement(el, mode = 'chars') {
    if (el.dataset.splitDone) return [];
    el.dataset.splitDone = '1';
    el.classList.add('split-parent');

    const pieces = [];

    const walk = (node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        const text = node.nodeValue || '';
        if (!text.trim()) return;

        const frag = document.createDocumentFragment();
        const tokens = text.split(/(\s+)/);

        tokens.forEach((tok) => {
          if (!tok) return;
          if (/^\s+$/.test(tok)) {
            frag.appendChild(document.createTextNode(tok));
            return;
          }

          if (mode === 'words') {
            const wSpan = document.createElement('span');
            wSpan.className = 'split-char is-pre';
            wSpan.textContent = tok;
            frag.appendChild(wSpan);
            pieces.push(wSpan);
            return;
          }

          const wordWrap = document.createElement('span');
          wordWrap.className = 'split-word';
          for (const ch of Array.from(tok)) {
            const cSpan = document.createElement('span');
            cSpan.className = 'split-char is-pre';
            cSpan.textContent = ch;
            wordWrap.appendChild(cSpan);
            pieces.push(cSpan);
          }
          frag.appendChild(wordWrap);
        });

        node.parentNode.replaceChild(frag, node);
      } else if (node.nodeType === Node.ELEMENT_NODE) {
        if (node.tagName === 'SVG' || node.tagName === 'BR' || node.tagName === 'IMG') return;
        if (node.hasAttribute && node.hasAttribute('data-rotate-words')) {
          node.classList.add('split-char', 'is-pre');
          pieces.push(node);
          return;
        }
        Array.from(node.childNodes).forEach(walk);
      }
    };

    Array.from(el.childNodes).forEach(walk);
    return pieces;
  }

  // Spring hover lift physics matching SplitText component (STIFFNESS=180, DAMPING=19)
  function attachHoverLift(el, pieces) {
    const em = parseFloat(getComputedStyle(el).fontSize) || 16;
    const lift = em * 0.16;
    const radius = em * 1.15;
    const springs = pieces.map(() => ({ y: 0, v: 0 }));
    const pointer = { x: 0, y: 0, inside: false };
    let centers = null;
    let raf = 0;
    let last = 0;

    const measure = () => {
      const box = el.getBoundingClientRect();
      centers = pieces.map((node, i) => {
        const r = node.getBoundingClientRect();
        return {
          x: r.left + r.width / 2 - box.left,
          y: r.top + r.height / 2 - box.top - (springs[i]?.y || 0),
        };
      });
    };

    const tick = (now) => {
      raf = 0;
      const dt = Math.min(0.032, Math.max(0.001, (now - last) / 1000));
      last = now;
      const spots = pointer.inside ? centers : null;
      let moving = false;

      pieces.forEach((node, i) => {
        const s = springs[i];
        const spot = spots?.[i];
        let target = 0;
        if (spot) {
          const dx = (spot.x - pointer.x) / radius;
          const dy = (spot.y - pointer.y) / (radius * 1.4);
          target = -lift * Math.exp(-(dx * dx + dy * dy) * 0.5);
        }
        s.v += (STIFFNESS * (target - s.y) - DAMPING * s.v) * dt;
        s.y += s.v * dt;
        if (Math.abs(target - s.y) < 0.02 && Math.abs(s.v) < 0.05) {
          s.y = target;
          s.v = 0;
        } else {
          moving = true;
        }
        node.style.translate = Math.abs(s.y) > 0.01 ? `0 ${s.y.toFixed(2)}px` : '';
      });

      if (moving) raf = requestAnimationFrame(tick);
    };

    const wake = () => {
      if (raf) return;
      last = performance.now();
      raf = requestAnimationFrame(tick);
    };

    const locate = (e) => {
      const box = el.getBoundingClientRect();
      pointer.x = e.clientX - box.left;
      pointer.y = e.clientY - box.top;
    };

    el.addEventListener('pointerenter', (e) => {
      locate(e);
      pointer.inside = true;
      measure();
      wake();
    });
    el.addEventListener('pointermove', (e) => {
      locate(e);
      pointer.inside = true;
      if (!centers) measure();
      wake();
    });
    el.addEventListener('pointerleave', () => {
      pointer.inside = false;
      wake();
    });
  }

  function animateElement(el, opts = {}) {
    const {
      mode = 'chars',
      delay = 34,
      duration = 950,
      baseDelay = 0,
      trigger = 'load',
      hoverLift = false,
    } = opts;

    if (reducedMotion) return;

    const pieces = splitElement(el, mode);
    if (!pieces.length) return;

    const play = () => {
      pieces.forEach((p, idx) => {
        p.style.setProperty('--st-dur', `${duration}ms`);
        p.style.setProperty('--st-delay', `${baseDelay + idx * delay}ms`);
      });

      // Double rAF guarantees initial `.is-pre` state paints before transition triggers
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          pieces.forEach((p) => {
            p.classList.remove('is-pre');
            p.classList.add('is-in');
          });
          const totalMs = baseDelay + pieces.length * delay + duration + 80;
          setTimeout(() => {
            pieces.forEach((p) => p.classList.add('is-settled'));
            if (hoverLift) attachHoverLift(el, pieces);
          }, totalMs);
        });
      });
    };

    if (trigger === 'load') {
      play();
    } else {
      const io = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (entry.isIntersecting) {
              io.disconnect();
              play();
              break;
            }
          }
        },
        { threshold: 0.12, rootMargin: '0px 0px -60px 0px' }
      );
      io.observe(el);
    }
  }

  function boot() {
    // 1. Primary Hero / Page H1 -> immediate character-by-character SplitText rise + fade + hover lift
    const heroH1 = document.querySelector(
      '.theme-hero-intro h1, .theme-page-head h1, .theme-store-head h1, .cs-co-title, main h1'
    );
    if (heroH1) {
      animateElement(heroH1, {
        mode: 'chars',
        delay: 32,
        duration: 1050,
        baseDelay: 20,
        trigger: 'load',
        hoverLift: true,
      });
    }

    // 2. Hero subheadline -> smooth word-by-word split fade-in right after headline starts
    const heroSub = document.querySelector(
      '.theme-hero-intro > p, .theme-hero-lead, .theme-page-head > p, .cs-co-sub'
    );
    if (heroSub && heroSub.textContent.trim().length < 220) {
      animateElement(heroSub, {
        mode: 'words',
        delay: 28,
        duration: 820,
        baseDelay: 260,
        trigger: 'load',
        hoverLift: false,
      });
    }

    // 3. Major section headings on scroll -> view-triggered SplitText rise + fade
    document.querySelectorAll(
      '.theme-home-games h2, .theme-home-live h2, .theme-home-reviews h2, .theme-home-faq h2, .theme-dma-section h2'
    ).forEach((h2) => {
      if (h2.closest('dialog, footer, .theme-mega-menu')) return;
      animateElement(h2, {
        mode: 'chars',
        delay: 24,
        duration: 850,
        baseDelay: 0,
        trigger: 'view',
        hoverLift: false,
      });
    });

    // 4. Rotating blue hero keyword (Undetected. -> Safe. -> Protected. -> Ahead.)
    initHeroRotator();

    // Uncloak parent elements now that every split char is in its initial opacity:0 .is-pre state
    document.documentElement.classList.add('cs-split-ready');
  }

  function initHeroRotator() {
    const target = document.querySelector('[data-rotate-words]');
    if (!target || target.dataset.rotatorReady) return;
    target.dataset.rotatorReady = '1';

    let words;
    try {
      words = JSON.parse(target.getAttribute('data-rotate-words') || '[]');
    } catch {
      words = [];
    }
    if (!Array.isArray(words) || words.length < 2) return;

    const line = target.closest('.theme-hero-line');
    if (line) line.classList.add('has-rotator');

    // Trim trailing whitespace on sibling text node before rotator so column-gap stays exact
    if (target.previousSibling && target.previousSibling.nodeType === Node.TEXT_NODE) {
      target.previousSibling.nodeValue = target.previousSibling.nodeValue.replace(/\s+$/, '');
    }

    const wrap = document.createElement('span');
    wrap.className = 'cs-rotator';
    wrap.setAttribute('aria-live', 'polite');

    const spans = words.map((w, i) => {
      const s = document.createElement('span');
      s.className = 'cs-rotator-word' + (i === 0 ? ' is-active is-instant' : '');
      s.textContent = w;
      if (i !== 0) s.setAttribute('aria-hidden', 'true');
      wrap.appendChild(s);
      return s;
    });

    target.textContent = '';
    target.appendChild(wrap);

    let index = 0;
    const syncWidth = (instant = false) => {
      const activeSpan = spans[index];
      if (!activeSpan) return;
      const w = Math.ceil(activeSpan.getBoundingClientRect().width);
      if (w > 0) {
        if (instant) {
          wrap.style.transition = 'none';
          wrap.style.width = `${w}px`;
          void wrap.offsetWidth;
          wrap.style.transition = '';
        } else {
          wrap.style.width = `${w}px`;
        }
      }
    };

    const measureInitial = () => {
      syncWidth(true);
      requestAnimationFrame(() => spans[0].classList.remove('is-instant'));
    };

    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(measureInitial);
    } else {
      measureInitial();
    }

    window.addEventListener('resize', () => syncWidth(true), { passive: true });
    if (reducedMotion) return;

    let timer = 0;
    const step = () => {
      if (document.hidden) return;
      const prevIdx = index;
      const nextIdx = (index + 1) % spans.length;
      const prevEl = spans[prevIdx];
      const nextEl = spans[nextIdx];

      // Position incoming word cleanly below without transition first
      nextEl.classList.remove('is-exit', 'is-active');
      nextEl.classList.add('is-instant');
      nextEl.removeAttribute('aria-hidden');
      void nextEl.offsetWidth;
      nextEl.classList.remove('is-instant');

      // Update container width smoothly to incoming word's exact width
      index = nextIdx;
      syncWidth(false);

      // Trigger simultaneous upward exit + upward entrance
      prevEl.classList.remove('is-active');
      prevEl.classList.add('is-exit');
      prevEl.setAttribute('aria-hidden', 'true');
      nextEl.classList.add('is-active');

      // Reset exited word below after transition finishes
      setTimeout(() => {
        if (prevEl !== spans[index]) {
          prevEl.classList.add('is-instant');
          prevEl.classList.remove('is-exit');
          void prevEl.offsetWidth;
          prevEl.classList.remove('is-instant');
        }
      }, 640);
    };

    const startLoop = () => {
      clearInterval(timer);
      timer = window.setInterval(step, 2500);
    };
    const stopLoop = () => clearInterval(timer);

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) stopLoop();
      else startLoop();
    });

    // Wait briefly for initial SplitText entrance before first rotation
    setTimeout(startLoop, 900);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})();
