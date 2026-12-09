'use strict';

const ALL_REVIEWS = require('./reviews-data');

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function createV3Renderer({ searchIndex, CURRENCIES, fmt, catalog }) {
  const GAMES = Array.isArray(searchIndex.games) ? searchIndex.games : [];
  const PRODUCTS = Array.isArray(searchIndex.products) ? searchIndex.products : [];

  const statusCounts = { undetected: 0, updating: 0, testing: 0, risky: 0, total: 0 };
  for (const p of PRODUCTS) {
    if (!p.t) continue;
    statusCounts.total++;
    if (p.t === 'st-undetected') statusCounts.undetected++;
    else if (p.t === 'st-maintenance') statusCounts.updating++;
    else if (p.t === 'st-testing') statusCounts.testing++;
    else if (p.t === 'st-down') statusCounts.risky++;
  }

  function gameSlugFromRoute(u) {
    const m = String(u || '').match(/^\/store\/([^/]+)\//);
    return m ? m[1] : '';
  }

  function formatFromEurStr(priceStr, currency) {
    const num = parseFloat(String(priceStr || '0').replace(/[^0-9.]/g, '')) || 0;
    if (!num) return '—';
    const usd = num / (CURRENCIES.EUR ? CURRENCIES.EUR.rate : 0.895);
    return fmt(usd, currency || 'EUR');
  }

  function renderProductCard(p, currency) {
    const slug = gameSlugFromRoute(p.u);
    const gameObj = GAMES.find((g) => gameSlugFromRoute(g.u) === slug);
    const catName = gameObj ? gameObj.n : (slug === 'dma' ? 'DMA Hardware' : slug.replace(/-/g, ' '));
    const badge = p.t
      ? `<span class="v3-status-pill ${esc(p.t)}"><i></i>${esc(p.l || 'Live')}</span>`
      : `<span class="v3-status-pill"><i></i>Hardware</span>`;
    const soldBadge = p.o === 'soldout' ? `<span style="font-size:11.5px;color:var(--warn);font-weight:600;">Sold out</span>` : `<span style="color:var(--accent-hi);font-size:13px;font-weight:600;">View →</span>`;
    return `
      <a class="v3-prod-card" href="${esc(p.u)}" data-v3-filter-item="" data-tag="${esc(slug)}" data-search="${esc((p.n + ' ' + catName + ' ' + p.s).toLowerCase())}">
        <div class="v3-prod-media">
          <img src="${esc(p.i)}" alt="${esc(p.n)}" loading="lazy" decoding="async"/>
          ${badge}
        </div>
        <div class="v3-prod-body">
          <span class="v3-prod-cat">${esc(catName)}</span>
          <h3 class="v3-prod-title">${esc(p.n)}</h3>
          <div class="v3-prod-foot">
            <div class="v3-price"><small>From</small>${esc(formatFromEurStr(p.p, currency))}</div>
            ${soldBadge}
          </div>
        </div>
      </a>`;
  }

  function renderShell({ title, description, activeNav = '', currency = 'EUR', extraHead = '', bodyHtml = '' }) {
    const curCode = CURRENCIES[currency] ? currency : 'EUR';
    const dynamicGameNav = GAMES.slice(0, 3).map((g) => ({
      key: gameSlugFromRoute(g.u),
      href: g.u,
      label: g.n,
    }));
    const navItems = [
      { key: 'store', href: '/store/', label: 'Catalog' },
      ...dynamicGameNav,
      { key: 'status', href: '/status/', label: 'Live Status' },
      { key: 'reviews', href: '/reviews/', label: 'Reviews' },
      { key: 'support', href: '/support/', label: 'Support' },
    ];
    const curOptions = Object.keys(CURRENCIES).map((code) => {
      const c = CURRENCIES[code];
      const active = code === curCode ? 'border-color:rgba(96,165,250,0.6);background:rgba(59,130,246,0.16);color:#fff;' : '';
      return `<button type="submit" name="locale_currency" value="${esc(code)}" class="v3-pill" style="${active}display:flex;justify-content:space-between;width:100%;"><span>${esc(code)}</span><span style="font-family:var(--font-mono);color:var(--text-3);">${esc(c.symbol.trim())}</span></button>`;
    }).join('');

    const pageTitle = title || 'SlickCheats';
    const pageDesc = description || 'Undetected Fortnite & Rob Run software with instant key vault delivery, live status monitoring, and 5% off every crypto checkout.';
    const ogImg = '__OG_ORIGIN__/assets/og-banner.png?v=1';

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8"/>
  <meta name="viewport" content="width=device-width, initial-scale=1"/>
  <meta name="theme-color" content="#3b82f6"/>
  <meta name="color-scheme" content="dark"/>
  <title>${esc(pageTitle)}</title>
  <meta name="description" content="${esc(pageDesc)}"/>
  <meta property="og:type" content="website"/>
  <meta property="og:site_name" content="SlickCheats"/>
  <meta property="og:title" content="${esc(pageTitle)}"/>
  <meta property="og:description" content="${esc(pageDesc)}"/>
  <meta property="og:url" content="__OG_URL__"/>
  <meta property="og:image" content="${esc(ogImg)}"/>
  <meta property="og:image:type" content="image/png"/>
  <meta property="og:image:width" content="1200"/>
  <meta property="og:image:height" content="630"/>
  <meta name="twitter:card" content="summary_large_image"/>
  <meta name="twitter:title" content="${esc(pageTitle)}"/>
  <meta name="twitter:description" content="${esc(pageDesc)}"/>
  <meta name="twitter:image" content="${esc(ogImg)}"/>
  <link rel="shortcut icon" href="/assets/slick-logo.svg?v=1" type="image/svg+xml"/>
  <link rel="preconnect" href="https://fonts.googleapis.com"/>
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin=""/>
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@500;600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap" rel="stylesheet"/>
  <link href="/assets/v3/core.css?v=27" rel="stylesheet"/>
  ${extraHead}
</head>
<body>
  <div class="v3-banner">
    <div class="v3-banner-inner">
      <span class="v3-banner-tag">UNDETECTED</span>
      <span>Disconnect.Wtf for Fortnite &amp; Rob Run is live — instant key vault delivery &amp; 5% off with crypto.</span>
      <a href="/store/">Shop now →</a>
    </div>
  </div>

  <header class="v3-nav-wrap">
    <nav class="v3-nav" aria-label="Main navigation">
      <a class="v3-brand" href="/">
        <span class="v3-brand-mark"><img src="/assets/slick-logo.svg?v=1" alt="" width="32" height="32"/></span>
        <span>Slick<em>Cheats</em></span>
      </a>

      <div class="v3-links">
        ${navItems.map((it) => `<a class="v3-link${activeNav === it.key ? ' is-active' : ''}" href="${it.href}">${it.label}</a>`).join('')}
      </div>

      <div class="v3-nav-actions">
        <button type="button" class="v3-icon-btn v3-search-trigger" data-v3-open-search="" aria-label="Search store" title="Search store">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
        </button>

        <button type="button" class="v3-icon-btn" data-v3-open-currency="" aria-label="Currency">
          <span>${esc(curCode)}</span>
        </button>

        <button type="button" class="v3-icon-btn" data-v3-open-cart="" aria-label="Open cart">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 7h14l1 14H4L5 7Z"/><path d="M8 8V6a4 4 0 0 1 8 0v2"/></svg>
          <span class="v3-cart-badge" id="v3-cart-count" hidden="">0</span>
        </button>

        <span class="v3-nav-sep" aria-hidden="true"></span>

        <div id="v3-auth-slot">
          <a class="v3-auth-btn" href="/login/">Sign in</a>
        </div>

        <button type="button" class="v3-menu-btn" data-v3-open-mobile="" aria-label="Open menu" aria-controls="v3-mobile-drawer" aria-expanded="false">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 7h16M4 12h16M4 17h16"/></svg>
        </button>
      </div>
    </nav>
  </header>

  <main class="v3-main">${bodyHtml}</main>

  <footer class="v3-footer">
    <div class="v3-wrap">
      <div class="v3-footer-grid">
        <div>
          <a class="v3-brand" href="/" style="margin-bottom:14px;">
            <span class="v3-brand-mark"><img src="/assets/slick-logo.svg?v=1" alt="" width="32" height="32"/></span>
            <span>Slick<em>Cheats</em></span>
          </a>
          <p style="margin:0;max-width:300px;font-size:13.5px;color:var(--text-2);line-height:1.6;">
            Precision game software with automated key vault delivery, live undetected status, and 24/7 Discord support.
          </p>
        </div>
        <div>
          <h4>Storefront</h4>
          <ul>
            <li><a href="/store/">Full Catalog (${PRODUCTS.length})</a></li>
            <li><a href="/status/">Live Status</a></li>
            <li><a href="/reviews/">Verified Reviews</a></li>
            <li><a href="/support/">Support Desk</a></li>
          </ul>
        </div>
        <div>
          <h4>Account & Help</h4>
          <ul>
            <li><a href="/account/">My Account & Keys</a></li>
            <li><a href="/store/cart/">Checkout</a></li>
            <li><a href="/support/">Support Desk</a></li>
            <li><a href="/faq/">FAQ & Guides</a></li>
          </ul>
        </div>
        <div>
          <h4>Legal</h4>
          <ul>
            <li><a href="/agreements/terms-of-service/">Terms of Service</a></li>
            <li><a href="/agreements/privacy-policy/">Privacy Policy</a></li>
            <li><a href="/agreements/refund-policy/">Refund Policy</a></li>
            <li><a href="/agreements/shipping-policy/">Shipping Policy</a></li>
          </ul>
        </div>
      </div>
      <div class="v3-footer-bot">
        <span>© 2026 SlickCheats. All rights reserved.</span>
        <span style="font-family:var(--font-mono);font-size:12px;">LTC · SOL · USDT · ETH · BTC (-5% AUTO)</span>
      </div>
    </div>
  </footer>

  <!-- Command-K Search Modal -->
  <div class="v3-backdrop" id="v3-search-modal" role="dialog" aria-modal="true" aria-label="Search store">
    <div class="v3-modal">
      <div class="v3-modal-head">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#60a5fa" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
        <input id="v3-search-input" class="v3-input" style="border:0;background:transparent;padding:0;height:36px;" placeholder="Search ${GAMES.length} games &amp; ${PRODUCTS.length} products…" autocomplete="off"/>
        <button type="button" class="v3-icon-btn" data-v3-close-search="" style="height:30px;padding:0 10px;font-size:12px;">ESC</button>
      </div>
      <div class="v3-modal-body" id="v3-search-results"></div>
    </div>
  </div>

  <!-- Slide-Over Cart Drawer -->
  <div class="v3-drawer-wrap" id="v3-cart-drawer" role="dialog" aria-modal="true" aria-label="Shopping cart">
    <div class="v3-drawer">
      <div style="display:flex;align-items:center;justify-content:space-between;padding-bottom:14px;border-bottom:1px solid var(--border);">
        <strong style="font-family:var(--font-display);font-size:18px;">Your Cart</strong>
        <button type="button" class="v3-icon-btn" data-v3-close-cart="" style="height:32px;padding:0 10px;">✕</button>
      </div>
      <div class="v3-drawer-body" id="v3-cart-body"></div>
      <div style="padding-top:14px;border-top:1px solid var(--border);display:grid;gap:8px;">
        <a href="/store/cart/" class="v3-btn v3-btn-accent" style="width:100%;">Proceed to Checkout →</a>
      </div>
    </div>
  </div>

  <!-- Currency Modal -->
  <div class="v3-backdrop" id="v3-currency-modal" role="dialog" aria-modal="true" aria-label="Currency">
    <div class="v3-modal" style="max-width:420px;">
      <div class="v3-modal-head" style="justify-content:space-between;">
        <strong style="font-family:var(--font-display);font-size:16px;">Select Currency</strong>
        <button type="button" class="v3-icon-btn" data-v3-close-currency="" style="height:30px;padding:0 10px;">✕</button>
      </div>
      <div class="v3-modal-body">
        <form action="/locale/" method="post" style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
          <input type="hidden" name="ref" value="/"/>
          ${curOptions}
        </form>
      </div>
    </div>
  </div>

  <!-- Mobile Nav Drawer -->
  <div class="v3-drawer-wrap" id="v3-mobile-drawer" role="dialog" aria-modal="true" aria-label="Mobile menu" inert>
    <div class="v3-drawer" style="max-width:320px;">
      <div style="display:flex;align-items:center;justify-content:space-between;padding-bottom:14px;border-bottom:1px solid var(--border);">
        <strong style="font-family:var(--font-display);font-size:17px;">Navigation</strong>
        <button type="button" class="v3-icon-btn" data-v3-close-mobile="" aria-label="Close menu" style="height:32px;padding:0 10px;">✕</button>
      </div>
      <div style="display:grid;gap:8px;padding:18px 0;">
        ${navItems.map((it) => `<a class="v3-row" href="${it.href}"><strong>${it.label}</strong><span>→</span></a>`).join('')}
        <a class="v3-row" href="/account/"><strong>Account & Keys</strong><span>→</span></a>
        <a class="v3-row" href="/store/cart/"><strong>Cart & Checkout</strong><span>→</span></a>
      </div>
    </div>
  </div>

  <script defer src="/assets/v3/app.js?v=7"></script>
</body>
</html>`;
  }

  // -------------------------------------------------------------------------
  // HOMEPAGE (/)
  // -------------------------------------------------------------------------
  function renderHome({ currency }) {
    const featuredGames = GAMES.slice(0, 8);
    const featuredProducts = PRODUCTS.filter((p) => p.t === 'st-undetected' && p.o !== 'soldout').slice(0, 8);
    const liveFeed = PRODUCTS.filter((p) => p.t).slice(0, 7);

    const reviews = ALL_REVIEWS.slice(0, 4);

    const faqs = [
      { q: 'How fast do I get my key after paying?', a: 'Right after your payment confirms. Your key unlocks automatically in your account under My Keys, on your live invoice page, and via order email.' },
      { q: 'How does the 5% cryptocurrency discount work?', a: 'Select Cryptocurrency at checkout (Litecoin, Solana, USDT ERC-20, Ethereum, or Bitcoin) and 5% is deducted automatically before your invoice rate is locked for 60 minutes.' },
      { q: 'How do I check if a product is undetected right now?', a: 'Every product carries a real-time status badge on the storefront and on our dedicated Live Status page so you can verify safety before buying or launching.' },
      { q: 'Where do I get help if I need setup assistance?', a: 'Every purchase includes a step-by-step setup guide in your account, and our support team answers tickets and Discord messages within minutes.' },
    ];

    const meterBars =
      '<i class="is-ok"></i>'.repeat(statusCounts.undetected) +
      '<i class="is-info"></i>'.repeat(statusCounts.updating) +
      '<i class="is-warn"></i>'.repeat(statusCounts.testing) +
      '<i class="is-down"></i>'.repeat(statusCounts.risky);

    const bodyHtml = `
      <section class="v3-hero">
        <div class="v3-wrap">
          <div class="v3-hero-split">
            <div class="v3-hero-left">
              <span class="v3-hero-eyebrow v3-stagger" style="--stagger-delay:0ms;">INSTANT ACCESS · VERIFIED SOFTWARE</span>
              <h1 class="v3-hero-title v3-stagger" style="--stagger-delay:60ms;">SlickCheats<br/>Built to Stay<span>Undetected.</span></h1>
              <p class="v3-hero-sub v3-stagger" style="--stagger-delay:120ms;">Instant access to high-tier Fortnite &amp; Rob Run external software with automated key vault delivery, live undetected status, and 5% off every crypto checkout.</p>
              <div class="v3-hero-cta v3-stagger" style="--stagger-delay:180ms;">
                <a class="v3-btn v3-btn-accent" href="#games">Browse Products <span class="v3-btn-arrow">→</span></a>
                <a class="v3-btn v3-btn-glass" href="https://discord.gg/slickcheats" target="_blank" rel="noopener">Join Discord</a>
              </div>
              <div class="v3-hero-stats v3-stagger" style="--stagger-delay:240ms;">
                <div class="v3-stat">
                  <span class="v3-stat-ico"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/></svg></span>
                  <div><strong>300+</strong><span>Orders</span></div>
                </div>
                <div class="v3-stat">
                  <span class="v3-stat-ico"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m12 2.5 2.94 5.96 6.58.96-4.76 4.64 1.12 6.55L12 17.52l-5.88 3.09 1.12-6.55-4.76-4.64 6.58-.96L12 2.5Z"/></svg></span>
                  <div><strong>5.0 / 5</strong><span>${ALL_REVIEWS.length} Reviews</span></div>
                </div>
                <div class="v3-stat">
                  <span class="v3-stat-ico"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg></span>
                  <div><strong>99.9%</strong><span>Uptime</span></div>
                </div>
              </div>
              <a class="v3-hero-scroll v3-stagger" style="--stagger-delay:300ms;" href="#games">
                <span>Scroll to explore</span>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14m-6-6 6 6 6-6"/></svg>
              </a>
            </div>

            <div class="v3-hero-character v3-stagger" style="--stagger-delay:180ms;">
              <img src="/assets/hero-fortnite-skin.png?v=1" alt="SlickCheats Fortnite Character"/>
            </div>
          </div>
        </div>
      </section>

      <!-- Asymmetric 3D Liquid Chrome Bento Grid -->
      <section class="v3-section">
        <div class="v3-wrap">
          <div class="v3-bento-grid">
            <article class="v3-bento-card span-7 v3-reveal" data-spotlight="">
              <div class="v3-bento-copy">
                <h3>Delivered instantly</h3>
                <p>Your license key and loader unlock in your account the second payment confirms. No tickets, no waiting.</p>
              </div>
              <div class="v3-bento-art is-bolt"><img src="/assets/3d/bento-bolt-3d.jpg?v=1" alt="" loading="lazy"/></div>
            </article>
            <article class="v3-bento-card span-5 is-emerald v3-reveal" data-spotlight="">
              <div class="v3-bento-copy">
                <h3>Live status</h3>
                <p>Up-to-date status checks across every supported title before you buy or launch.</p>
              </div>
              <div class="v3-bento-art"><img src="/assets/3d/bento-status.jpg?v=1" alt="" loading="lazy"/></div>
            </article>
            <article class="v3-bento-card span-5 v3-reveal" data-spotlight="">
              <div class="v3-bento-copy">
                <h3>Setup guides</h3>
                <p>Step-by-step setup guides maintained directly by our team for a clean first launch.</p>
              </div>
              <div class="v3-bento-art"><img src="/assets/3d/bento-guides.jpg?v=1" alt="" loading="lazy"/></div>
            </article>
            <article class="v3-bento-card span-7 v3-reveal" data-spotlight="">
              <div class="v3-bento-copy">
                <h3>24/7 Discord support</h3>
                <p>Need help with setup or an order? Open a ticket on Discord and get a fast, direct answer from our team.</p>
              </div>
              <div class="v3-bento-art"><img src="/assets/3d/bento-support.jpg?v=1" alt="" loading="lazy"/></div>
            </article>
          </div>
        </div>
      </section>

      <!-- Compact Games Shortcut Row (Categories) -->
      <section class="v3-section v3-games-compact" id="games">
        <div class="v3-wrap">
          <div class="v3-games-bar">
            <span class="v3-games-label">Games</span>
            <a class="v3-games-all" href="/store/">Full catalog →</a>
          </div>
          <div class="v3-games-row">
            ${GAMES.slice(0, 6).map((g) => {
              const slug = gameSlugFromRoute(g.u);
              const catProds = PRODUCTS.filter((p) => gameSlugFromRoute(p.u) === slug);
              const prices = catProds
                .map((p) => parseFloat(String(p.p || '').replace(/[^0-9.]/g, '')))
                .filter((n) => Number.isFinite(n) && n > 0);
              const minPrice = prices.length ? `€${Math.min(...prices).toFixed(2)}` : '€5.99';
              const countLbl = catProds.length === 1 ? '1 product' : `${catProds.length} products`;
              return `
            <a class="v3-glass v3-game-short" href="${esc(g.u)}">
              <img class="v3-game-short-img" src="${esc(g.i || '/assets/products/fortnite-wide.png')}" alt="${esc(g.n)}" loading="lazy"/>
              <div class="v3-game-short-info">
                <strong>${esc(g.n)}</strong>
                <div class="v3-game-short-meta">
                  <span>From ${esc(formatFromEurStr(minPrice, currency))}</span>
                  <span style="color:var(--text-3);">·</span>
                  <span>${esc(countLbl)}</span>
                </div>
              </div>
              <span class="v3-game-short-cta">View →</span>
            </a>`;
            }).join('')}
          </div>
        </div>
      </section>

      <!-- Live Telemetry Status Bento -->
      <section class="v3-section">
        <div class="v3-wrap">
          <div class="v3-sec-head">
            <div>
              <h2>Live status monitor.</h2>
              <p>Check the live state of every product before you buy or launch.</p>
            </div>
            <a class="v3-btn v3-btn-glass" style="height:40px;padding:0 16px;" href="/status/">Open status monitor →</a>
          </div>
          <div class="v3-bento-grid">
            <article class="v3-bento-card span-5 v3-reveal" data-spotlight="" style="justify-content:space-between;min-height:270px;">
              <div style="position:relative;z-index:3;">
                <span class="v3-status-pill st-undetected" style="margin-bottom:14px;"><i></i>System Operational</span>
                <div class="v3-big-num">${statusCounts.undetected} <span style="font-size:20px;color:var(--text-3);font-weight:500;">/ ${statusCounts.total}</span></div>
                <p style="margin:6px 0 0;color:var(--text-2);font-size:14px;">products undetected right now</p>
              </div>
              <div class="v3-bento-art is-telemetry"><img src="/assets/3d/bento-telemetry-3d.jpg?v=1" alt="" loading="lazy"/></div>
              <div style="position:relative;z-index:3;width:100%;">
                <div class="v3-meter">${meterBars}</div>
                <div style="display:flex;flex-wrap:wrap;gap:16px;font-size:13px;margin-top:8px;">
                  <span style="color:var(--ok);">● Undetected <strong>${statusCounts.undetected}</strong></span>
                  <span style="color:var(--info);">● Updating <strong>${statusCounts.updating}</strong></span>
                  <span style="color:var(--warn);">● Testing <strong>${statusCounts.testing}</strong></span>
                  <span style="color:var(--danger);">● Risky <strong>${statusCounts.risky}</strong></span>
                </div>
              </div>
            </article>
            <div class="v3-bento-card span-7 v3-reveal" data-spotlight="" style="justify-content:flex-start;min-height:270px;">
              <div class="v3-list" style="position:relative;z-index:3;width:100%;">
                ${liveFeed.map((p) => `
                  <a class="v3-row" href="${esc(p.u)}">
                    <div class="v3-row-left">
                      <img class="v3-row-thumb" src="${esc(p.i)}" alt="" loading="lazy"/>
                      <div><strong>${esc(p.n)}</strong><small>${esc(gameSlugFromRoute(p.u).replace(/-/g, ' '))}</small></div>
                    </div>
                    <span class="v3-status-pill ${esc(p.t)}"><i></i>${esc(p.l)}</span>
                  </a>`).join('')}
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- Verified Reviews Bento -->
      <section class="v3-section">
        <div class="v3-wrap">
          <div class="v3-sec-head">
            <div>
              <h2>Trusted by players.</h2>
              <p>5.0 average across ${ALL_REVIEWS.length} verified customer reviews.</p>
            </div>
            <a class="v3-btn v3-btn-glass" style="height:40px;padding:0 16px;" href="/reviews/">All ${ALL_REVIEWS.length} reviews →</a>
          </div>
          <div class="v3-bento-grid">
            <article class="v3-bento-card span-5 v3-reveal" data-spotlight="" style="min-height:260px;">
              <div class="v3-bento-copy is-narrow">
                <div class="v3-big-num" style="margin-bottom:8px;">5.0</div>
                <h3>${ALL_REVIEWS.length} verified reviews</h3>
                <p>100% of verified customers report instant delivery and smooth setup.</p>
              </div>
              <div class="v3-bento-art is-reviews-art"><img src="/assets/3d/bento-reviews-3d.jpg?v=1" alt="" loading="lazy"/></div>
            </article>
            <div class="v3-reviews-bento-list">
              ${reviews.map((r) => `
                <article class="v3-bento-card v3-reveal" data-spotlight="" style="min-height:140px;padding:22px 24px;justify-content:space-between;gap:14px;">
                  <div style="position:relative;z-index:3;">
                    <div style="color:#fbbf24;font-size:13px;margin-bottom:8px;">★★★★★</div>
                    <p style="margin:0;font-size:14px;color:#e4ebf7;line-height:1.55;">“${esc(r.quote)}”</p>
                  </div>
                  <div style="position:relative;z-index:3;font-size:12.5px;color:var(--text-3);display:flex;justify-content:space-between;width:100%;">
                    <strong style="color:var(--text);">${esc(r.author)}</strong>
                    <span>${esc(r.date)}</span>
                  </div>
                </article>`).join('')}
            </div>
          </div>
        </div>
      </section>

      <!-- FAQ Bento -->
      <section class="v3-section">
        <div class="v3-wrap">
          <div class="v3-sec-head">
            <div>
              <h2>Before you ask.</h2>
              <p>Quick answers to common questions.</p>
            </div>
            <a class="v3-btn v3-btn-glass" style="height:40px;padding:0 16px;" href="/support/">Contact support →</a>
          </div>
          <div class="v3-bento-grid">
            <article class="v3-bento-card span-5 v3-reveal" data-spotlight="" style="min-height:260px;">
              <div class="v3-bento-copy is-narrow">
                <h3>Still have questions?</h3>
                <p>Our support team answers pre-sale, setup, and payment questions directly on Discord within minutes.</p>
                <div style="margin-top:18px;"><a class="v3-btn v3-btn-glass" style="height:40px;padding:0 16px;" href="/support/">Open Support Desk →</a></div>
              </div>
              <div class="v3-bento-art is-faq-art"><img src="/assets/3d/bento-faq.svg?v=2" alt="" loading="lazy"/></div>
            </article>
            <div class="v3-faq-col v3-faq-list v3-reveal">
              ${faqs.map((f) => `
                <div class="v3-faq-item">
                  <button type="button" class="v3-faq-q" aria-expanded="false"><span>${esc(f.q)}</span><span class="v3-faq-ico">+</span></button>
                  <div class="v3-faq-a"><div class="v3-faq-a-inner">${esc(f.a)}</div></div>
                </div>`).join('')}
            </div>
          </div>
        </div>
      </section>

      <!-- Discord Community Frosted-Glass CTA -->
      <section class="v3-section" style="padding-top:32px;">
        <div class="v3-wrap">
          <div class="v3-discord-cta v3-reveal" data-spotlight="">
            <div class="v3-discord-cta-copy">
              <span class="v3-discord-cta-eyebrow">OFFICIAL COMMUNITY · DISCORD.GG/SLICKCHEATS</span>
              <h2>Join our Discord to never miss an update.</h2>
              <p>Get instant loader releases, live undetected status alerts, drops, and direct 24/7 ticket support from our team.</p>
              <div class="v3-discord-cta-perks">
                <span>Instant Changelogs</span>
                <span>Live Status Pings</span>
                <span>24/7 Ticket Support</span>
              </div>
              <div class="v3-discord-cta-actions">
                <a class="v3-btn v3-btn-accent" href="https://discord.gg/slickcheats" target="_blank" rel="noopener">Join Discord <span class="v3-btn-arrow">→</span></a>
                <a class="v3-btn v3-btn-glass" href="/status/">Live Status</a>
              </div>
            </div>
            <div class="v3-discord-cta-stage">
              <span class="v3-discord-cta-ring is-outer"></span>
              <span class="v3-discord-cta-ring is-inner"></span>
              <div class="v3-discord-cta-art">
                <img src="/assets/3d/bento-discord.svg?v=3" alt="SlickCheats Discord" loading="lazy"/>
              </div>
            </div>
          </div>
        </div>
      </section>`;

    return renderShell({ title: 'SlickCheats — Undetected Game Software', activeNav: '', currency, bodyHtml });
  }

  // -------------------------------------------------------------------------
  // STORE CATALOG (/store/)
  // -------------------------------------------------------------------------
  function renderStoreCatalog({ currency }) {
    const bodyHtml = `
      <section class="v3-section">
        <div class="v3-wrap">
          <div class="v3-sec-head">
            <div>
              <h1 style="margin:0;font-family:var(--font-display);font-size:clamp(32px,4vw,46px);font-weight:700;letter-spacing:-0.04em;">Store Catalog</h1>
              <p>Browse ${GAMES.length} game collections and ${PRODUCTS.length} verified products.</p>
            </div>
            <div style="display:flex;align-items:center;gap:12px;width:min(360px,100%);">
              <input class="v3-input" data-v3-filter-input="" placeholder="Search games or products…"/>
              <span data-v3-filter-count="" style="font-family:var(--font-mono);font-size:12px;color:var(--text-3);white-space:nowrap;">${PRODUCTS.length} shown</span>
            </div>
          </div>

          <div class="v3-pill-rail">
            <button type="button" class="v3-pill is-active" data-v3-filter-btn="all">All (${PRODUCTS.length})</button>
            ${GAMES.map((g) => `<button type="button" class="v3-pill" data-v3-filter-btn="${esc(gameSlugFromRoute(g.u))}">${esc(g.n)}</button>`).join('')}
          </div>

          <div class="v3-prod-grid">
            ${PRODUCTS.map((p) => renderProductCard(p, currency)).join('')}
          </div>
        </div>
      </section>`;
    return renderShell({ title: 'Catalog — SlickCheats', activeNav: 'store', currency, bodyHtml });
  }

  // -------------------------------------------------------------------------
  // GAME COLLECTION PAGE (/store/<game>/)
  // -------------------------------------------------------------------------
  function renderGamePage(slug, { currency }) {
    const game = GAMES.find((g) => gameSlugFromRoute(g.u) === slug);
    const titleName = game ? game.n : (slug === 'dma' ? 'DMA Hardware' : slug.replace(/-/g, ' '));
    const list = PRODUCTS.filter((p) => gameSlugFromRoute(p.u) === slug);

    const bodyHtml = `
      <section class="v3-section">
        <div class="v3-wrap">
          <div style="margin-bottom:16px;font-size:13px;color:var(--text-3);">
            <a href="/" style="color:var(--text-2);">Home</a> / <a href="/store/" style="color:var(--text-2);">Catalog</a> / <span style="color:#fff;">${esc(titleName)}</span>
          </div>
          <div class="v3-glass v3-pad" style="margin-bottom:26px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:20px;">
            <div>
              <h1 style="margin:0;font-family:var(--font-display);font-size:clamp(30px,4vw,44px);font-weight:700;letter-spacing:-0.04em;">${esc(titleName)}</h1>
              <p style="margin:8px 0 0;color:var(--text-2);">${list.length} available ${list.length === 1 ? 'release' : 'releases'} · Instant automated key delivery & setup guides.</p>
            </div>
            <a class="v3-btn v3-btn-glass" style="height:40px;" href="/store/">← All games</a>
          </div>
          <div class="v3-prod-grid">
            ${list.map((p) => renderProductCard(p, currency)).join('')}
          </div>
        </div>
      </section>`;
    return renderShell({ title: `${titleName} — SlickCheats`, activeNav: (slug === 'fortnite' || slug === 'rob-run' || slug === 'dma') ? slug : 'store', currency, bodyHtml });
  }

  function formatInlineBold(text) {
    return esc(text).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  }

  function renderProductDescription(rawDesc) {
    const src = String(rawDesc || '').trim();
    if (!src) return '';
    const lines = src.split(/\r?\n/);

    // Check if structured with ### feature groups (e.g. Fortnite Aimbot / ESP / Radar / World Objects / Visuals / Configs)
    const hasGroups = lines.some((l) => /^###\s+/.test(l.trim()));
    if (hasGroups) {
      const groups = [];
      const introLines = [];
      let cur = null;
      for (const raw of lines) {
        const line = raw.trim();
        if (!line) continue;
        const gm = line.match(/^###\s+(.+)$/);
        if (gm) {
          cur = { title: gm[1].trim(), items: [] };
          groups.push(cur);
        } else if (cur) {
          cur.items.push(line.replace(/^[-•*]\s*/, ''));
        } else {
          introLines.push(line);
        }
      }
      return `
        <section class="v3-pdp-details">
          <div class="v3-pdp-details-head">
            <h2>Features &amp; Capabilities</h2>
            <span>${groups.reduce((s, g) => s + g.items.length, 0)} features across ${groups.length} modules</span>
          </div>
          ${introLines.length ? `<p class="v3-pdp-intro">${introLines.map(formatInlineBold).join('<br/>')}</p>` : ''}
          <div class="v3-feat-grid">
            ${groups.map((g) => `
              <article class="v3-glass v3-feat-card">
                <div class="v3-feat-card-head">
                  <h3>${esc(g.title)}</h3>
                  <span class="v3-feat-count">${g.items.length}</span>
                </div>
                <ul class="v3-feat-list">
                  ${g.items.map((it) => `<li>${formatInlineBold(it)}</li>`).join('')}
                </ul>
              </article>`).join('')}
          </div>
        </section>`;
    }

    // Structured ## sections (e.g. Rob Run Description, Key Features, Free Cleaner, System Requirements)
    const sections = [];
    let cur = { title: 'Overview', blocks: [] };
    for (const raw of lines) {
      const line = raw.trim();
      if (!line) continue;
      const hm = line.match(/^##\s+(.+)$/);
      if (hm) {
        if (cur.blocks.length) sections.push(cur);
        cur = { title: hm[1].trim(), blocks: [] };
      } else if (/^[-•*]\s+/.test(line)) {
        const item = line.replace(/^[-•*]\s+/, '');
        const last = cur.blocks[cur.blocks.length - 1];
        if (last && last.type === 'ul') last.items.push(item);
        else cur.blocks.push({ type: 'ul', items: [item] });
      } else {
        cur.blocks.push({ type: 'p', text: line });
      }
    }
    if (cur.blocks.length) sections.push(cur);
    if (!sections.length) return '';

    return `
      <section class="v3-pdp-details">
        <div class="v3-pdp-sec-grid">
          ${sections.map((sec, idx) => {
            const wide = sec.blocks.some((b) => b.type === 'ul' && b.items.length >= 6) || idx === 0;
            const inner = sec.blocks.map((b) => {
              if (b.type === 'p') return `<p class="v3-pdp-copy">${formatInlineBold(b.text)}</p>`;
              const isMulti = b.items.length >= 6;
              return `<ul class="v3-pdp-bullets${isMulti ? ' is-two-col' : ''}">${b.items.map((it) => `<li>${formatInlineBold(it)}</li>`).join('')}</ul>`;
            }).join('');
            return `
              <article class="v3-glass v3-pdp-sec-card${wide ? ' is-wide' : ''}">
                <h3>${esc(sec.title)}</h3>
                ${inner}
              </article>`;
          }).join('')}
        </div>
      </section>`;
  }

  // -------------------------------------------------------------------------
  // PRODUCT DETAIL PAGE (/store/<game>/<product>/)
  // -------------------------------------------------------------------------
  function renderProductPage(route, { currency }) {
    const normRoute = route.endsWith('/') ? route : route + '/';
    const prod = catalog[normRoute];
    const si = PRODUCTS.find((p) => p.u === normRoute);
    if (!prod && !si) return null;

    const slug = gameSlugFromRoute(normRoute);
    const game = GAMES.find((g) => gameSlugFromRoute(g.u) === slug);
    const gameName = game ? game.n : (slug === 'dma' ? 'DMA Hardware' : slug.replace(/-/g, ' '));
    const title = (prod && prod.title) || (si && si.n) || 'Product';
    const img = (prod && prod.image) || (si && si.i) || '';
    const baseCur = (prod && prod.currency) || 'EUR';
    const baseRate = (CURRENCIES[baseCur] || CURRENCIES.EUR).rate;
    const targetCur = CURRENCIES[currency] ? currency : 'EUR';
    const curObj = CURRENCIES[targetCur];

    const variantEntries = prod && prod.variants ? Object.entries(prod.variants) : [];
    const variants = variantEntries.length
      ? variantEntries.map(([vid, v]) => {
          const usd = Number(v.price) / baseRate;
          const conv = usd * curObj.rate;
          return { id: vid, label: v.label, priceNum: conv, formatted: fmt(usd, targetCur) };
        })
      : [{ id: 'default', label: 'Standard Access', priceNum: 0, formatted: formatFromEurStr(si && si.p, targetCur) }];

    const related = PRODUCTS.filter((p) => gameSlugFromRoute(p.u) === slug && p.u !== normRoute).slice(0, 4);
    const statusBadge = si && si.t
      ? `<span class="v3-status-pill ${esc(si.t)}"><i></i>${esc(si.l)}</span>`
      : `<span class="v3-status-pill st-undetected"><i></i>Available</span>`;

    const bodyHtml = `
      <section class="v3-section">
        <div class="v3-wrap">
          <div style="margin-bottom:18px;font-size:13px;color:var(--text-3);">
            <a href="/" style="color:var(--text-2);">Home</a> / <a href="/store/" style="color:var(--text-2);">Catalog</a> / <a href="/store/${esc(slug)}/" style="color:var(--text-2);">${esc(gameName)}</a> / <span style="color:#fff;">${esc(title)}</span>
          </div>

          <div class="v3-pdp-grid">
            <div>
              <div class="v3-pdp-media">
                <img src="${esc(img)}" alt="${esc(title)}"/>
              </div>

              <div class="v3-pdp-perks">
                <div class="v3-pdp-perk" data-spotlight="">
                  <div class="v3-pdp-perk-copy">
                    <h3>Instant Key Vault</h3>
                    <p>License key &amp; loader download unlock automatically in your account after payment confirms.</p>
                  </div>
                  <div class="v3-pdp-perk-art"><img src="/assets/3d/pdp-vault-3d.jpg?v=1" alt=""/></div>
                </div>
                <div class="v3-pdp-perk" data-spotlight="">
                  <div class="v3-pdp-perk-copy">
                    <h3>Crypto -5% Automatic</h3>
                    <p>Pay with LTC, SOL, USDT, ETH, or BTC at checkout for an instant 5% discount.</p>
                  </div>
                  <div class="v3-pdp-perk-art"><img src="/assets/3d/pdp-crypto-3d.jpg?v=1" alt=""/></div>
                </div>
              </div>
            </div>

            <div class="v3-glass v3-pdp-panel">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:12px;">
                <span class="v3-prod-cat">${esc(gameName)}</span>
                ${statusBadge}
              </div>
              <h1 style="margin:0;font-family:var(--font-display);font-size:32px;font-weight:700;letter-spacing:-0.035em;">${esc(title)}</h1>

              <div style="margin-top:16px;display:flex;align-items:baseline;gap:10px;">
                <strong id="v3-pdp-price" style="font-family:var(--font-display);font-size:38px;font-weight:700;font-variant-numeric:tabular-nums;">${esc(variants[0].formatted)}</strong>
                <span style="font-size:13px;color:var(--text-3);">${esc(targetCur)}</span>
              </div>

              <form id="v3-pdp-form" action="${esc(normRoute)}?do=buy" method="post">
                <div class="v3-variant-list">
                  ${variants.map((v, idx) => `
                    <label class="v3-variant-opt">
                      <input type="radio" name="variant" value="${esc(v.id)}" data-price="${v.priceNum.toFixed(2)}" data-symbol="${esc(curObj.symbol)}" ${idx === 0 ? 'checked' : ''}/>
                      <strong>${esc(v.label)}</strong>
                      <b>${esc(v.formatted)}</b>
                    </label>`).join('')}
                </div>

                <div class="v3-qty-row">
                  <span style="font-size:14px;font-weight:600;color:var(--text-2);">Quantity</span>
                  <div class="v3-stepper">
                    <button type="button" data-qty-delta="-1" aria-label="Decrease">−</button>
                    <output id="v3-pdp-qty-out">1</output>
                    <input type="hidden" id="v3-pdp-qty" name="quantity" value="1"/>
                    <button type="button" data-qty-delta="1" aria-label="Increase">+</button>
                  </div>
                </div>

                <div style="display:grid;gap:10px;">
                  <button type="submit" class="v3-btn v3-btn-accent" style="width:100%;">Buy now →</button>
                  <button type="button" id="v3-pdp-add" class="v3-btn v3-btn-glass" style="width:100%;">Add to cart</button>
                </div>
              </form>
            </div>
          </div>

          ${renderProductDescription(prod && prod.description)}

          ${related.length ? `
            <div style="margin-top:56px;">
              <div class="v3-sec-head"><h2>More for ${esc(gameName)}</h2></div>
              <div class="v3-prod-grid">${related.map((p) => renderProductCard(p, currency)).join('')}</div>
            </div>` : ''}
        </div>
      </section>`;

    return renderShell({ title: `${title} — ${gameName} | SlickCheats`, activeNav: slug === 'dma' ? 'dma' : 'store', currency, bodyHtml });
  }

  // -------------------------------------------------------------------------
  // LIVE STATUS (/status/)
  // -------------------------------------------------------------------------
  function renderStatusPage({ currency }) {
    const tracked = PRODUCTS.filter((p) => p.t);
    const bodyHtml = `
      <section class="v3-section">
        <div class="v3-wrap">
          <div class="v3-sec-head">
            <div>
              <h1 style="margin:0;font-family:var(--font-display);font-size:clamp(32px,4vw,46px);font-weight:700;letter-spacing:-0.04em;">Live Product Status</h1>
              <p>${statusCounts.undetected} of ${statusCounts.total} tracked products undetected right now.</p>
            </div>
            <input class="v3-input" style="max-width:300px;" data-v3-filter-input="" placeholder="Filter by product or game…"/>
          </div>

          <div class="v3-pill-rail">
            <button type="button" class="v3-pill is-active" data-v3-filter-btn="all">All (${tracked.length})</button>
            <button type="button" class="v3-pill" data-v3-filter-btn="st-undetected">Undetected (${statusCounts.undetected})</button>
            <button type="button" class="v3-pill" data-v3-filter-btn="st-maintenance">Updating (${statusCounts.updating})</button>
            <button type="button" class="v3-pill" data-v3-filter-btn="st-testing">Testing (${statusCounts.testing})</button>
            <button type="button" class="v3-pill" data-v3-filter-btn="st-down">Risky (${statusCounts.risky})</button>
          </div>

          <div class="v3-glass v3-pad">
            <div class="v3-list">
              ${tracked.map((p) => {
                const slug = gameSlugFromRoute(p.u);
                return `
                  <a class="v3-row" href="${esc(p.u)}" data-v3-filter-item="" data-tag="${esc(p.t)}" data-search="${esc((p.n + ' ' + slug + ' ' + p.l).toLowerCase())}">
                    <div class="v3-row-left">
                      <img class="v3-row-thumb" src="${esc(p.i)}" alt="" loading="lazy"/>
                      <div><strong>${esc(p.n)}</strong><small>${esc(slug.replace(/-/g, ' '))}</small></div>
                    </div>
                    <span class="v3-status-pill ${esc(p.t)}"><i></i>${esc(p.l)}</span>
                  </a>`;
              }).join('')}
            </div>
          </div>
        </div>
      </section>`;
    return renderShell({ title: 'Live Status — SlickCheats', activeNav: 'status', currency, bodyHtml });
  }

  // -------------------------------------------------------------------------
  // AUTH (/login/ & /register/)
  // -------------------------------------------------------------------------
  function renderAuthPage(mode, { currency }) {
    const isReg = mode === 'register';
    const bodyHtml = `
      <section class="v3-wrap">
        <div class="v3-auth-shell">
          <div class="v3-glass v3-stage-card" style="min-height:460px;flex-direction:column;padding:36px;text-align:center;">
            <div class="v3-stage-art" style="width:240px;height:240px;">
              <img src="/assets/3d/hero-crystal-core.jpg?v=1" alt=""/>
            </div>
            <h2 style="margin:14px 0 8px;font-family:var(--font-display);font-size:28px;">Your Key Vault Awaits.</h2>
            <p style="margin:0;max-width:340px;color:var(--text-2);font-size:14px;">Manage orders, pay pending crypto invoices, copy license keys, and download loaders in one place.</p>
          </div>

          <div class="v3-glass v3-pad">
            <h1 style="margin:0 0 6px;font-family:var(--font-display);font-size:30px;font-weight:700;">${isReg ? 'Create account' : 'Welcome back'}</h1>
            <p style="margin:0 0 22px;color:var(--text-2);font-size:14px;">${isReg ? 'Register to access instant key delivery & order tracking.' : 'Sign in to your SlickCheats account.'}</p>
            <div id="v3-auth-err" hidden="" style="margin-bottom:14px;padding:11px 14px;border-radius:11px;background:rgba(248,113,113,0.12);border:1px solid rgba(248,113,113,0.35);color:#fca5a5;font-size:13px;"></div>
            <form data-v3-auth-form="${isReg ? 'register' : 'login'}">
              ${isReg ? `<div class="v3-field"><label for="v3-user">Display name</label><input class="v3-input" id="v3-user" name="username" required placeholder="Your username"/></div>` : ''}
              <div class="v3-field">
                <label for="v3-email">Email address</label>
                <input class="v3-input" id="v3-email" name="${isReg ? 'email_address' : 'auth'}" type="email" required placeholder="you@example.com"/>
              </div>
              <div class="v3-field">
                <label for="v3-pass">Password</label>
                <input class="v3-input" id="v3-pass" name="password" type="password" required minlength="6" placeholder="••••••••"/>
              </div>
              <button type="submit" class="v3-btn v3-btn-primary" style="width:100%;margin-top:6px;">${isReg ? 'Create account →' : 'Sign in →'}</button>
            </form>
            <p style="margin:18px 0 0;text-align:center;font-size:13.5px;color:var(--text-2);">
              ${isReg ? 'Already have an account? <a href="/login/" style="color:var(--accent-hi);font-weight:600;">Sign in</a>' : 'New here? <a href="/register/" style="color:var(--accent-hi);font-weight:600;">Create an account</a>'}
            </p>
          </div>
        </div>
      </section>`;
    return renderShell({ title: `${isReg ? 'Register' : 'Sign In'} — SlickCheats`, currency, bodyHtml });
  }

  // -------------------------------------------------------------------------
  // -------------------------------------------------------------------------
  // REVIEWS PAGE (/reviews/?page=N) — 253 verified reviews, paginated
  // -------------------------------------------------------------------------
  function renderReviewsPage({ currency, page = 1 }) {
    const PER_PAGE = 24;
    const total = ALL_REVIEWS.length;
    const totalPages = Math.max(1, Math.ceil(total / PER_PAGE));
    const current = Math.min(totalPages, Math.max(1, parseInt(page, 10) || 1));
    const startIdx = (current - 1) * PER_PAGE;
    const slice = ALL_REVIEWS.slice(startIdx, startIdx + PER_PAGE);
    const showFrom = total ? startIdx + 1 : 0;
    const showTo = Math.min(total, startIdx + slice.length);

    function buildPageHref(p) {
      return p <= 1 ? '/reviews/' : `/reviews/?page=${p}`;
    }

    const pageNumbers = [];
    for (let i = 1; i <= totalPages; i++) {
      pageNumbers.push(
        `<a class="v3-page-btn${i === current ? ' is-active' : ''}" href="${buildPageHref(i)}"${i === current ? ' aria-current="page"' : ''}>${i}</a>`
      );
    }

    const paginationHtml = `
      <nav class="v3-pagination" aria-label="Reviews pagination">
        ${current > 1
          ? `<a class="v3-page-btn v3-page-nav" href="${buildPageHref(current - 1)}">← Previous</a>`
          : `<span class="v3-page-btn v3-page-nav is-disabled" aria-disabled="true">← Previous</span>`}
        <div class="v3-page-nums">${pageNumbers.join('')}</div>
        ${current < totalPages
          ? `<a class="v3-page-btn v3-page-nav" href="${buildPageHref(current + 1)}">Next →</a>`
          : `<span class="v3-page-btn v3-page-nav is-disabled" aria-disabled="true">Next →</span>`}
      </nav>`;

    const bodyHtml = `
      <section class="v3-section">
        <div class="v3-wrap">
          <div class="v3-sec-head">
            <div>
              <span class="v3-hero-eyebrow" style="margin-bottom:12px;">VERIFIED BUYER FEEDBACK</span>
              <h1 style="margin:0;font-family:var(--font-display);font-size:clamp(30px,4vw,46px);font-weight:700;letter-spacing:-0.04em;">5.0 / 5.0 Verified Reviews</h1>
              <p>${total} verified customer reviews — 100% instant automated delivery.</p>
            </div>
          </div>

          <div class="v3-reviews-summary v3-glass">
            <div class="v3-reviews-metric">
              <strong class="v3-reviews-score">5.0</strong>
              <div>
                <div class="v3-reviews-stars">★★★★★</div>
                <span>Based on ${total} verified orders</span>
              </div>
            </div>
            <div class="v3-reviews-meta">
              <span class="v3-reviews-pill"><strong>100%</strong> 5-Star Rating</span>
              <span class="v3-reviews-pill">Showing <strong>${showFrom}–${showTo}</strong> of <strong>${total}</strong> · Page <strong>${current}</strong> / ${totalPages}</span>
            </div>
          </div>

          <div class="v3-reviews-grid">
            ${slice.map((r) => `
              <article class="v3-glass v3-review-card" data-spotlight="">
                <div class="v3-review-top">
                  <div class="v3-review-stars" aria-label="5 out of 5 stars">★★★★★</div>
                  <span class="v3-review-badge">Verified</span>
                </div>
                <p class="v3-review-quote">“${esc(r.quote)}”</p>
                <div class="v3-review-foot">
                  <strong>${esc(r.author)}</strong>
                  <span>${esc(r.date)}</span>
                </div>
              </article>`).join('')}
          </div>

          ${paginationHtml}
        </div>
      </section>`;

    return renderShell({
      title: current > 1 ? `Customer Reviews (Page ${current}) — SlickCheats` : 'Customer Reviews — SlickCheats',
      activeNav: 'reviews',
      currency,
      bodyHtml,
    });
  }

  // -------------------------------------------------------------------------
  // SECONDARY PAGES (DMA, Reviews, Support, FAQ, Forums, Shipping, Online, Agreements)
  // -------------------------------------------------------------------------
  function renderSimplePage(kind, { currency, page = 1 }) {
    if (kind === 'dma') return renderGamePage('dma', { currency });
    if (kind === 'reviews') return renderReviewsPage({ currency, page });

    const pages = {
      support: {
        nav: 'support',
        title: 'Support Desk — SlickCheats',
        h1: '24/7 Support Desk',
        sub: 'Fast answers before you buy and step-by-step setup help after.',
        content: `<div class="v3-bento-grid">
          <div class="v3-bento-card span-7">
            <div class="v3-bento-copy">
              <h3>Discord Community & Tickets</h3>
              <p>Join our official Discord server for instant ticket support, live status pings, and setup walkthroughs.</p>
              <div style="margin-top:18px;"><a class="v3-btn v3-btn-accent" href="https://discord.gg/slickcheats" target="_blank" rel="noopener">Join SlickCheats Discord →</a></div>
            </div>
            <div class="v3-bento-art"><img src="/assets/3d/bento-discord.svg?v=3" alt=""/></div>
          </div>
          <div class="v3-bento-card span-5">
            <div class="v3-bento-copy">
              <h3>Order & Key Lookup</h3>
              <p>Already ordered? View your pending invoices, active license keys, and downloads in your account.</p>
              <div style="margin-top:18px;"><a class="v3-btn v3-btn-glass" href="/account/">Open My Account →</a></div>
            </div>
            <div class="v3-bento-art"><img src="/assets/3d/bento-orders.jpg?v=1" alt=""/></div>
          </div>
        </div>`,
      },
      faq: {
        nav: 'support',
        title: 'FAQ — SlickCheats',
        h1: 'Frequently Asked Questions',
        sub: 'Everything you need to know about orders, crypto payments, keys, and setup.',
        content: `<div class="v3-faq-list">
          ${[
            ['How fast do I receive my key?', 'Keys are generated and delivered automatically the second your payment clears. Crypto payments confirm after 1 network confirmation.'],
            ['How long is a crypto invoice valid?', 'Every crypto invoice locks your exact live exchange rate for 60 minutes. You can also resume payment anytime from Account → My Orders.'],
            ['Which cryptocurrencies are supported?', 'Litecoin (LTC), Solana (SOL), USDT (ERC-20), Ethereum (ETH), and Bitcoin (BTC) — all with an automatic 5% discount.'],
            ['What do I need before launching software?', 'Disable conflicting overlays, run the loader as Administrator, and follow the setup guide linked inside your account.'],
          ].map(([q, a]) => `<div class="v3-faq-item"><button type="button" class="v3-faq-q" aria-expanded="false"><span>${esc(q)}</span><span class="v3-faq-ico">+</span></button><div class="v3-faq-a"><div class="v3-faq-a-inner">${esc(a)}</div></div></div>`).join('')}
        </div>`,
      },
      forums: {
        nav: '',
        title: 'Community — SlickCheats',
        h1: 'SlickCheats Community',
        sub: 'Release changelogs, status announcements, and member discussions live on our Discord.',
        content: `<div class="v3-glass v3-pad"><p style="margin:0 0 16px;color:var(--text-2);">All live changelogs, loader updates, and customer channels are hosted in real time on our Discord server.</p><a class="v3-btn v3-btn-accent" href="https://discord.gg/slickcheats" target="_blank" rel="noopener">Open Discord →</a></div>`,
      },
      shipping: {
        nav: 'dma',
        title: 'Shipping — SlickCheats',
        h1: 'DMA Hardware Shipping',
        sub: 'Tracked worldwide dispatch for PCIe DMA cards, fusers, and complete bundles.',
        content: `<div class="v3-glass v3-pad"><p style="margin:0;color:var(--text-2);line-height:1.7;">Software keys are delivered digitally and instantaneously. Physical DMA hardware orders ship with tracked courier service within 1–2 business days, with tracking numbers posted directly to your account dashboard.</p></div>`,
      },
      online: {
        nav: '',
        title: 'Who Is Online — SlickCheats',
        h1: 'Live Store Activity',
        sub: '24 members currently browsing SlickCheats.',
        content: `<div class="v3-glass v3-pad"><span class="v3-status-pill st-undetected"><i></i>24 online now</span><p style="margin:14px 0 0;color:var(--text-2);">All storefront services, key vault delivery, and crypto invoice verifiers are operating normally.</p></div>`,
      },
    };

    const p = pages[kind] || {
      nav: '',
      title: `${kind.replace(/-/g, ' ')} — SlickCheats`,
      h1: kind.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
      sub: 'SlickCheats Storefront Policy',
      content: `<div class="v3-glass v3-pad"><p style="margin:0;color:var(--text-2);line-height:1.75;">All digital license keys are delivered automatically upon payment confirmation. Cryptocurrency payments include an automatic 5% discount and lock the live conversion rate for 60 minutes. For billing or order assistance, contact our support desk via <a href="/support/" style="color:var(--accent-hi);">/support/</a>.</p></div>`,
    };

    const bodyHtml = `
      <section class="v3-section">
        <div class="v3-wrap">
          <div class="v3-sec-head">
            <div>
              <h1 style="margin:0;font-family:var(--font-display);font-size:clamp(30px,4vw,44px);font-weight:700;letter-spacing:-0.04em;">${esc(p.h1)}</h1>
              <p>${esc(p.sub)}</p>
            </div>
          </div>
          ${p.content}
        </div>
      </section>`;
    return renderShell({ title: p.title, activeNav: p.nav, currency, bodyHtml });
  }

  return {
    renderShell,
    renderHome,
    renderStoreCatalog,
    renderGamePage,
    renderProductPage,
    renderStatusPage,
    renderReviewsPage,
    renderAuthPage,
    renderSimplePage,
  };
}

module.exports = { createV3Renderer };
