(function () {
  'use strict';

  function getCookie(name) {
    const m = document.cookie.match(new RegExp('(?:^|; )' + name + '=([^;]*)'));
    return m ? decodeURIComponent(m[1]) : '';
  }

  function esc(s) {
    return String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  // -------------------------------------------------------------------------
  // 1. Hydrate Navbar Auth & Cart State
  // -------------------------------------------------------------------------
  async function hydrateAuth() {
    const slot = document.getElementById('v3-auth-slot');
    if (!slot) return;
    try {
      const res = await fetch('/api/auth/me', { credentials: 'same-origin' });
      const data = await res.json();
      if (data && data.authenticated && data.user) {
        const u = data.user;
        const init = (u.username || u.email || 'U')[0].toUpperCase();
        let html = `<a class="v3-user-pill" href="/account/"><span class="v3-user-avatar">${esc(init)}</span><span>${esc(u.username || 'Account')}</span></a>`;
        if (String(u.role || '').toUpperCase() === 'ADMIN') {
          html = `<a class="v3-icon-btn" href="/admin/" style="color:#60a5fa;border-color:rgba(96,165,250,0.35);">Admin</a>` + html;
        }
        slot.innerHTML = html;
      }
    } catch {}
  }

  async function hydrateCart() {
    const badge = document.getElementById('v3-cart-count');
    if (!badge) return;
    try {
      const res = await fetch('/api/cart-state', { credentials: 'same-origin' });
      const data = await res.json();
      const count = Number(data && data.count) || 0;
      badge.textContent = String(count);
      badge.hidden = count <= 0;
    } catch {}
  }

  // -------------------------------------------------------------------------
  // 2. Command-K Search Modal
  // -------------------------------------------------------------------------
  let searchCache = null;
  const searchBackdrop = document.getElementById('v3-search-modal');
  const searchInput = document.getElementById('v3-search-input');
  const searchResults = document.getElementById('v3-search-results');

  async function loadSearchIndex() {
    if (searchCache) return searchCache;
    const res = await fetch('/api/searchIndex.json');
    searchCache = await res.json();
    return searchCache;
  }

  function renderSearch(q) {
    if (!searchCache || !searchResults) return;
    const term = String(q || '').trim().toLowerCase();
    const games = (searchCache.games || []).filter((g) => !term || (g.n + ' ' + g.s).toLowerCase().includes(term)).slice(0, 6);
    const prods = (searchCache.products || []).filter((p) => !term || (p.n + ' ' + p.s + ' ' + p.u).toLowerCase().includes(term)).slice(0, 12);

    if (!games.length && !prods.length) {
      searchResults.innerHTML = `<div style="padding:28px;text-align:center;color:var(--text-3);">No matching games or products for "${esc(q)}".</div>`;
      return;
    }
    let html = '';
    if (games.length) {
      html += `<div style="font-size:11px;font-family:var(--font-mono);color:var(--text-3);text-transform:uppercase;margin:4px 0 8px;">Games</div><div class="v3-list" style="margin-bottom:14px;">`;
      for (const g of games) {
        html += `<a class="v3-row" href="${esc(g.u)}"><div class="v3-row-left"><img class="v3-row-thumb" src="${esc(g.i)}" alt=""/><div><strong>${esc(g.n)}</strong><small>Game collection</small></div></div><span style="color:var(--text-3);">→</span></a>`;
      }
      html += `</div>`;
    }
    if (prods.length) {
      html += `<div style="font-size:11px;font-family:var(--font-mono);color:var(--text-3);text-transform:uppercase;margin:4px 0 8px;">Products</div><div class="v3-list">`;
      for (const p of prods) {
        const tone = p.t ? `<span class="v3-status-pill ${esc(p.t)}"><i></i>${esc(p.l || '')}</span>` : '';
        html += `<a class="v3-row" href="${esc(p.u)}"><div class="v3-row-left"><img class="v3-row-thumb" src="${esc(p.i)}" alt=""/><div><strong>${esc(p.n)}</strong><small>${esc(p.p || '')}</small></div></div>${tone}</a>`;
      }
      html += `</div>`;
    }
    searchResults.innerHTML = html;
  }

  function openSearch() {
    if (!searchBackdrop) return;
    searchBackdrop.classList.add('is-open');
    loadSearchIndex().then(() => renderSearch(searchInput ? searchInput.value : ''));
    setTimeout(() => searchInput && searchInput.focus(), 40);
  }
  function closeSearch() {
    if (searchBackdrop) searchBackdrop.classList.remove('is-open');
  }

  document.querySelectorAll('[data-v3-open-search]').forEach((b) => b.addEventListener('click', openSearch));
  document.querySelectorAll('[data-v3-close-search]').forEach((b) => b.addEventListener('click', closeSearch));
  if (searchBackdrop) {
    searchBackdrop.addEventListener('click', (e) => { if (e.target === searchBackdrop) closeSearch(); });
  }
  if (searchInput) {
    searchInput.addEventListener('input', () => renderSearch(searchInput.value));
  }
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      openSearch();
    } else if (e.key === 'Escape') {
      closeSearch();
      closeCart();
      closeCurrency();
      closeMobile();
    }
  });

  // -------------------------------------------------------------------------
  // 3. Slide-Over Cart Drawer
  // -------------------------------------------------------------------------
  const cartWrap = document.getElementById('v3-cart-drawer');
  const cartBody = document.getElementById('v3-cart-body');

  async function refreshCartDrawer(showLoading = false) {
    if (!cartBody) return;
    if (showLoading) {
      cartBody.innerHTML = '<div style="padding:36px;text-align:center;color:var(--text-3);">Loading cart…</div>';
    }
    try {
      const res = await fetch('/store/?do=drawer', { credentials: 'same-origin' });
      const html = await res.text();
      cartBody.innerHTML = html;
      hydrateCart();
    } catch {
      cartBody.innerHTML = '<div style="padding:24px;color:var(--danger);">Could not load cart. <a href="/store/cart/" style="color:var(--accent-hi);">Open checkout →</a></div>';
    }
  }

  async function openCart() {
    if (!cartWrap || !cartBody) return;
    cartWrap.classList.add('is-open');
    await refreshCartDrawer(true);
  }
  function closeCart() {
    if (cartWrap) cartWrap.classList.remove('is-open');
  }

  if (cartBody) {
    cartBody.addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-qty]');
      if (!btn || btn.disabled) return;
      const id = btn.getAttribute('data-qty');
      const cur = parseInt(btn.getAttribute('data-current') || '1', 10) || 1;
      const delta = parseInt(btn.getAttribute('data-delta') || '0', 10) || 0;
      const nextQty = Math.max(0, Math.min(20, cur + delta));
      const row = btn.closest('.v3-cart-item');
      if (row) row.style.opacity = '0.55';
      btn.disabled = true;
      try {
        const fd = new URLSearchParams();
        fd.append(`item[${id}]`, String(nextQty));
        await fetch('/store/cart/?do=quantities', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'X-CSRF-Token': getCookie('core_csrf'),
          },
          credentials: 'same-origin',
          body: fd.toString(),
        });
        await refreshCartDrawer(false);
      } catch {
        if (row) row.style.opacity = '';
        btn.disabled = false;
      }
    });
  }

  document.querySelectorAll('[data-v3-open-cart]').forEach((b) => b.addEventListener('click', openCart));
  document.querySelectorAll('[data-v3-close-cart]').forEach((b) => b.addEventListener('click', closeCart));
  if (cartWrap) cartWrap.addEventListener('click', (e) => { if (e.target === cartWrap) closeCart(); });

  // -------------------------------------------------------------------------
  // 4. Currency Modal & Mobile Drawer
  // -------------------------------------------------------------------------
  const curModal = document.getElementById('v3-currency-modal');
  function openCurrency() { if (curModal) curModal.classList.add('is-open'); }
  function closeCurrency() { if (curModal) curModal.classList.remove('is-open'); }
  document.querySelectorAll('[data-v3-open-currency]').forEach((b) => b.addEventListener('click', openCurrency));
  document.querySelectorAll('[data-v3-close-currency]').forEach((b) => b.addEventListener('click', closeCurrency));
  if (curModal) curModal.addEventListener('click', (e) => { if (e.target === curModal) closeCurrency(); });

  const mobDrawer = document.getElementById('v3-mobile-drawer');
  const mobileToggle = document.querySelector('[data-v3-open-mobile]');
  function openMobile() {
    if (!mobDrawer) return;
    mobDrawer.inert = false;
    mobDrawer.classList.add('is-open');
    mobileToggle?.setAttribute('aria-expanded', 'true');
    mobDrawer.querySelector('[data-v3-close-mobile]')?.focus();
  }
  function closeMobile() {
    if (!mobDrawer?.classList.contains('is-open')) return;
    mobDrawer.classList.remove('is-open');
    mobDrawer.inert = true;
    mobileToggle?.setAttribute('aria-expanded', 'false');
    mobileToggle?.focus();
  }
  mobileToggle?.addEventListener('click', openMobile);
  document.querySelectorAll('[data-v3-close-mobile]').forEach((b) => b.addEventListener('click', closeMobile));
  if (mobDrawer) mobDrawer.addEventListener('click', (e) => { if (e.target === mobDrawer) closeMobile(); });

  // -------------------------------------------------------------------------
  // 5. Product Detail Configurator (Live Price, Qty Stepper, AJAX Add to Cart)
  // -------------------------------------------------------------------------
  const pdpForm = document.getElementById('v3-pdp-form');
  if (pdpForm) {
    const priceEl = document.getElementById('v3-pdp-price');
    const qtyInput = document.getElementById('v3-pdp-qty');
    const qtyOut = document.getElementById('v3-pdp-qty-out');
    const addBtn = document.getElementById('v3-pdp-add');

    function syncPrice() {
      const checked = pdpForm.querySelector('input[name="variant"]:checked');
      if (checked && priceEl) {
        const unit = parseFloat(checked.dataset.price || '0') || 0;
        const sym = checked.dataset.symbol || '€';
        const q = Math.max(1, parseInt(qtyInput ? qtyInput.value : '1', 10) || 1);
        priceEl.textContent = sym + (unit * q).toFixed(2);
      }
    }
    pdpForm.querySelectorAll('input[name="variant"]').forEach((r) => r.addEventListener('change', syncPrice));
    pdpForm.querySelectorAll('[data-qty-delta]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!qtyInput) return;
        const next = Math.min(20, Math.max(1, (parseInt(qtyInput.value, 10) || 1) + parseInt(btn.dataset.qtyDelta, 10)));
        qtyInput.value = String(next);
        if (qtyOut) qtyOut.textContent = String(next);
        syncPrice();
      });
    });

    if (addBtn) {
      addBtn.addEventListener('click', async () => {
        const fd = new URLSearchParams(new FormData(pdpForm));
        addBtn.disabled = true;
        const prev = addBtn.textContent;
        addBtn.textContent = 'Adding…';
        try {
          const res = await fetch(pdpForm.action, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/x-www-form-urlencoded',
              'X-Requested-With': 'XMLHttpRequest',
            },
            credentials: 'same-origin',
            body: fd.toString(),
          });
          if (res.ok) {
            await hydrateCart();
            openCart();
          }
        } finally {
          addBtn.disabled = false;
          addBtn.textContent = prev;
        }
      });
    }
  }

  // -------------------------------------------------------------------------
  // 6. Store Catalog & Status Live Filter
  // -------------------------------------------------------------------------
  const filterInput = document.querySelector('[data-v3-filter-input]');
  const filterBtns = document.querySelectorAll('[data-v3-filter-btn]');
  const filterItems = document.querySelectorAll('[data-v3-filter-item]');
  if (filterItems.length) {
    let activeTag = 'all';
    function applyFilter() {
      const q = filterInput ? filterInput.value.trim().toLowerCase() : '';
      let shown = 0;
      filterItems.forEach((el) => {
        const text = (el.dataset.search || '').toLowerCase();
        const tag = (el.dataset.tag || '').toLowerCase();
        const ok = (!q || text.includes(q)) && (activeTag === 'all' || tag === activeTag);
        el.style.display = ok ? '' : 'none';
        if (ok) shown++;
      });
      const counter = document.querySelector('[data-v3-filter-count]');
      if (counter) counter.textContent = shown + ' shown';
    }
    if (filterInput) filterInput.addEventListener('input', applyFilter);
    filterBtns.forEach((b) => {
      b.addEventListener('click', () => {
        filterBtns.forEach((x) => x.classList.remove('is-active'));
        b.classList.add('is-active');
        activeTag = (b.dataset.v3FilterBtn || 'all').toLowerCase();
        applyFilter();
      });
    });

    const sortSel = document.querySelector('[data-v3-sort]');
    const sortGrid = document.querySelector('[data-v3-sort-grid]');
    if (sortSel && sortGrid) {
      const original = Array.from(sortGrid.children);
      sortSel.addEventListener('change', () => {
        const mode = sortSel.value;
        const ordered = mode === 'default'
          ? original
          : original.slice().sort((a, b) => {
              const pa = parseFloat(a.dataset.price || '0') || 0;
              const pb = parseFloat(b.dataset.price || '0') || 0;
              return mode === 'price-asc' ? pa - pb : pb - pa;
            });
        ordered.forEach((el) => sortGrid.appendChild(el));
      });
    }
  }

  // -------------------------------------------------------------------------
  // 7. FAQ Accordions (smooth toggle + aria-expanded)
  // -------------------------------------------------------------------------
  document.querySelectorAll('.v3-faq-q').forEach((btn) => {
    btn.addEventListener('click', () => {
      const item = btn.closest('.v3-faq-item');
      if (!item) return;
      const open = item.classList.toggle('is-open');
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
  });

  // -------------------------------------------------------------------------
  // 8. Auth Forms (Login / Register -> /api/auth/* with CSRF)
  // -------------------------------------------------------------------------
  const authForm = document.querySelector('[data-v3-auth-form]');
  if (authForm) {
    authForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const mode = authForm.dataset.v3AuthForm;
      const errEl = document.getElementById('v3-auth-err');
      const btn = authForm.querySelector('button[type="submit"]');
      if (errEl) { errEl.textContent = ''; errEl.hidden = true; }
      if (btn) btn.disabled = true;
      try {
        const fd = Object.fromEntries(new FormData(authForm).entries());
        const endpoint = mode === 'register' ? '/api/auth/register' : '/api/auth/login';
        const payload = mode === 'register'
          ? { username: fd.username, email: fd.email_address, password: fd.password }
          : { email: fd.auth, password: fd.password };
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-CSRF-Token': getCookie('core_csrf'),
          },
          credentials: 'same-origin',
          body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          throw new Error(data.error || 'Authentication failed.');
        }
        const next = new URLSearchParams(location.search).get('next');
        location.href = (next && next.startsWith('/') && !next.startsWith('//')) ? next : '/account/';
      } catch (err) {
        if (errEl) {
          errEl.textContent = err.message || 'Something went wrong.';
          errEl.hidden = false;
        }
      } finally {
        if (btn) btn.disabled = false;
      }
    });
  }

  // -------------------------------------------------------------------------
  // 9. Sticky Liquid-Glass Navbar Shrink on Scroll (rAF + Hysteresis, Zero Flicker)
  // -------------------------------------------------------------------------
  const navWrap = document.querySelector('.v3-nav-wrap');
  if (navWrap) {
    let navTicking = false;
    let isCompact = false;
    function syncNav() {
      navTicking = false;
      const y = window.scrollY || window.pageYOffset || 0;
      if (!isCompact && y > 44) {
        isCompact = true;
        navWrap.classList.add('is-scrolled');
      } else if (isCompact && y < 18) {
        isCompact = false;
        navWrap.classList.remove('is-scrolled');
      }
    }
    window.addEventListener('scroll', () => {
      if (!navTicking) {
        navTicking = true;
        window.requestAnimationFrame(syncNav);
      }
    }, { passive: true });
    syncNav();
  }

  // -------------------------------------------------------------------------
  // 10. Mouse-Tracking Card Spotlight & IntersectionObserver Scroll Reveal
  // -------------------------------------------------------------------------
  const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!reduceMotion) {
    document.querySelectorAll('[data-spotlight]').forEach((card) => {
      card.addEventListener('pointermove', (e) => {
        const rect = card.getBoundingClientRect();
        card.style.setProperty('--mx', (e.clientX - rect.left) + 'px');
        card.style.setProperty('--my', (e.clientY - rect.top) + 'px');
      }, { passive: true });
    });

    const revealEls = document.querySelectorAll('.v3-reveal');
    if (revealEls.length && 'IntersectionObserver' in window) {
      const io = new IntersectionObserver((entries, obs) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            obs.unobserve(entry.target);
          }
        });
      }, { threshold: 0.15 });
      revealEls.forEach((el) => io.observe(el));
    } else {
      revealEls.forEach((el) => el.classList.add('is-visible'));
    }
  } else {
    document.querySelectorAll('.v3-reveal').forEach((el) => el.classList.add('is-visible'));
  }

  // Affiliate verified human click beacon + clean ?ref= from address bar
  (function verifyAffiliateClick() {
    try {
      const clickTok = getCookie('sc_ref_click');
      if (clickTok) {
        setTimeout(() => {
          fetch('/api/affiliate/verify-click', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({ token: clickTok }),
          }).catch(() => {});
        }, 250);
      }
      if (window.location.search && window.location.search.includes('ref=')) {
        const u = new URL(window.location.href);
        if (u.searchParams.has('ref')) {
          u.searchParams.delete('ref');
          const clean = u.pathname + (u.searchParams.toString() ? '?' + u.searchParams.toString() : '') + u.hash;
          window.history.replaceState({}, '', clean);
        }
      }
    } catch {}
  })();

  // -------------------------------------------------------------------------
  // 11. Interactive Hero Showcase Thumbnails
  // -------------------------------------------------------------------------
  const showcaseRoot = document.querySelector('[data-v3-showcase]');
  if (showcaseRoot) {
    const scLink = document.getElementById('v3-sc-link');
    const scImg = document.getElementById('v3-sc-img');
    const scStatus = document.getElementById('v3-sc-status');
    const scTitle = document.getElementById('v3-sc-title');
    const scPrice = document.getElementById('v3-sc-price');
    const thumbs = showcaseRoot.querySelectorAll('[data-v3-sc-item]');

    function activateThumb(btn) {
      if (!btn) return;
      thumbs.forEach((b) => {
        const on = b === btn;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      if (scLink && btn.dataset.href) {
        scLink.setAttribute('href', btn.dataset.href);
        scLink.setAttribute('aria-label', btn.dataset.title || 'View product');
      }
      if (scTitle) scTitle.textContent = btn.dataset.title || '';
      if (scPrice) scPrice.textContent = btn.dataset.price || '';
      if (scStatus) {
        scStatus.className = 'v3-status-pill ' + (btn.dataset.statusClass || 'st-undetected');
        scStatus.innerHTML = '<i></i>' + esc(btn.dataset.statusLabel || 'Undetected');
      }
      if (scImg && btn.dataset.img) {
        scImg.classList.add('is-swapping');
        setTimeout(() => {
          scImg.src = btn.dataset.img;
          scImg.alt = btn.dataset.title || '';
          scImg.classList.remove('is-swapping');
        }, 120);
      }
    }

    thumbs.forEach((btn) => {
      btn.addEventListener('click', () => activateThumb(btn));
    });
  }

  // -------------------------------------------------------------------------
  // 12. Christmas Edition — Gentle 60FPS Falling Snowfall Canvas
  // -------------------------------------------------------------------------
  if (document.body.classList.contains('v3-xmas') && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const canvas = document.createElement('canvas');
    canvas.id = 'v3-snow-canvas';
    canvas.className = 'v3-snow-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.appendChild(canvas);

    const ctx = canvas.getContext('2d');
    let width = 0;
    let height = 0;
    let flakes = [];
    let rafId = 0;

    function initSnow() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = width <= 640 ? 26 : 52;
      flakes = Array.from({ length: count }, () => ({
        x: Math.random() * width,
        y: Math.random() * height,
        r: 1.1 + Math.random() * 2.2,
        vy: 0.35 + Math.random() * 0.78,
        vx: (Math.random() - 0.5) * 0.25,
        phase: Math.random() * Math.PI * 2,
        amp: 0.22 + Math.random() * 0.45,
        alpha: 0.22 + Math.random() * 0.55,
      }));
    }

    let t = 0;
    function tickSnow() {
      if (!document.hidden) {
        t += 0.012;
        ctx.clearRect(0, 0, width, height);
        for (let i = 0; i < flakes.length; i++) {
          const f = flakes[i];
          f.y += f.vy;
          f.x += f.vx + Math.sin(t + f.phase) * f.amp;
          if (f.y > height + 8) { f.y = -8; f.x = Math.random() * width; }
          if (f.x > width + 8) f.x = -8;
          else if (f.x < -8) f.x = width + 8;
          ctx.beginPath();
          ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(224, 242, 254, ${f.alpha.toFixed(2)})`;
          ctx.fill();
        }
      }
      rafId = requestAnimationFrame(tickSnow);
    }

    initSnow();
    window.addEventListener('resize', initSnow, { passive: true });
    rafId = requestAnimationFrame(tickSnow);
    window.addEventListener('beforeunload', () => cancelAnimationFrame(rafId));
  }

  // -------------------------------------------------------------------------
  // 13. Christmas Exit-Intent 10% Coupon Popup (10CHRISTMAS)
  // -------------------------------------------------------------------------
  const exitModal = document.getElementById('v3-xmas-exit-modal');
  if (exitModal) {
    const EXIT_KEY = 'v3_xmas_exit_seen_v1';
    const copyBtn = document.getElementById('v3-xmas-copy-btn');
    let armed = false;
    let pushedGuard = false;

    function hasOtherOverlayOpen() {
      return Boolean(document.querySelector('.v3-backdrop.is-open, .v3-drawer-wrap.is-open'));
    }

    function openExitModal(force) {
      if (!force) {
        if (!armed) return;
        try { if (sessionStorage.getItem(EXIT_KEY)) return; } catch {}
        if (hasOtherOverlayOpen()) return;
      }
      try { sessionStorage.setItem(EXIT_KEY, '1'); } catch {}
      exitModal.inert = false;
      exitModal.classList.add('is-open');
    }

    function closeExitModal() {
      if (!exitModal.classList.contains('is-open')) return;
      exitModal.classList.remove('is-open');
      exitModal.inert = true;
    }

    document.querySelectorAll('[data-v3-close-exit]').forEach((b) => b.addEventListener('click', closeExitModal));
    exitModal.addEventListener('click', (e) => { if (e.target === exitModal) closeExitModal(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeExitModal(); });

    if (copyBtn) {
      copyBtn.addEventListener('click', async () => {
        const code = copyBtn.dataset.copyCode || '10CHRISTMAS';
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(code);
          } else {
            const ta = document.createElement('textarea');
            ta.value = code;
            ta.style.position = 'fixed';
            ta.style.opacity = '0';
            document.body.appendChild(ta);
            ta.select();
            document.execCommand('copy');
            ta.remove();
          }
        } catch {}
        copyBtn.textContent = 'Copied ✓';
        copyBtn.classList.add('is-copied');
        setTimeout(() => {
          copyBtn.textContent = 'Copy code';
          copyBtn.classList.remove('is-copied');
        }, 2400);
      });
    }

    const claimBtn = exitModal.querySelector('[data-v3-claim-exit]');
    if (claimBtn) {
      claimBtn.addEventListener('click', () => {
        try { navigator.clipboard?.writeText('10CHRISTMAS'); } catch {}
        closeExitModal();
      });
    }

    // Allow instant test preview via ?test_exit=1
    if (new URLSearchParams(window.location.search).get('test_exit') === '1') {
      setTimeout(() => openExitModal(true), 250);
    }

    // Arm exit-intent after 1.2s on page
    setTimeout(() => { armed = true; }, 1200);

    // Desktop: cursor leaves top edge toward tab bar / close button
    document.addEventListener('mouseout', (e) => {
      if (!e.relatedTarget && !e.toElement && e.clientY <= 10) {
        openExitModal(false);
      }
    });
    document.documentElement.addEventListener('mouseleave', (e) => {
      if (e.clientY <= 12) openExitModal(false);
    });

    // Mobile: intercept first Back-button navigation + rapid flick upward toward browser bar
    const armBackGuard = () => {
      if (pushedGuard) return;
      try { if (sessionStorage.getItem(EXIT_KEY)) return; } catch {}
      pushedGuard = true;
      try { window.history.pushState({ v3XmasExit: 1 }, '', window.location.href); } catch {}
    };
    window.addEventListener('pointerdown', armBackGuard, { once: true, passive: true });
    window.addEventListener('popstate', () => {
      let seen = false;
      try { seen = Boolean(sessionStorage.getItem(EXIT_KEY)); } catch {}
      if (!seen && armed) {
        openExitModal(false);
      }
    });

    let lastY = window.scrollY;
    let lastT = Date.now();
    window.addEventListener('scroll', () => {
      if (window.innerWidth > 900 || !armed) return;
      const now = Date.now();
      const y = window.scrollY;
      const dt = now - lastT;
      if (dt > 0 && dt < 220 && lastY > 300 && (lastY - y) > 160 && y < 140) {
        openExitModal(false);
      }
      lastY = y;
      lastT = now;
    }, { passive: true });
  }

  hydrateAuth();
  hydrateCart();
})();
