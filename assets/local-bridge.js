(() => {
  'use strict';

  // Currency conversion table relative to base USD prices in HTML (or EUR if page was rendered in EUR)
  const CURRENCIES = {
    EUR: { symbol: '€', rate: 0.895, prefix: true, decimals: 2 },
    USD: { symbol: '$', rate: 1.0, prefix: true, decimals: 2 },
    GBP: { symbol: '£', rate: 0.77, prefix: true, decimals: 2 },
    PLN: { symbol: 'zł ', rate: 3.85, prefix: true, decimals: 2 },
    TRY: { symbol: '₺', rate: 34.2, prefix: true, decimals: 2 },
    BRL: { symbol: 'R$', rate: 5.75, prefix: true, decimals: 2 },
    RON: { symbol: 'lei ', rate: 4.45, prefix: true, decimals: 2 },
    CAD: { symbol: 'CA$', rate: 1.39, prefix: true, decimals: 2 },
    JPY: { symbol: '¥', rate: 153, prefix: true, decimals: 0 },
    KWD: { symbol: 'KD ', rate: 0.307, prefix: true, decimals: 2 },
  };

  const getStoredCurrency = () => {
    try {
      return localStorage.getItem('hydro_currency') || 'EUR';
    } catch {
      return 'EUR';
    }
  };

  const formatMoney = (usdAmount, code) => {
    const cfg = CURRENCIES[code] || CURRENCIES.EUR;
    const val = usdAmount * cfg.rate;
    const num = cfg.decimals === 0 ? Math.round(val).toLocaleString('en-US') : val.toFixed(cfg.decimals);
    return `${cfg.symbol}${num}`;
  };

  // Detect base currency of rendered HTML (USD if $ appears predominantly, else EUR)
  const detectBaseCurrency = () => {
    const tagged = document.querySelector('[data-purchase-panel][data-currency], [data-currency]');
    if (tagged && tagged.getAttribute('data-currency')) {
      return tagged.getAttribute('data-currency').toUpperCase();
    }
    const trigger = document.querySelector('.theme-locale-trigger, [aria-controls="theme-locale-panel"]');
    if (trigger && /EUR/i.test(trigger.textContent)) return 'EUR';
    if (trigger && /USD/i.test(trigger.textContent)) return 'USD';
    return 'USD';
  };

  const BASE_CURRENCY = detectBaseCurrency();
  const BASE_RATE = (CURRENCIES[BASE_CURRENCY] || CURRENCIES.USD).rate;

  const applyCurrencyToDOM = (targetCode) => {
    const cfg = CURRENCIES[targetCode] || CURRENCIES.EUR;
    // Update header currency button text
    const triggers = document.querySelectorAll('.theme-locale-trigger, [aria-controls="theme-locale-panel"]');
    triggers.forEach((btn) => {
      const walker = document.createTreeWalker(btn, NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walker.nextNode())) {
        if (/\b(EUR|USD|GBP|PLN|TRY|BRL|RON|CAD|JPY|KWD)\b/.test(node.nodeValue)) {
          node.nodeValue = node.nodeValue.replace(/\b(EUR|USD|GBP|PLN|TRY|BRL|RON|CAD|JPY|KWD)\b/, targetCode);
        }
      }
    });

    // Update footer currency text
    document.querySelectorAll('footer').forEach((el) => {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walker.nextNode())) {
        if (/\b(EUR|USD|GBP|PLN|TRY|BRL|RON|CAD|JPY|KWD)\b/.test(node.nodeValue)) {
          node.nodeValue = node.nodeValue.replace(/\b(EUR|USD|GBP|PLN|TRY|BRL|RON|CAD|JPY|KWD)\b/g, targetCode);
        }
      }
    });

    // Sync radio buttons inside locale popover
    const radio = document.querySelector(`#theme-locale-panel input[name="locale_currency"][value="${targetCode}"]`);
    if (radio) radio.checked = true;

    // Skip numeric conversion when page was already rendered in target currency
    if (BASE_CURRENCY === targetCode && !document.body.dataset.currencyConverted) {
      return;
    }
    document.body.dataset.currencyConverted = '1';

    // Convert text price nodes (caching original value on node)
    const priceRe = /(?:≈\s*)?(?:US\$|CA\$|R\$|KD\s?|zł\s?|lei\s?|€|\$|£|₺|¥)\s?(\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?)/g;
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => {
        const p = n.parentElement;
        if (!p) return NodeFilter.FILTER_REJECT;
        if (p.closest('#theme-locale-panel, script, style, textarea, input')) return NodeFilter.FILTER_REJECT;
        if (!n.nodeValue || !/[€$£₺¥]|zł|lei|KD|R\$|CA\$/.test(n.nodeValue)) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });

    const nodes = [];
    let cur;
    while ((cur = walker.nextNode())) nodes.push(cur);

    nodes.forEach((n) => {
      if (typeof n.__origText === 'undefined') {
        n.__origText = n.nodeValue;
      }
      n.nodeValue = n.__origText.replace(priceRe, (match, numStr) => {
        const raw = parseFloat(numStr.replace(/,/g, ''));
        if (isNaN(raw)) return match;
        const usd = raw / BASE_RATE;
        const prefix = targetCode === 'EUR' ? '' : '≈ ';
        return prefix + formatMoney(usd, targetCode);
      });
    });

    // Update purchase panel data-currency so app.js formats live selections in the chosen currency
    const panel = document.querySelector('[data-purchase-panel]');
    if (panel) {
      panel.setAttribute('data-currency', targetCode);
      panel.querySelectorAll('input[data-price]').forEach((inp) => {
        if (!inp.dataset.origPrice) inp.dataset.origPrice = inp.getAttribute('data-price');
        const usd = parseFloat(inp.dataset.origPrice) / BASE_RATE;
        inp.setAttribute('data-price', (usd * cfg.rate).toFixed(4));
      });
      const checked = panel.querySelector('input[name="variant"]:checked');
      if (checked) checked.dispatchEvent(new Event('change', { bubbles: true }));
    }
  };

  // Intercept locale switcher form submit
  const localeForm = document.querySelector('#theme-locale-panel form');
  if (localeForm) {
    localeForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const checked = localeForm.querySelector('input[name="locale_currency"]:checked');
      const code = checked ? checked.value : 'EUR';
      try { localStorage.setItem('hydro_currency', code); } catch {}
      document.cookie = `hydro_currency=${encodeURIComponent(code)}; path=/; max-age=31536000`;
      applyCurrencyToDOM(code);
      // Close popover cleanly
      const trigger = document.querySelector('[aria-controls="theme-locale-panel"]');
      if (trigger && trigger.getAttribute('aria-expanded') === 'true') {
        trigger.click();
      }
    });
  }

  // Apply stored currency immediately on load (default EUR to match live site)
  const initialCurrency = getStoredCurrency();
  applyCurrencyToDOM(initialCurrency);

  // Sync cart badge across page navigations
  fetch('/api/cart-state', { credentials: 'same-origin' })
    .then((r) => r.ok ? r.json() : null)
    .then((state) => {
      if (!state) return;
      document.querySelectorAll('[data-cart-count]').forEach((badge) => {
        badge.textContent = state.count ? String(state.count) : '';
        badge.hidden = !state.count;
      });
    })
    .catch(() => {});

  // Sync live Store Settings (announcement banner, Discord invite, maintenance mode)
  let __csUserRole = 'USER';
  let __csPublicSettings = null;
  const applyLiveStoreSettings = () => {
    if (!__csPublicSettings) return;
    const s = __csPublicSettings;
    const annBar = document.querySelector('.theme-announce');
    if (annBar) {
      if (s.announcement_enabled === false) {
        annBar.style.display = 'none';
      } else if (s.announcement_text) {
        annBar.style.display = '';
        const a = annBar.querySelector('a');
        if (a) {
          a.textContent = s.announcement_text;
          if (s.announcement_url) a.setAttribute('href', s.announcement_url);
        }
      }
    }
    if (s.discord_invite) {
      document.querySelectorAll('a[href*="discord.gg"], a[href*="discord.com/invite"]').forEach((el) => {
        el.setAttribute('href', s.discord_invite);
      });
    }
    const isAdmin = __csUserRole === 'ADMIN' || __csUserRole === 'STAFF';
    const isExemptPath = /^\/(login|register|admin)(\/|$)/i.test(window.location.pathname);
    if (s.maintenance_mode === true && !isAdmin && !isExemptPath) {
      if (!document.getElementById('cs-maint-overlay')) {
        const ov = document.createElement('div');
        ov.id = 'cs-maint-overlay';
        ov.style.cssText = 'position:fixed;inset:0;z-index:999999;background:#07080d;display:flex;align-items:center;justify-content:center;padding:24px;font-family:Inter,system-ui,sans-serif;color:#f4f3ef;text-align:center;';
        ov.innerHTML = `
          <div style="max-width:440px;background:#0e1017;border:1px solid rgba(77,163,255,.28);border-radius:18px;padding:32px;box-shadow:0 24px 64px rgba(0,0,0,.75);">
            <div style="width:46px;height:46px;border-radius:12px;background:rgba(77,163,255,.15);border:1px solid rgba(77,163,255,.4);color:#4da3ff;display:inline-flex;align-items:center;justify-content:center;font-weight:800;font-size:20px;margin-bottom:14px;">C</div>
            <h1 style="margin:0 0 8px;font-size:22px;font-weight:700;letter-spacing:-.02em;">${(s.store_name || 'SlickCheats').replace(/</g, '&lt;')} is in Maintenance</h1>
            <p style="margin:0 0 20px;font-size:14px;color:#8a8a91;line-height:1.5;">We are pushing updates to keep every product safe and undetected. Check back shortly.</p>
            <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;">
              ${s.discord_invite ? `<a href="${s.discord_invite.replace(/"/g, '&quot;')}" target="_blank" rel="noopener" style="height:40px;padding:0 18px;border-radius:10px;background:#4da3ff;color:#050810;font-weight:700;font-size:13.5px;display:inline-flex;align-items:center;text-decoration:none;">Join Discord</a>` : ''}
              <a href="/login/?next=/admin/" style="height:40px;padding:0 16px;border-radius:10px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.12);color:#f4f3ef;font-weight:600;font-size:13.5px;display:inline-flex;align-items:center;text-decoration:none;">Staff Login</a>
            </div>
          </div>`;
        document.body.appendChild(ov);
      }
    } else {
      document.getElementById('cs-maint-overlay')?.remove();
    }
  };

  fetch('/api/store/settings/public', { credentials: 'same-origin' })
    .then((r) => r.ok ? r.json() : null)
    .then((d) => {
      if (d && d.ok && d.settings) {
        __csPublicSettings = d.settings;
        applyLiveStoreSettings();
      }
    })
    .catch(() => {});

  // Sync live product stock & software status from Supabase key pool
  const statusToneClass = (st) => {
    const low = String(st || '').toLowerCase();
    if (low === 'undetected') return 'tone-st-undetected';
    if (low === 'testing') return 'tone-st-testing';
    if (low === 'updating' || low === 'maintenance') return 'tone-st-maintenance';
    if (low === 'risky' || low === 'down' || low === 'detected') return 'tone-st-down';
    return 'tone-st-undetected';
  };

  const applyStatusPill = (pill, st) => {
    if (!pill || !st) return;
    pill.classList.remove('tone-st-undetected', 'tone-st-testing', 'tone-st-maintenance', 'tone-st-down');
    pill.classList.add(statusToneClass(st));
    pill.innerHTML = `<i aria-hidden="true"></i>${st}`;
  };

  fetch('/api/store/live-status', { credentials: 'same-origin' })
    .then((r) => r.ok ? r.json() : null)
    .then((res) => {
      if (!res || !res.ok || !Array.isArray(res.products) || res.products.length === 0) return;

      const byRoute = new Map();
      const bySlug = new Map();
      let undetectedCount = 0;

      for (const p of res.products) {
        const normRoute = String(p.route || '').replace(/\/+$/, '').toLowerCase();
        if (normRoute) byRoute.set(normRoute, p);
        if (p.slug) bySlug.set(String(p.slug).toLowerCase(), p);
        if (String(p.software_status || '').toLowerCase() === 'undetected') undetectedCount++;
      }

      // 1. Sync mega-menu live status counter
      const megaCount = document.querySelector('.theme-mega-status-count');
      if (megaCount && res.products.length > 0) {
        megaCount.innerHTML = `<strong>${undetectedCount}</strong><span>of ${res.products.length} products</span>`;
      }

      // 2. Sync product cards & /status/ rows across storefront
      document.querySelectorAll('.theme-product-card, .theme-status-product').forEach((el) => {
        const link = el.querySelector('a[href*="/store/"]');
        if (!link) return;
        const href = (link.getAttribute('href') || '').replace(/\/+$/, '').toLowerCase();
        const prod = byRoute.get(href) || bySlug.get(href.split('/').pop() || '');
        if (!prod) return;
        const pill = el.querySelector('.theme-status-pill');
        if (pill && prod.software_status) {
          applyStatusPill(pill, prod.software_status);
        }
        if (el.classList.contains('theme-status-product') && prod.software_status) {
          el.setAttribute('data-status-key', prod.software_status.toLowerCase());
        }
      });

      // 3. Sync current Product Page live per-tier stock & software status
      const panel = document.querySelector('[data-purchase-panel]');
      if (!panel) return;
      const curPath = window.location.pathname.replace(/\/+$/, '').toLowerCase();
      const prodWrap = panel.closest('[data-product-id]');
      const prodSlug = (prodWrap?.getAttribute('data-product-id') || curPath.split('/').pop() || '').toLowerCase();
      const liveProd = byRoute.get(curPath) || bySlug.get(prodSlug);
      if (!liveProd) return;

      // Update main product page software status badge
      const headPill = document.querySelector('.theme-product-head .theme-status-pill, .theme-product-meta .theme-status-pill, main .theme-status-pill');
      if (headPill && liveProd.software_status) {
        applyStatusPill(headPill, liveProd.software_status);
      }

      // Match each variant radio to its DB tier live stock count
      const dbTiers = Array.isArray(liveProd.tiers) ? liveProd.tiers : [];
      const stockEl = panel.querySelector('[data-purchase-stock]');
      const buyBtn = panel.querySelector('[data-order-buy]');
      const addBtn = panel.querySelector('[data-order-add]');

      const normLbl = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
      const radios = Array.from(panel.querySelectorAll('input[name="variant"]'));

      radios.forEach((inp, idx) => {
        const extId = String(inp.value || '');
        const lbl = normLbl(inp.getAttribute('data-label'));
        const tier = dbTiers.find((t) => String(t.external_id || '') === extId)
          || dbTiers.find((t) => normLbl(t.label) === lbl)
          || dbTiers[idx];
        if (!tier) return;

        const avail = Math.max(0, parseInt(tier.available_stock, 10) || 0);
        inp.setAttribute('data-max', String(avail));
        if (avail === 0) {
          inp.setAttribute('data-left-text', 'Out of stock');
          inp.setAttribute('data-low', '');
          inp.dataset.liveStock = '0';
        } else if (avail <= 5) {
          inp.setAttribute('data-left-text', `Only ${avail} left`);
          inp.setAttribute('data-low', '');
          inp.dataset.liveStock = String(avail);
        } else {
          inp.setAttribute('data-left-text', `In stock · ${avail} available`);
          inp.removeAttribute('data-low');
          inp.dataset.liveStock = String(avail);
        }
      });

      const refreshSelectedStock = () => {
        const sel = panel.querySelector('input[name="variant"]:checked');
        if (!sel) return;
        const avail = parseInt(sel.dataset.liveStock ?? sel.getAttribute('data-max') ?? '1', 10);
        const text = sel.getAttribute('data-left-text') || (avail > 0 ? `In stock · ${avail} available` : 'Out of stock');
        if (stockEl) {
          stockEl.textContent = text;
          stockEl.style.color = avail === 0 ? '#ef6351' : (avail <= 5 ? '#e9b761' : '#34d399');
        }
        const disabled = avail <= 0 || String(liveProd.status || '').toLowerCase() === 'out of stock';
        if (buyBtn) {
          buyBtn.disabled = disabled;
          buyBtn.style.opacity = disabled ? '0.45' : '';
        }
        if (addBtn) {
          addBtn.disabled = disabled;
          addBtn.style.opacity = disabled ? '0.45' : '';
        }
      };

      radios.forEach((inp) => inp.addEventListener('change', refreshSelectedStock));
      const checked = panel.querySelector('input[name="variant"]:checked');
      if (checked) {
        checked.dispatchEvent(new Event('change', { bubbles: true }));
        refreshSelectedStock();
      }
    })
    .catch(() => {});

  // Sync Supabase Auth state into navbar (SlickCheats blue) & checkout email prefill
  let __csCurrentUser = null;
  fetch('/api/auth/me', { credentials: 'same-origin' })
    .then((r) => r.ok ? r.json() : null)
    .then((auth) => {
      if (!auth || !auth.authenticated || !auth.user) return;
      const u = auth.user;
      __csCurrentUser = u;
      __csUserRole = (u.role || 'USER').toUpperCase();
      applyLiveStoreSettings();
      if (window.CoreSupportWidget && typeof window.CoreSupportWidget.setUser === 'function') {
        window.CoreSupportWidget.setUser(u);
      }
      const initial = (u.username || u.email || 'C')[0].toUpperCase();
      const balNum = typeof u.balance === 'number' ? u.balance : 0;
      const activeCur = getStoredCurrency();
      const balFmt = formatMoney(balNum / (CURRENCIES.EUR.rate), activeCur);
      const joinedShort = u.created_at
        ? new Date(u.created_at).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })
        : 'Nov 2026';

      if (!document.getElementById('cs-user-menu-css')) {
        const st = document.createElement('style');
        st.id = 'cs-user-menu-css';
        st.textContent = `
          .cs-um-wrap { position: relative; display: inline-flex; align-items: center; }
          .cs-um-trigger {
            display: inline-flex !important; align-items: center !important; justify-content: center !important;
            gap: 8px !important; height: 38px !important; width: auto !important; min-width: 0 !important;
            padding: 4px 11px 4px 5px !important; margin: 0 !important; border-radius: 999px !important;
            background: #141418 !important; border: 1px solid rgba(255,255,255,.12) !important;
            color: #f4f3ef !important; font-family: Inter, system-ui, sans-serif !important;
            font-size: 13.5px !important; font-weight: 600 !important; line-height: 1 !important;
            white-space: nowrap !important; cursor: pointer;
            transition: border-color .15s, background .15s;
          }
          .cs-um-trigger:hover, .cs-um-wrap.is-open .cs-um-trigger {
            border-color: rgba(77,163,255,.5) !important; background: #191a20 !important;
          }
          .cs-um-av-sm {
            position: relative; width: 28px; height: 28px; border-radius: 50%; flex-shrink: 0;
            background: linear-gradient(135deg, #6ab8ff, #2272eb); color: #06101f;
            display: flex; align-items: center; justify-content: center;
            font-weight: 800; font-size: 13px; line-height: 1; padding-top: 0.5px;
          }
          .cs-um-av-sm::after, .cs-um-av-lg::after {
            content: ""; position: absolute; right: -1px; bottom: -1px;
            width: 8px; height: 8px; border-radius: 50%;
            background: #34d399; border: 2px solid #141418;
          }
          .cs-um-chev { width: 14px; height: 14px; flex-shrink: 0; color: #8a8a91; transition: transform .18s; display: block; }
          .cs-um-wrap.is-open .cs-um-chev { transform: rotate(180deg); color: #f4f3ef; }

          .cs-um-pop {
            position: absolute; top: calc(100% + 10px); right: 0; width: 348px; z-index: 9998;
            background: #101012; border: 1px solid rgba(255,255,255,.1); border-radius: 24px;
            padding: 12px; box-shadow: 0 28px 70px rgba(0,0,0,.78), 0 0 0 1px rgba(77,163,255,.08);
            display: none; flex-direction: column; gap: 10px;
            font-family: Inter, system-ui, sans-serif;
          }
          .cs-um-pop::before {
            content: ""; position: absolute; top: 0; left: 22%; right: 22%; height: 1px;
            background: linear-gradient(90deg, transparent, #4da3ff, transparent);
          }
          .cs-um-wrap.is-open .cs-um-pop { display: flex; animation: csUmPop .18s cubic-bezier(.22,1,.36,1); }
          @keyframes csUmPop { from { opacity: 0; transform: translateY(-6px) scale(.98); } to { opacity: 1; transform: none; } }

          .cs-um-head, .cs-um-head:hover {
            display: flex; align-items: center; justify-content: space-between; gap: 12px;
            padding: 12px 14px; border-radius: 16px; text-decoration: none; color: #f4f3ef !important;
            background: radial-gradient(rgba(255,255,255,.08) 1px, transparent 1px) 0 0 / 12px 12px, #16171b;
            border: 1px solid rgba(255,255,255,.06);
            transition: border-color .15s;
          }
          .cs-um-head:hover { border-color: rgba(77,163,255,.45); }
          .cs-um-head-l { display: flex; align-items: center; gap: 12px; }
          .cs-um-av-lg {
            position: relative; width: 44px; height: 44px; border-radius: 13px;
            background: linear-gradient(135deg, #6ab8ff, #2272eb); color: #06101f;
            display: grid; place-items: center; font-weight: 800; font-size: 20px;
          }
          .cs-um-av-lg::after { width: 10px; height: 10px; border-color: #16171b; }
          .cs-um-name { color: #f4f3ef; font-size: 15.5px; font-weight: 700; line-height: 1.2; }
          .cs-um-role { display: flex; align-items: center; gap: 6px; margin-top: 3px; font-size: 12.5px; color: #8a8a91; }
          .cs-um-role i { width: 6px; height: 6px; border-radius: 50%; background: #4da3ff; display: inline-block; }

          .cs-um-bal {
            display: flex; align-items: center; justify-content: space-between; gap: 12px;
            padding: 14px 16px; border-radius: 16px; background: #16171b;
            border: 1px solid rgba(255,255,255,.06);
          }
          .cs-um-bal small { display: block; font-size: 12px; color: #8a8a91; }
          .cs-um-bal strong { display: block; font-size: 24px; font-weight: 800; color: #4da3ff; letter-spacing: -0.02em; font-variant-numeric: tabular-nums; margin-top: 2px; }
          .cs-um-add {
            display: inline-flex; align-items: center; justify-content: center; gap: 6px;
            height: 40px; padding: 0 16px; border-radius: 12px;
            background: #f4f3ef !important; color: #0a0a0c !important; border: 0;
            font-size: 13.5px; font-weight: 700; text-decoration: none; cursor: pointer;
            white-space: nowrap; transition: background .15s, transform .15s, box-shadow .15s;
          }
          .cs-um-add:hover, .cs-um-add:focus-visible {
            background: #ffffff !important; color: #06101f !important;
            transform: translateY(-1px); box-shadow: 0 6px 18px rgba(77,163,255,.25);
          }

          .cs-um-row-btn {
            display: flex; align-items: center; gap: 11px; padding: 13px 14px;
            border-radius: 14px; background: #16171b; border: 1px solid rgba(255,255,255,.055);
            color: #f4f3ef !important; font-size: 14px; font-weight: 600; text-decoration: none;
            transition: background .15s, border-color .15s;
          }
          .cs-um-row-btn:hover { background: #1d1e24; border-color: rgba(77,163,255,.35); color: #ffffff !important; }

          .cs-um-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; }
          .cs-um-tile {
            display: flex; flex-direction: column; align-items: flex-start; gap: 12px;
            padding: 14px; border-radius: 15px; background: #16171b;
            border: 1px solid rgba(255,255,255,.055); color: #f4f3ef !important;
            font-size: 13.5px; font-weight: 600; text-decoration: none;
            transition: background .15s, border-color .15s;
          }
          .cs-um-tile:hover { background: #1d1e24; border-color: rgba(77,163,255,.38); color: #ffffff !important; }

          .cs-um-foot-row { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
          .cs-um-mini {
            display: inline-flex; align-items: center; justify-content: center; gap: 7px;
            height: 40px; padding: 0 12px; border-radius: 12px; white-space: nowrap;
            background: #16171b; border: 1px solid rgba(255,255,255,.055);
            color: #b2b2b7 !important; font-size: 12.5px; font-weight: 600; text-decoration: none; cursor: pointer;
            transition: background .15s, border-color .15s, color .15s;
          }
          .cs-um-mini:hover { background: #1d1e24; border-color: rgba(255,255,255,.14); color: #f4f3ef !important; }
          .cs-um-mini.is-out { color: #e86a56 !important; }
          .cs-um-mini.is-out:hover { border-color: rgba(232,106,86,.45); background: rgba(232,106,86,.1); color: #ff8573 !important; }

          .cs-um-since { text-align: center; font-size: 12px; color: #6e6e76; padding: 2px 0 4px; }
        `;
        document.head.appendChild(st);
      }

      document.querySelectorAll('header a[href="/login/"]').forEach((btn) => {
        const wrap = document.createElement('div');
        wrap.className = 'cs-um-wrap';
        wrap.innerHTML = `
          <button type="button" class="cs-um-trigger" aria-expanded="false">
            <span class="cs-um-av-sm">${initial}</span>
            <span>${u.username}</span>
            <svg class="cs-um-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m6 9 6 6 6-6"/></svg>
          </button>
          <div class="cs-um-pop" role="menu">
            <a class="cs-um-head" href="/account/">
              <div class="cs-um-head-l">
                <span class="cs-um-av-lg">${initial}</span>
                <div>
                  <div class="cs-um-name">${u.username}</div>
                  <div class="cs-um-role"><i></i><span>Members</span></div>
                </div>
              </div>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#8a8a91" stroke-width="2"><path d="m9 18 6-6-6-6"/></svg>
            </a>

            <div class="cs-um-bal">
              <div>
                <small>Balance</small>
                <strong>${balFmt}</strong>
              </div>
              <a class="cs-um-add" href="/account/?topup=1">+ Add funds</a>
            </div>

            <a class="cs-um-row-btn" href="/account/">
              <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke-width="1.9"><rect x="3" y="3" width="7" height="7" rx="2" stroke="#dcdcdf"/><rect x="14" y="3" width="7" height="7" rx="2" stroke="#4da3ff"/><rect x="3" y="14" width="7" height="7" rx="2" stroke="#dcdcdf"/><rect x="14" y="14" width="7" height="7" rx="2" stroke="#4da3ff"/></svg>
              <span>My Account</span>
            </a>
            ${(u.role === 'ADMIN' || u.role === 'STAFF') ? `
            <a class="cs-um-row-btn" href="/admin/" style="background:rgba(77,163,255,.12);border-color:rgba(77,163,255,.4);">
              <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="#4da3ff" stroke-width="1.9"><path d="M12 2 3 7v6c0 5.5 3.8 10.7 9 12 5.2-1.3 9-6.5 9-12V7l-9-5Z"/><path d="m9 12 2 2 4-4"/></svg>
              <span>Admin Panel</span>
              <span style="margin-left:auto;font-size:10.5px;font-weight:800;padding:2px 7px;border-radius:6px;background:#4da3ff;color:#06101f;">${u.role}</span>
            </a>` : ''}

            <div class="cs-um-grid">
              <a class="cs-um-tile" href="/account/?tab=orders">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke-width="1.8"><path d="M5 3h14v18l-2.5-1.5L14 21l-2-1.5L10 21l-2.5-1.5L5 21V3Z" stroke="#dcdcdf"/><path d="M9 8h6M9 12h4" stroke="#4da3ff" stroke-linecap="round"/></svg>
                <span>Your orders</span>
              </a>
              <a class="cs-um-tile" href="/account/?tab=keys">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke-width="1.8"><circle cx="15" cy="9" r="4" stroke="#4da3ff"/><path d="M12.2 11.8 4 20h3v-2h2v-2h2l1.2-1.2" stroke="#dcdcdf" stroke-linecap="round" stroke-linejoin="round"/></svg>
                <span>License keys</span>
              </a>
              <a class="cs-um-tile" href="/account/?tab=guides">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke-width="1.8"><path d="M2 5.5A2.5 2.5 0 0 1 4.5 3H12v17H4.5A2.5 2.5 0 0 0 2 22.5V5.5Z" stroke="#dcdcdf"/><path d="M22 5.5A2.5 2.5 0 0 0 19.5 3H12v17h7.5a2.5 2.5 0 0 1 2.5 2.5V5.5Z" stroke="#4da3ff"/></svg>
                <span>Guides</span>
              </a>
              <a class="cs-um-tile" href="/account/?tab=support">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke-width="1.8"><path d="M4 13a8 8 0 0 1 16 0" stroke="#4da3ff"/><rect x="3" y="13" width="4" height="6" rx="2" stroke="#dcdcdf"/><rect x="17" y="13" width="4" height="6" rx="2" stroke="#dcdcdf"/></svg>
                <span>Get support</span>
              </a>
            </div>

            <div class="cs-um-foot-row">
              <a class="cs-um-mini" href="/account/?tab=settings">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/></svg>
                <span>Account settings</span>
              </a>
              <button type="button" class="cs-um-mini is-out" data-cs-signout>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/></svg>
                <span>Sign out</span>
              </button>
            </div>

            <div class="cs-um-since">Member since ${joinedShort}</div>
          </div>
        `;
        btn.replaceWith(wrap);

        const trig = wrap.querySelector('.cs-um-trigger');
        trig.addEventListener('click', (e) => {
          e.stopPropagation();
          const open = !wrap.classList.contains('is-open');
          wrap.classList.toggle('is-open', open);
          trig.setAttribute('aria-expanded', String(open));
        });
        document.addEventListener('click', (e) => {
          if (!wrap.contains(e.target)) {
            wrap.classList.remove('is-open');
            trig.setAttribute('aria-expanded', 'false');
          }
        });
        wrap.querySelector('.cs-um-add')?.addEventListener('click', (e) => {
          const modal = document.getElementById('cs-topup-modal');
          if (modal) {
            e.preventDefault();
            wrap.classList.remove('is-open');
            trig.setAttribute('aria-expanded', 'false');
            modal.classList.add('is-open');
          }
        });
        wrap.querySelector('[data-cs-signout]').addEventListener('click', async () => {
          await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' });
          window.location.href = '/';
        });
      });

      // Prefill email on checkout page
      const coEmail = document.getElementById('cs-email');
      if (coEmail && !coEmail.value) {
        coEmail.value = u.email;
        coEmail.dispatchEvent(new Event('input', { bubbles: true }));
      }
    })
    .catch(() => {});

  // 1:1 Hydro-style SlickCheats Support Ticket Widget (Electric Blue, NO General Chat, Live Supabase Tickets)
  const mountLocalSupportChat = () => {
    if (document.getElementById('hydrochat-local-root')) return;
    if (window.location.pathname.startsWith('/admin')) return;

    const root = document.createElement('div');
    root.id = 'hydrochat-local-root';
    root.innerHTML = `
      <style>
        #hydrochat-local-root { position: fixed; right: 20px; bottom: 20px; z-index: 9999; font-family: Inter, system-ui, -apple-system, sans-serif; }
        #hydrochat-local-root *, #hydrochat-local-root *::before, #hydrochat-local-root *::after { box-sizing: border-box; }
        .hc-fab {
          position: relative; width: 56px; height: 56px; border-radius: 17px; border: 0; cursor: pointer;
          background: linear-gradient(135deg, #7cc2ff 0%, #4da3ff 52%, #1d6be6 100%);
          color: #06101f; display: grid; place-items: center; padding: 0; text-align: center;
          box-shadow: 0 12px 32px rgba(0,0,0,.6), 0 0 0 1px rgba(124,194,255,.45), 0 8px 26px rgba(77,163,255,.32);
          transition: transform .18s cubic-bezier(.22,1,.36,1), box-shadow .18s ease;
        }
        .hc-fab:hover { transform: translateY(-2px) scale(1.03); box-shadow: 0 16px 38px rgba(0,0,0,.68), 0 0 0 1px rgba(124,194,255,.75), 0 10px 30px rgba(77,163,255,.42); }
        .hc-fab svg { width: 25px; height: 25px; fill: none; stroke: #06101f; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
        .hc-fab-badge {
          position: absolute; top: -5px; right: -5px; min-width: 20px; height: 20px; padding: 0 6px;
          border-radius: 999px; background: #ef6351; color: #fff; font-size: 11px; font-weight: 700;
          display: inline-flex; align-items: center; justify-content: center; border: 2px solid #0a0a0c;
        }
        .hc-fab-badge[hidden] { display: none; }

        .hc-panel {
          position: fixed; right: 20px; bottom: 88px; width: min(388px, calc(100vw - 28px));
          max-height: min(630px, calc(100vh - 110px));
          background: #0d0f14; border: 1px solid rgba(255,255,255,.09); border-radius: 22px; overflow: hidden;
          box-shadow: 0 30px 80px rgba(0,0,0,.82), 0 0 0 1px rgba(77,163,255,.08);
          display: none; flex-direction: column;
        }
        .hc-panel.is-open { display: flex; animation: hcPop .22s cubic-bezier(.22,1,.36,1); }
        @keyframes hcPop { from { opacity: 0; transform: translateY(10px) scale(.97); } to { opacity: 1; transform: none; } }

        .hc-head {
          padding: 15px 18px; background: #12141b; border-bottom: 1px solid rgba(255,255,255,.07);
          display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-shrink: 0;
        }
        .hc-brand { display: flex; align-items: center; gap: 12px; min-width: 0; }
        .hc-logo {
          width: 38px; height: 38px; border-radius: 11px; flex-shrink: 0;
          background: rgba(77,163,255,.12); border: 1px solid rgba(77,163,255,.35);
          box-shadow: 0 0 18px rgba(77,163,255,.2);
          display: grid; place-items: center;
        }
        .hc-logo svg { width: 24px; height: 24px; display: block; }
        .hc-title { color: #f4f5f8; font-size: 14.5px; font-weight: 700; line-height: 1.25; letter-spacing: -0.015em; }
        .hc-sub { color: #8c92a0; font-size: 12px; display: flex; align-items: center; gap: 6px; margin-top: 2px; }
        .hc-dot { width: 7px; height: 7px; border-radius: 50%; background: #34d399; box-shadow: 0 0 8px #34d399; flex-shrink: 0; }
        .hc-close {
          background: transparent; border: 0; color: #8c92a0; cursor: pointer; width: 32px; height: 32px;
          border-radius: 9px; display: grid; place-items: center; padding: 0; transition: background .15s, color .15s;
        }
        .hc-close:hover { background: rgba(255,255,255,.07); color: #f4f5f8; }

        .hc-stage {
          padding: 20px 18px 16px; overflow-y: auto; flex: 1; display: flex; flex-direction: column; gap: 12px;
          background: #0d0f14;
        }
        .hc-greet { margin: 2px 0 8px; }
        .hc-greet-hi { color: #f4f5f8; font-size: 25px; font-weight: 750; letter-spacing: -0.03em; line-height: 1.18; }
        .hc-greet-sub { color: #7e8494; font-size: 25px; font-weight: 650; letter-spacing: -0.03em; line-height: 1.18; }

        .hc-cta-card {
          width: 100%; text-align: left; cursor: pointer; padding: 16px 16px 16px 18px;
          border-radius: 16px; border: 1px solid rgba(77,163,255,.28);
          background: linear-gradient(135deg, rgba(77,163,255,.1) 0%, rgba(29,107,230,.04) 100%);
          display: flex; align-items: center; justify-content: space-between; gap: 14px;
          transition: border-color .16s, background .16s, transform .14s;
        }
        .hc-cta-card:hover { border-color: rgba(124,194,255,.55); background: linear-gradient(135deg, rgba(77,163,255,.15) 0%, rgba(29,107,230,.07) 100%); transform: translateY(-1px); }
        .hc-cta-title { color: #f4f5f8; font-size: 15px; font-weight: 700; margin-bottom: 3px; }
        .hc-cta-meta { color: #8c92a0; font-size: 12.5px; }
        .hc-cta-meta strong { color: #e2e6f0; font-weight: 600; }
        .hc-cta-arrow {
          width: 42px; height: 42px; border-radius: 12px; flex-shrink: 0;
          background: linear-gradient(135deg, #7cc2ff 0%, #4da3ff 55%, #1d6be6 100%);
          color: #06101f; display: grid; place-items: center;
          box-shadow: 0 6px 18px rgba(77,163,255,.32);
        }

        .hc-card {
          border-radius: 16px; background: #13151c; border: 1px solid rgba(255,255,255,.07);
          padding: 15px 16px;
        }
        .hc-empty-row { display: flex; align-items: center; gap: 13px; }
        .hc-empty-ico {
          width: 40px; height: 40px; border-radius: 11px; flex-shrink: 0;
          background: #1a1d26; border: 1px solid rgba(255,255,255,.07);
          color: #8c92a0; display: grid; place-items: center;
        }
        .hc-card-title { color: #f4f5f8; font-size: 14px; font-weight: 700; line-height: 1.3; }
        .hc-card-sub { color: #8c92a0; font-size: 12.5px; line-height: 1.4; margin-top: 2px; }

        .hc-online-card { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
        .hc-online-left { display: flex; align-items: center; gap: 11px; }
        .hc-staff-av {
          position: relative; width: 38px; height: 38px; border-radius: 11px; flex-shrink: 0;
          background: linear-gradient(135deg, #7cc2ff, #4da3ff, #1d6be6);
          color: #06101f; font-weight: 800; font-size: 16px; display: grid; place-items: center;
        }
        .hc-staff-av i {
          position: absolute; right: -2px; bottom: -2px; width: 11px; height: 11px; border-radius: 50%;
          background: #34d399; border: 2px solid #13151c;
        }
        .hc-privacy {
          display: flex; align-items: center; justify-content: center; gap: 6px;
          color: #666c7a; font-size: 11.5px; margin-top: 4px; text-align: center;
        }

        .hc-tlist { display: flex; flex-direction: column; gap: 8px; }
        .hc-tlist-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 4px; }
        .hc-tlist-head span { font-size: 11.5px; font-weight: 700; text-transform: uppercase; letter-spacing: .05em; color: #7e8494; }
        .hc-titem {
          width: 100%; text-align: left; cursor: pointer; padding: 12px 13px; border-radius: 13px;
          background: #13151c; border: 1px solid rgba(255,255,255,.07); color: #f4f5f8;
          display: flex; flex-direction: column; gap: 5px; transition: border-color .15s, background .15s;
        }
        .hc-titem:hover { border-color: rgba(77,163,255,.4); background: #171a23; }
        .hc-titem-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
        .hc-titem-subj { font-size: 13.5px; font-weight: 650; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .hc-titem-prev { font-size: 12px; color: #8c92a0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .hc-titem-meta { display: flex; align-items: center; justify-content: space-between; font-size: 11px; color: #6c7280; }
        .hc-pill {
          font-size: 10.5px; font-weight: 700; padding: 2px 8px; border-radius: 999px; white-space: nowrap; flex-shrink: 0;
          border: 1px solid rgba(255,255,255,.1); background: rgba(255,255,255,.05); color: #cfd3dc;
        }
        .hc-pill.is-open { background: rgba(77,163,255,.14); border-color: rgba(77,163,255,.35); color: #7cc2ff; }
        .hc-pill.is-answered { background: rgba(52,211,153,.14); border-color: rgba(52,211,153,.35); color: #34d399; }
        .hc-pill.is-waiting { background: rgba(233,183,97,.14); border-color: rgba(233,183,97,.35); color: #e9b761; }
        .hc-pill.is-closed { background: rgba(255,255,255,.05); border-color: rgba(255,255,255,.1); color: #7e8494; }

        .hc-subbar {
          display: flex; align-items: center; justify-content: space-between; gap: 8px;
          padding: 10px 14px; background: #101218; border-bottom: 1px solid rgba(255,255,255,.07); flex-shrink: 0;
        }
        .hc-back {
          background: transparent; border: 0; color: #9aa0ae; font-size: 12.5px; font-weight: 600;
          cursor: pointer; display: inline-flex; align-items: center; gap: 5px; padding: 4px 6px; border-radius: 7px;
        }
        .hc-back:hover { background: rgba(255,255,255,.06); color: #f4f5f8; }

        .hc-form { display: flex; flex-direction: column; gap: 11px; }
        .hc-label { display: block; font-size: 11.5px; font-weight: 650; color: #b5bac7; margin-bottom: 5px; }
        .hc-input, .hc-select, .hc-textarea {
          width: 100% !important; max-width: none !important; background: #13151c !important;
          border: 1px solid rgba(255,255,255,.11) !important; border-radius: 11px !important;
          padding: 10px 12px !important; color: #f4f5f8 !important; font-family: inherit; font-size: 13px !important;
          outline: none;
        }
        .hc-input:focus, .hc-select:focus, .hc-textarea:focus { border-color: #4da3ff !important; box-shadow: 0 0 0 3px rgba(77,163,255,.15); }
        .hc-textarea { min-height: 98px; resize: vertical; line-height: 1.45; }
        .hc-btn-primary {
          width: 100%; height: 42px; border-radius: 11px; border: 0; cursor: pointer; text-align: center;
          background: linear-gradient(135deg, #7cc2ff 0%, #4da3ff 55%, #1d6be6 100%);
          color: #06101f; font-weight: 700; font-size: 13.5px; display: inline-flex; align-items: center; justify-content: center; gap: 6px;
          text-decoration: none;
        }
        .hc-btn-primary:hover { filter: brightness(1.06); }
        .hc-btn-primary:disabled { opacity: .55; cursor: not-allowed; }
        .hc-err { color: #ff8e7e; font-size: 12px; min-height: 16px; }

        .hc-thread { padding: 14px 16px; overflow-y: auto; flex: 1; display: flex; flex-direction: column; gap: 10px; min-height: 240px; max-height: 360px; }
        .hc-bubble { max-width: 86%; padding: 10px 13px; border-radius: 14px; font-size: 13px; line-height: 1.45; white-space: normal; }
        .hc-btext { white-space: pre-wrap; word-break: break-word; }
        .hc-bubble.is-user { align-self: flex-end; background: #4da3ff; color: #06101f; font-weight: 500; border-bottom-right-radius: 4px; }
        .hc-bubble.is-staff { align-self: flex-start; background: #161922; color: #e8ebf2; border: 1px solid rgba(77,163,255,.24); border-bottom-left-radius: 4px; }
        .hc-bmeta { font-size: 11px; opacity: .78; margin-bottom: 4px; display: flex; align-items: center; gap: 6px; font-weight: 650; line-height: 1.2; }
        .hc-staff-tag { background: rgba(77,163,255,.2); color: #7cc2ff; padding: 1px 6px; border-radius: 5px; font-size: 9.5px; letter-spacing: .04em; text-transform: uppercase; }
        .hc-syslog {
          align-self: center; max-width: 94%; padding: 6px 12px; border-radius: 999px;
          background: rgba(255,255,255,.04); border: 1px solid rgba(255,255,255,.09);
          color: #9aa0ae; font-size: 11.5px; font-weight: 550; text-align: center; line-height: 1.35;
          display: inline-flex; align-items: center; gap: 6px; margin: 2px 0;
        }
        .hc-syslog.is-closed { background: rgba(52,211,153,.09); border-color: rgba(52,211,153,.28); color: #6ee7b7; }
        .hc-syslog.is-waiting { background: rgba(233,183,97,.09); border-color: rgba(233,183,97,.28); color: #f3cc7a; }
        .hc-syslog-time { opacity: .65; font-size: 10.5px; }
        .hc-closed-foot {
          padding: 13px 14px; background: #11131a; border-top: 1px solid rgba(255,255,255,.07);
          display: flex; flex-direction: column; gap: 9px; flex-shrink: 0; text-align: center;
        }
        .hc-closed-note { font-size: 12px; color: #8c92a0; }
        .hc-closed-actions { display: flex; gap: 8px; }
        .hc-btn-ghost {
          height: 40px; padding: 0 13px; border-radius: 11px; border: 1px solid rgba(255,255,255,.12);
          background: rgba(255,255,255,.04); color: #cfd3dc; font-size: 12.5px; font-weight: 650;
          cursor: pointer; white-space: nowrap;
        }
        .hc-btn-ghost:hover { background: rgba(255,255,255,.08); color: #fff; }
        .hc-foot { padding: 11px 12px; background: #11131a; border-top: 1px solid rgba(255,255,255,.07); display: flex; gap: 8px; flex-shrink: 0; }
        .hc-send {
          background: #4da3ff; color: #06101f; border: 0; border-radius: 10px; padding: 0 14px;
          font-weight: 700; font-size: 13px; cursor: pointer; flex-shrink: 0;
        }
        .hc-send:disabled { opacity: .5; }
      </style>

      <div class="hc-panel" id="hc-panel" role="dialog" aria-label="SlickCheats Support">
        <div class="hc-head">
          <div class="hc-brand">
            <div class="hc-logo" aria-hidden="true" style="padding:0;overflow:hidden;border:0;background:transparent;">
              <img src="/assets/slick-logo.svg?v=1" alt="" style="width:38px;height:38px;display:block;border-radius:11px;" />
            </div>
            <div>
              <div class="hc-title">SlickCheats Support</div>
              <div class="hc-sub"><span class="hc-dot"></span>Online · typical reply under 5 minutes</div>
            </div>
          </div>
          <button type="button" class="hc-close" id="hc-close" aria-label="Minimize support">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>
          </button>
        </div>
        <div id="hc-view-host" style="display:flex;flex-direction:column;flex:1;min-height:0;"></div>
      </div>

      <button type="button" class="hc-fab" id="hc-fab" aria-label="Open SlickCheats Support">
        <svg viewBox="0 0 24 24"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>
        <span class="hc-fab-badge" id="hc-fab-badge" hidden>0</span>
      </button>
    `;
    document.body.appendChild(root);

    const panel = document.getElementById('hc-panel');
    const fab = document.getElementById('hc-fab');
    const closeBtn = document.getElementById('hc-close');
    const host = document.getElementById('hc-view-host');
    const fabBadge = document.getElementById('hc-fab-badge');

    const escH = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const relTime = (iso) => {
      if (!iso) return '';
      const sec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
      if (sec < 60) return 'just now';
      if (sec < 3600) return `${Math.floor(sec / 60)}m ago`;
      if (sec < 86400) return `${Math.floor(sec / 3600)}h ago`;
      return `${Math.floor(sec / 86400)}d ago`;
    };
    const pillClass = (st) => {
      const low = String(st || '').toLowerCase();
      if (low === 'answered') return 'is-answered';
      if (low === 'waiting') return 'is-waiting';
      if (low === 'closed') return 'is-closed';
      return 'is-open';
    };

    let state = {
      view: 'home', // 'home' | 'new' | 'thread'
      user: __csCurrentUser,
      tickets: [],
      orders: [],
      activeTicket: null,
      messages: [],
      loaded: false,
      pollTimer: null,
    };

    const stopPolling = () => {
      if (state.pollTimer) { clearInterval(state.pollTimer); state.pollTimer = null; }
    };

    const updateBadge = () => {
      const unread = state.tickets.filter((t) => t.unread_by_user && t.status !== 'Closed').length;
      fabBadge.textContent = String(unread);
      fabBadge.hidden = unread <= 0;
    };

    const fetchTickets = async () => {
      if (!state.user) return;
      try {
        const r = await fetch('/api/tickets', { credentials: 'same-origin' });
        if (!r.ok) return;
        const d = await r.json();
        if (d.ok) {
          state.tickets = d.tickets || [];
          state.orders = d.orders || [];
          state.loaded = true;
          updateBadge();
        }
      } catch {}
    };

    const renderHome = () => {
      stopPolling();
      state.view = 'home';
      const firstName = state.user?.username || (state.user?.email ? state.user.email.split('@')[0] : 'there');

      const ticketsBlock = !state.user
        ? `<div class="hc-card">
             <div class="hc-empty-row">
               <div class="hc-empty-ico">
                 <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>
               </div>
               <div>
                 <div class="hc-card-title">Sign in to view tickets</div>
                 <div class="hc-card-sub">Log in to open a private ticket and track replies.</div>
               </div>
             </div>
           </div>`
        : state.tickets.length === 0
          ? `<div class="hc-card">
               <div class="hc-empty-row">
                 <div class="hc-empty-ico">
                   <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>
                 </div>
                 <div>
                   <div class="hc-card-title">No tickets yet</div>
                   <div class="hc-card-sub">Open one and the team will reply right here.</div>
                 </div>
               </div>
             </div>`
          : `<div class="hc-tlist">
               <div class="hc-tlist-head"><span>Your tickets (${state.tickets.length})</span></div>
               ${state.tickets.slice(0, 6).map((t) => `
                 <button type="button" class="hc-titem" data-open-ticket="${escH(t.id)}">
                   <div class="hc-titem-top">
                     <span class="hc-titem-subj">${t.unread_by_user ? '<span style="display:inline-block;width:7px;height:7px;border-radius:50%;background:#4da3ff;margin-right:6px;"></span>' : ''}${escH(t.subject)}</span>
                     <span class="hc-pill ${pillClass(t.status)}">${escH(t.status)}</span>
                   </div>
                   <div class="hc-titem-prev">${escH(t.last_message_preview || t.category)}</div>
                   <div class="hc-titem-meta"><span>${escH(t.ticket_number || '')} · ${escH(t.category)}</span><span>${relTime(t.updated_at)}</span></div>
                 </button>
               `).join('')}
             </div>`;

      host.innerHTML = `
        <div class="hc-stage">
          <div class="hc-greet">
            <div class="hc-greet-hi">Hi ${escH(firstName)},</div>
            <div class="hc-greet-sub">how can we help?</div>
          </div>

          <button type="button" class="hc-cta-card" id="hc-open-new">
            <div>
              <div class="hc-cta-title">Open a ticket</div>
              <div class="hc-cta-meta">Typical reply time · <strong>under 5 minutes</strong></div>
            </div>
            <span class="hc-cta-arrow" aria-hidden="true">
              <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14m-6-6 6 6-6 6"/></svg>
            </span>
          </button>

          ${ticketsBlock}

          <div class="hc-card hc-online-card">
            <div class="hc-online-left">
              <span class="hc-dot"></span>
              <div>
                <div class="hc-card-title">Support is online</div>
                <div class="hc-card-sub">SlickCheats is ready to answer your tickets</div>
              </div>
            </div>
            <div class="hc-staff-av" aria-hidden="true" style="background:transparent;padding:0;overflow:visible;"><img src="/assets/slick-logo.svg?v=1" alt="" style="width:38px;height:38px;display:block;border-radius:11px;" /><i></i></div>
          </div>

          <div class="hc-privacy">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
            <span>Only you and the support team can read your tickets</span>
          </div>
        </div>
      `;

      document.getElementById('hc-open-new').onclick = () => renderNewTicket();
      host.querySelectorAll('[data-open-ticket]').forEach((b) => {
        b.onclick = () => openTicketThread(b.getAttribute('data-open-ticket'));
      });
    };

    const renderNewTicket = () => {
      stopPolling();
      state.view = 'new';
      if (!state.user) {
        host.innerHTML = `
          <div class="hc-subbar">
            <button type="button" class="hc-back" id="hc-back-home">← Back</button>
            <span style="font-size:12px;color:#8c92a0;">New ticket</span>
          </div>
          <div class="hc-stage" style="justify-content:center;text-align:center;padding:28px 20px;">
            <div class="hc-card-title" style="font-size:16px;">Sign in to open a support ticket</div>
            <div class="hc-card-sub" style="margin-bottom:14px;">Your ticket links automatically to your SlickCheats account, orders, and license keys so our team can help faster.</div>
            <a class="hc-btn-primary" href="/login/?next=${encodeURIComponent(window.location.pathname)}">Sign in to continue →</a>
          </div>
        `;
        document.getElementById('hc-back-home').onclick = renderHome;
        return;
      }

      host.innerHTML = `
        <div class="hc-subbar">
          <button type="button" class="hc-back" id="hc-back-home">← Back</button>
          <span style="font-size:12px;color:#8c92a0;font-weight:600;">New support ticket</span>
        </div>
        <div class="hc-stage">
          <form class="hc-form" id="hc-new-form">
            <div>
              <label class="hc-label">Subject</label>
              <input class="hc-input" name="subject" required maxlength="140" placeholder="e.g. Loader won't inject / Order help">
            </div>
            <div>
              <label class="hc-label">Category</label>
              <select class="hc-select" name="category">
                <option value="Setup / Loader Help">Setup / Loader Help</option>
                <option value="Order / Delivery">Order / Delivery</option>
                <option value="License Key / HWID">License Key / HWID</option>
                <option value="Billing / Balance">Billing / Balance</option>
                <option value="Other">Other</option>
              </select>
            </div>
            ${state.orders.length > 0 ? `
              <div>
                <label class="hc-label">Related Order (optional)</label>
                <select class="hc-select" name="order_id">
                  <option value="">None</option>
                  ${state.orders.map((o) => `<option value="${escH(o.id)}">#${escH(o.id)} (€${(parseFloat(o.total_eur) || 0).toFixed(2)})</option>`).join('')}
                </select>
              </div>` : ''}
            <div>
              <label class="hc-label">How can we help?</label>
              <textarea class="hc-textarea" name="message" required placeholder="Describe your issue clearly so our team can solve it fast..."></textarea>
            </div>
            <div class="hc-err" id="hc-new-err"></div>
            <button type="submit" class="hc-btn-primary" id="hc-new-submit">Create ticket →</button>
          </form>
        </div>
      `;

      document.getElementById('hc-back-home').onclick = renderHome;
      document.getElementById('hc-new-form').onsubmit = async (e) => {
        e.preventDefault();
        const btn = document.getElementById('hc-new-submit');
        const errEl = document.getElementById('hc-new-err');
        const fd = new FormData(e.currentTarget);
        errEl.textContent = '';
        btn.disabled = true;
        btn.textContent = 'Creating ticket...';
        try {
          const r = await fetch('/api/tickets', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify(Object.fromEntries(fd.entries())),
          });
          const d = await r.json();
          if (!r.ok || !d.ok) throw new Error(d.error || 'Could not create ticket.');
          await fetchTickets();
          openTicketThread(d.ticket.id);
        } catch (err) {
          errEl.textContent = err.message;
          btn.disabled = false;
          btn.textContent = 'Create ticket →';
        }
      };
    };

    const paintThreadMessages = () => {
      const box = document.getElementById('hc-thread-box');
      if (!box) return;
      const wasBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 60;
      box.innerHTML = state.messages.length === 0
        ? `<div style="color:#7e8494;font-size:12.5px;text-align:center;margin:auto;">No messages yet.</div>`
        : state.messages.map((m) => {
          const rawBody = String(m.body || '');
          if (rawBody.startsWith('[SYSTEM] ')) {
            const cleanText = rawBody.slice(9);
            const low = cleanText.toLowerCase();
            const tone = (low.includes('closed') || low.includes('resolved')) ? 'is-closed' : (low.includes('waiting') ? 'is-waiting' : '');
            const ico = tone === 'is-closed' ? '✓' : '●';
            return `<div class="hc-syslog ${tone}"><span>${ico}</span><span>${escH(cleanText)}</span><span class="hc-syslog-time">· ${relTime(m.created_at)}</span></div>`;
          }
          const isStaff = m.sender_role === 'ADMIN' || m.sender_role === 'STAFF';
          return `<div class="hc-bubble ${isStaff ? 'is-staff' : 'is-user'}"><div class="hc-bmeta"><span>${escH(isStaff ? (m.sender_name || 'SlickCheats Support') : 'You')}</span>${isStaff ? '<span class="hc-staff-tag">Staff</span>' : ''}<span>· ${relTime(m.created_at)}</span></div><div class="hc-btext">${escH(rawBody)}</div></div>`;
        }).join('');
      if (wasBottom) box.scrollTop = box.scrollHeight;
    };

    const openTicketThread = async (ticketId) => {
      stopPolling();
      state.view = 'thread';
      host.innerHTML = `<div class="hc-stage" style="align-items:center;justify-content:center;color:#8c92a0;font-size:13px;">Loading ticket...</div>`;
      try {
        const r = await fetch(`/api/tickets/${encodeURIComponent(ticketId)}`, { credentials: 'same-origin' });
        const d = await r.json();
        if (!r.ok || !d.ok) throw new Error(d.error || 'Could not load ticket.');
        state.activeTicket = d.ticket;
        state.messages = d.messages || [];
        await fetchTickets();

        const renderThreadFooter = () => {
          const footHost = document.getElementById('hc-foot-host');
          const toggleBtn = document.getElementById('hc-toggle-close');
          const pill = document.getElementById('hc-t-pill');
          if (!footHost) return;
          const isClosed = state.activeTicket?.status === 'Closed';
          if (toggleBtn) toggleBtn.textContent = isClosed ? 'Reopen' : 'Close';
          if (pill && state.activeTicket) {
            pill.className = `hc-pill ${pillClass(state.activeTicket.status)}`;
            pill.textContent = state.activeTicket.status;
          }

          if (isClosed) {
            footHost.innerHTML = `
              <div class="hc-closed-foot">
                <div class="hc-closed-note">This ticket is resolved &amp; closed. Need more help?</div>
                <div class="hc-closed-actions">
                  <button type="button" class="hc-btn-primary" id="hc-closed-new" style="height:40px;flex:1;">Open a new ticket →</button>
                  <button type="button" class="hc-btn-ghost" id="hc-closed-reopen">Reopen</button>
                </div>
              </div>`;
            document.getElementById('hc-closed-new').onclick = () => renderNewTicket();
            document.getElementById('hc-closed-reopen').onclick = async () => {
              await fetch(`/api/tickets/${encodeURIComponent(ticketId)}/close`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'same-origin',
                body: JSON.stringify({ reopen: true }),
              });
              openTicketThread(ticketId);
            };
          } else {
            footHost.innerHTML = `
              <form class="hc-foot" id="hc-reply-form">
                <input class="hc-input" id="hc-reply-in" type="text" placeholder="Write a reply..." autocomplete="off" />
                <button class="hc-send" id="hc-reply-btn" type="submit">Send</button>
              </form>`;
            document.getElementById('hc-reply-form').onsubmit = async (e) => {
              e.preventDefault();
              const inp = document.getElementById('hc-reply-in');
              const btn = document.getElementById('hc-reply-btn');
              const msg = inp.value.trim();
              if (!msg) return;
              btn.disabled = true;
              try {
                const rr = await fetch(`/api/tickets/${encodeURIComponent(ticketId)}/reply`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  credentials: 'same-origin',
                  body: JSON.stringify({ message: msg }),
                });
                const rd = await rr.json();
                if (rr.ok && rd.ok && rd.message) {
                  inp.value = '';
                  state.messages.push(rd.message);
                  paintThreadMessages();
                  const b2 = document.getElementById('hc-thread-box');
                  if (b2) b2.scrollTop = b2.scrollHeight;
                }
              } finally { btn.disabled = false; }
            };
          }
        };

        const t = state.activeTicket;
        const isClosed = t.status === 'Closed';
        host.innerHTML = `
          <div class="hc-subbar">
            <button type="button" class="hc-back" id="hc-back-home">← Tickets</button>
            <div style="display:flex;align-items:center;gap:6px;min-width:0;">
              <span class="hc-pill ${pillClass(t.status)}" id="hc-t-pill">${escH(t.status)}</span>
              <button type="button" class="hc-back" id="hc-toggle-close" style="font-size:11.5px;">${isClosed ? 'Reopen' : 'Close'}</button>
            </div>
          </div>
          <div style="padding:10px 16px;background:#11131a;border-bottom:1px solid rgba(255,255,255,.06);flex-shrink:0;">
            <div style="font-size:13.5px;font-weight:700;color:#f4f5f8;">${escH(t.subject)}</div>
            <div style="font-size:11.5px;color:#7e8494;margin-top:2px;">${escH(t.ticket_number || '')} · ${escH(t.category)}${t.order_id ? ` · Order #${escH(t.order_id)}` : ''}</div>
          </div>
          <div class="hc-thread" id="hc-thread-box"></div>
          <div id="hc-foot-host"></div>
        `;
        paintThreadMessages();
        renderThreadFooter();
        const box = document.getElementById('hc-thread-box');
        if (box) box.scrollTop = box.scrollHeight;

        document.getElementById('hc-back-home').onclick = async () => { await fetchTickets(); renderHome(); };
        document.getElementById('hc-toggle-close').onclick = async () => {
          const reopen = state.activeTicket.status === 'Closed';
          await fetch(`/api/tickets/${encodeURIComponent(ticketId)}/close`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({ reopen }),
          });
          openTicketThread(ticketId);
        };

        // Live-poll thread every 5s while panel is open (also switches footer live when staff closes/reopens)
        state.pollTimer = setInterval(async () => {
          if (!panel.classList.contains('is-open') || state.view !== 'thread') return;
          try {
            const pr = await fetch(`/api/tickets/${encodeURIComponent(ticketId)}`, { credentials: 'same-origin' });
            const pd = await pr.json();
            if (pr.ok && pd.ok) {
              const prevStatus = state.activeTicket?.status;
              state.activeTicket = pd.ticket;
              if ((pd.messages || []).length !== state.messages.length) {
                state.messages = pd.messages || [];
                paintThreadMessages();
              }
              if (pd.ticket && pd.ticket.status !== prevStatus) {
                renderThreadFooter();
              }
            }
          } catch {}
        }, 5000);
      } catch (err) {
        host.innerHTML = `<div class="hc-stage"><div class="hc-err">${escH(err.message)}</div><button type="button" class="hc-btn-primary" id="hc-back-err">← Back</button></div>`;
        document.getElementById('hc-back-err').onclick = renderHome;
      }
    };

    const openWidget = async (mode = 'home', ticketId = null) => {
      panel.classList.add('is-open');
      if (state.user) await fetchTickets();
      if (mode === 'new') renderNewTicket();
      else if (mode === 'thread' && ticketId) openTicketThread(ticketId);
      else renderHome();
    };

    fab.addEventListener('click', () => {
      if (panel.classList.contains('is-open')) {
        panel.classList.remove('is-open');
        stopPolling();
      } else {
        openWidget('home');
      }
    });
    closeBtn.addEventListener('click', () => {
      panel.classList.remove('is-open');
      stopPolling();
    });

    window.CoreSupportWidget = {
      setUser: async (u) => {
        state.user = u;
        await fetchTickets();
        if (panel.classList.contains('is-open') && state.view === 'home') renderHome();
      },
      open: () => openWidget('home'),
      openNew: () => openWidget('new'),
      openTicket: (id) => openWidget('thread', id),
    };

    renderHome();
  };

  mountLocalSupportChat();

  // Helpful button toggle on /reviews/
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-helpful], .theme-review-helpful');
    if (btn) {
      e.preventDefault();
      btn.classList.toggle('is-active');
    }
  });
})();
