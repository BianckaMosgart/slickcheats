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

const ICONS = {
  bolt: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z"/></svg>',
  shield: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/></svg>',
  card: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/></svg>',
  headset: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 18v-6a9 9 0 0 1 18 0v6"/><path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"/></svg>',
  lock: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>',
  key: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6"/><path d="m15.5 7.5 3 3L22 7l-3-3"/></svg>',
  mail: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg>',
  discord: '<svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor"><path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994.021-.041.001-.09-.041-.106a13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z"/></svg>',
  discordLg: '<svg width="28" height="28" viewBox="0 0 24 24" fill="currentColor"><path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994.021-.041.001-.09-.041-.106a13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z"/></svg>',
  arrowRight: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>',
  star: '<svg class="v3-star-svg" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.286 3.957a1 1 0 0 0 .95.69h4.162c.969 0 1.371 1.24.588 1.81l-3.368 2.447a1 1 0 0 0-.364 1.118l1.287 3.957c.3.921-.755 1.688-1.54 1.118l-3.368-2.447a1 1 0 0 0-1.175 0l-3.368 2.447c-.784.57-1.838-.197-1.539-1.118l1.287-3.957a1 1 0 0 0-.364-1.118L2.063 9.384c-.783-.57-.38-1.81.588-1.81h4.162a1 1 0 0 0 .95-.69l1.286-3.957z"/></svg>',
  starEmpty: '<svg class="v3-star-svg" viewBox="0 0 20 20" fill="currentColor" style="opacity:0.22;color:#94a3b8;" aria-hidden="true"><path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.286 3.957a1 1 0 0 0 .95.69h4.162c.969 0 1.371 1.24.588 1.81l-3.368 2.447a1 1 0 0 0-.364 1.118l1.287 3.957c.3.921-.755 1.688-1.54 1.118l-3.368-2.447a1 1 0 0 0-1.175 0l-3.368 2.447c-.784.57-1.838-.197-1.539-1.118l1.287-3.957a1 1 0 0 0-.364-1.118L2.063 9.384c-.783-.57-.38-1.81.588-1.81h4.162a1 1 0 0 0 .95-.69l1.286-3.957z"/></svg>',
};

function renderStars(count = 5, size = 14) {
  const filled = Math.min(5, Math.max(1, Math.round(Number(count) || 5)));
  const empty = 5 - filled;
  return `<span class="v3-stars" style="--star-size:${size}px;" aria-label="${filled} out of 5 stars">${ICONS.star.repeat(filled)}${empty > 0 ? ICONS.starEmpty.repeat(empty) : ''}</span>`;
}

function mergeReviews(liveReviews = []) {
  const live = Array.isArray(liveReviews) ? liveReviews : [];
  const combined = [...live, ...ALL_REVIEWS];
  const total = combined.length;
  const sum = combined.reduce((acc, r) => acc + Math.min(5, Math.max(1, Number(r.rating) || 5)), 0);
  const fiveStars = combined.filter((r) => (Number(r.rating) || 5) >= 5).length;
  const avg = total ? (sum / total).toFixed(1) : '5.0';
  const fiveStarPct = total ? Math.round((fiveStars / total) * 100) : 100;
  return { combined, total, avg, fiveStarPct };
}

function renderReviewCard(r, extraClass = '') {
  const rating = Math.min(5, Math.max(1, Number(r.rating) || 5));
  const replyHtml = r.adminReply
    ? `<div style="margin-top:12px;padding:10px 12px;border-radius:10px;background:rgba(59,130,246,0.10);border:1px solid rgba(96,165,250,0.28);">
         <div style="font-size:11px;font-weight:700;letter-spacing:0.04em;color:#93c5fd;margin-bottom:4px;display:flex;align-items:center;gap:6px;">
           <span style="width:6px;height:6px;border-radius:999px;background:#60a5fa;display:inline-block;"></span>
           SlickCheats Team Reply
         </div>
         <div style="font-size:12.5px;line-height:1.5;color:#dbeafe;white-space:pre-line;word-break:break-word;">${esc(r.adminReply)}</div>
       </div>`
    : '';
  return `
    <article class="v3-review-card${extraClass ? ' ' + extraClass : ''}">
      <div>
        <div class="v3-review-top" style="margin-bottom:12px;">
          ${renderStars(rating, 14)}
          <span class="v3-review-badge">Verified</span>
        </div>
        ${r.productName ? `<div style="font-size:11.5px;font-weight:600;color:#93c5fd;margin-bottom:6px;">${esc(r.productName)}</div>` : ''}
        <p class="v3-review-quote">“${esc(r.quote)}”</p>
        ${replyHtml}
      </div>
      <div class="v3-review-foot">
        <span class="v3-review-author">
          <span class="v3-review-av">${esc((r.author || 'V')[0].toUpperCase())}</span>
          <strong>${esc(r.author)}</strong>
        </span>
        <span>${esc(r.date)}</span>
      </div>
    </article>`;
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

  function getPriceBoundsEur(p) {
    const prod = catalog && catalog[p.u];
    const vars = prod && prod.variants ? Object.values(prod.variants) : [];
    const nums = vars.map((v) => Number(v.price)).filter((n) => Number.isFinite(n) && n > 0);
    if (nums.length) return { min: Math.min(...nums), max: Math.max(...nums) };
    const fallback = parseFloat(String(p.p || '0').replace(/[^0-9.]/g, '')) || 0;
    return { min: fallback, max: fallback };
  }

  function renderProductCard(p, currency) {
    const slug = gameSlugFromRoute(p.u);
    const gameObj = GAMES.find((g) => gameSlugFromRoute(g.u) === slug);
    const catName = gameObj ? gameObj.n : (slug === 'dma' ? 'DMA Hardware' : slug.replace(/-/g, ' '));
    const badge = p.t
      ? `<span class="v3-status-pill ${esc(p.t)}"><i></i>${esc(p.l || 'Live')}</span>`
      : `<span class="v3-status-pill"><i></i>Available</span>`;
    const bounds = getPriceBoundsEur(p);
    const minStr = formatFromEurStr(String(bounds.min), currency);
    const maxStr = bounds.max > bounds.min ? formatFromEurStr(String(bounds.max), currency) : '';
    const priceText = maxStr ? `${minStr} – ${maxStr}` : minStr;
    const actionEl = p.o === 'soldout'
      ? `<span style="font-size:12px;color:var(--warn);font-weight:600;">Sold out</span>`
      : `<span class="v3-shop-arrow" aria-hidden="true">${ICONS.arrowRight}</span>`;
    const rawProdImg = String(p.i || '').trim();
    const prodImg = (!rawProdImg || /\/(disconnect-fortnite|fortnite-external)\.png(\?|$)/i.test(rawProdImg))
      ? (slug === 'fortnite' ? '/assets/products/fortnite-external-box.webp?v=6' : rawProdImg)
      : rawProdImg;
    return `
      <a class="v3-prod-card" href="${esc(p.u)}" data-spotlight="" data-v3-filter-item="" data-price="${bounds.min.toFixed(2)}" data-tag="${esc(slug)}" data-search="${esc((p.n + ' ' + catName + ' ' + p.s).toLowerCase())}">
        <div class="v3-prod-media">
          <img src="${esc(prodImg)}" alt="${esc(p.n)}" loading="lazy" decoding="async"/>
          ${badge}
        </div>
        <div class="v3-prod-body">
          <span class="v3-prod-cat"><i></i>${esc(catName)}</span>
          <h3 class="v3-prod-title">${esc(p.n)}</h3>
          <div class="v3-prod-foot">
            <div class="v3-price-stack">
              <small>FROM</small>
              <strong>${esc(priceText)}</strong>
            </div>
            ${actionEl}
          </div>
        </div>
      </a>`;
  }

  function renderShell({ title, description, activeNav = '', currency = 'EUR', extraHead = '', bodyHtml = '', reviewCount = ALL_REVIEWS.length }) {
    const curCode = CURRENCIES[currency] ? currency : 'EUR';
    const navItems = [
      { key: 'home', href: '/', label: 'Home' },
      { key: 'store', href: '/store/', label: 'Catalog' },
      { key: 'status', href: '/status/', label: 'Status' },
      { key: 'reviews', href: '/reviews/', label: 'Reviews' },
      { key: 'support', href: '/support/', label: 'Support' },
    ];
    const curOptions = Object.keys(CURRENCIES).map((code) => {
      const c = CURRENCIES[code];
      const active = code === curCode ? 'border-color:rgba(96,165,250,0.6);background:rgba(59,130,246,0.16);color:#fff;' : '';
      return `<button type="submit" name="locale_currency" value="${esc(code)}" class="v3-pill" style="${active}display:flex;justify-content:space-between;width:100%;"><span>${esc(code)}</span><span style="font-family:var(--font-mono);color:var(--text-3);">${esc(c.symbol.trim())}</span></button>`;
    }).join('');

    const liveGameNames = GAMES.map((g) => g.n).filter(Boolean);
    const liveGamesLabel = liveGameNames.length > 1
      ? `${liveGameNames.slice(0, -1).join(', ')} & ${liveGameNames[liveGameNames.length - 1]}`
      : (liveGameNames[0] || 'Fortnite');
    const pageTitle = title || 'SlickCheats';
    const pageDesc = description || `Undetected ${liveGamesLabel} software with instant key delivery, live status monitoring, and 5% off every crypto checkout.`;
    const ogImg = '__OG_ORIGIN__/assets/og-banner.png?v=1';

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8"/>
  <meta name="viewport" content="width=device-width, initial-scale=1"/>
  <meta name="theme-color" content="#2563eb"/>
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
  <link rel="shortcut icon" href="/assets/slick-logo.svg?v=xmas1" type="image/svg+xml"/>
  <link rel="preconnect" href="https://fonts.googleapis.com"/>
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin=""/>
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@500;600;700&family=Plus+Jakarta+Sans:wght@500;600;700;800&display=swap" rel="stylesheet"/>
  <link href="/assets/v3/core.css?v=54" rel="stylesheet"/>
  ${extraHead}
</head>
<body class="v3-xmas">
  <header class="v3-nav-wrap">
    <nav class="v3-nav" aria-label="Main navigation">
      <a class="v3-brand" href="/">
        <span class="v3-brand-mark"><img src="/assets/slick-logo.svg?v=xmas1" alt="" width="36" height="36"/></span>
        <span>Slick<em>Cheats</em></span>
      </a>

      <div class="v3-links">
        ${navItems.map((it) => `<a class="v3-link${activeNav === it.key ? ' is-active' : ''}" href="${it.href}">${it.label}</a>`).join('')}
      </div>

      <div class="v3-nav-actions">
        <button type="button" class="v3-icon-btn v3-search-trigger v3-hide-sm" data-v3-open-search="" aria-label="Search store" title="Search store">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
        </button>

        <button type="button" class="v3-icon-btn" data-v3-open-currency="" aria-label="Currency">
          <span>${esc(curCode)}</span>
        </button>

        <a class="v3-icon-btn v3-hide-sm" href="https://discord.gg/slickcheats" target="_blank" rel="noopener" aria-label="Join Discord" title="Discord">
          ${ICONS.discord}
        </a>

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

      <div class="v3-xmas-lights" aria-hidden="true">
        <svg class="v3-xmas-wire" viewBox="0 0 1120 14" preserveAspectRatio="none" fill="none">
          <path d="M0,1 Q46,13 93,2 Q140,13 186,2 Q233,13 280,2 Q326,13 373,2 Q420,13 466,2 Q513,13 560,2 Q606,13 653,2 Q700,13 746,2 Q793,13 840,2 Q886,13 933,2 Q980,13 1026,2 Q1073,13 1120,1" stroke="rgba(148,163,184,0.36)" stroke-width="1.3"/>
        </svg>
        <div class="v3-xmas-bulbs">
          <span class="xb xb-r" style="--xd:0s"></span>
          <span class="xb xb-g" style="--xd:0.45s"></span>
          <span class="xb xb-b" style="--xd:0.95s"></span>
          <span class="xb xb-w" style="--xd:1.45s"></span>
          <span class="xb xb-e" style="--xd:0.75s"></span>
          <span class="xb xb-r" style="--xd:1.85s"></span>
          <span class="xb xb-g" style="--xd:0.3s"></span>
          <span class="xb xb-b" style="--xd:1.3s"></span>
          <span class="xb xb-w" style="--xd:0.85s"></span>
          <span class="xb xb-r" style="--xd:2.05s"></span>
          <span class="xb xb-e" style="--xd:0.4s"></span>
          <span class="xb xb-g" style="--xd:1.5s"></span>
          <span class="xb xb-b" style="--xd:0.65s"></span>
          <span class="xb xb-r" style="--xd:1.2s"></span>
        </div>
      </div>
    </nav>
  </header>

  <main class="v3-main">${bodyHtml}</main>

  <footer class="v3-footer">
    <div class="v3-wrap">
      <div class="v3-footer-grid">
        <div>
          <a class="v3-brand" href="/" style="margin-bottom:14px;">
            <span class="v3-brand-mark"><img src="/assets/slick-logo.svg?v=xmas1" alt="" width="36" height="36"/></span>
            <span>Slick<em>Cheats</em></span>
          </a>
          <p style="margin:0;max-width:300px;font-size:13.5px;color:var(--text-2);line-height:1.6;">
            Verified game software with instant automated delivery, live status monitoring, and 24/7 Discord support.
          </p>
        </div>
        <div>
          <h4>Storefront</h4>
          <ul>
            <li><a href="/store/">Catalog (${PRODUCTS.length})</a></li>
            <li><a href="/status/">Live Status</a></li>
            <li><a href="/reviews/">Reviews (${reviewCount})</a></li>
            <li><a href="/support/">Support</a></li>
          </ul>
        </div>
        <div>
          <h4>Account</h4>
          <ul>
            <li><a href="/account/">My Orders &amp; Keys</a></li>
            <li><a href="/store/cart/">Checkout</a></li>
            <li><a href="/faq/">FAQ</a></li>
            <li><a href="https://discord.gg/slickcheats" target="_blank" rel="noopener">Discord Server</a></li>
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
        <span style="font-family:var(--font-mono);font-size:12px;">Visa · Mastercard · Apple Pay · LTC · SOL · USDT · ETH · BTC (-5%)</span>
      </div>
    </div>
  </footer>

  <!-- Instant Search Modal -->
  <div class="v3-backdrop" id="v3-search-modal" role="dialog" aria-modal="true" aria-label="Search store">
    <div class="v3-modal">
      <div class="v3-modal-head">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#60a5fa" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
        <input id="v3-search-input" class="v3-input" style="border:0;background:transparent;padding:0;height:36px;box-shadow:none;" placeholder="Search ${GAMES.length} ${GAMES.length === 1 ? 'game' : 'games'} &amp; ${PRODUCTS.length} ${PRODUCTS.length === 1 ? 'product' : 'products'}…" autocomplete="off"/>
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
        <strong style="font-family:var(--font-display);font-size:17px;">Menu</strong>
        <button type="button" class="v3-icon-btn" data-v3-close-mobile="" aria-label="Close menu" style="height:32px;padding:0 10px;">✕</button>
      </div>
      <div style="display:grid;gap:8px;padding:18px 0;">
        ${navItems.map((it) => `<a class="v3-row" href="${it.href}"><strong>${it.label}</strong><span>→</span></a>`).join('')}
        <button type="button" class="v3-row" data-v3-close-mobile="" data-v3-open-search="" style="width:100%;cursor:pointer;text-align:left;"><strong>Search Store</strong><span>→</span></button>
        <a class="v3-row" href="/account/"><strong>Account &amp; Keys</strong><span>→</span></a>
        <a class="v3-row" href="/store/cart/"><strong>Cart &amp; Checkout</strong><span>→</span></a>
        <a class="v3-row" href="https://discord.gg/slickcheats" target="_blank" rel="noopener"><strong>Discord Server</strong><span>→</span></a>
      </div>
    </div>
  </div>

  <!-- Christmas 10% Coupon Modal (1x per user via persistent cookie + localStorage) -->
  <div class="v3-backdrop v3-xmas-exit-backdrop" id="v3-xmas-exit-modal" role="dialog" aria-modal="true" aria-labelledby="v3-xmas-exit-title" inert>
    <div class="v3-modal v3-xmas-exit-card">
      <button type="button" class="v3-xmas-exit-close" data-v3-close-exit="" aria-label="Close offer">✕</button>
      <div class="v3-xmas-exit-badge">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 2v20M2 12h20M4.93 4.93l14.14 14.14M19.07 4.93 4.93 19.07"/></svg>
        <span>Christmas Offer · 10% Off</span>
      </div>
      <h2 id="v3-xmas-exit-title">Christmas <span>10% Off</span></h2>
      <p class="v3-xmas-exit-sub">Celebrate Christmas with 10% off your order. Enter the coupon code below at checkout.</p>

      <div class="v3-xmas-code-box">
        <div class="v3-xmas-code-left">
          <small>COUPON CODE</small>
          <strong id="v3-xmas-code-val">10CHRISTMAS</strong>
        </div>
        <button type="button" class="v3-xmas-copy-btn" id="v3-xmas-copy-btn" data-copy-code="10CHRISTMAS">Copy code</button>
      </div>

      <div class="v3-xmas-exit-actions">
        <a class="v3-btn v3-btn-white" href="/store/" data-v3-claim-exit="">Claim 10% Off <span class="v3-btn-arrow">→</span></a>
        <button type="button" class="v3-xmas-exit-dismiss" data-v3-close-exit="">No thanks</button>
      </div>
    </div>
  </div>

  <script defer src="/assets/v3/app.js?v=15"></script>
</body>
</html>`;
  }

  // -------------------------------------------------------------------------
  // HOMEPAGE (/) — Full Redesign Inspired by L-Market / getcheats.gg / HydroShop
  // -------------------------------------------------------------------------
  function renderHome({ currency, liveReviews = [] }) {
    const gamesList = GAMES.slice(0, 8);
    const gamesGridClass = gamesList.length >= 4 ? 'has-4' : (gamesList.length === 3 ? 'has-3' : '');
    const popularProducts = PRODUCTS.slice(0, 8);
    const prodGridClass = popularProducts.length === 2 ? 'is-two' : '';
    const liveFeed = PRODUCTS.filter((p) => p.t).slice(0, 8);
    const revStats = mergeReviews(liveReviews);
    const homeReviews = revStats.combined.slice(0, 6);

    const faqs = [
      { q: 'How fast do I get my license key after paying?', a: 'Immediately after payment confirms. Your license key is sent straight to your email with your invoice link (no account required) and saved under My Keys if you are signed in.' },
      { q: 'How does the 5% cryptocurrency discount work?', a: 'Choose Cryptocurrency at checkout (Litecoin, Solana, USDT ERC-20, Ethereum, or Bitcoin) and 5% is deducted automatically with your live exchange rate locked for 60 minutes.' },
      { q: 'Do I need to create an account to buy?', a: 'No. Guest checkout works with just your email address — once payment confirms, your license key and download link arrive directly in your inbox.' },
      { q: 'How do I check if a product is undetected right now?', a: 'Every product displays a live status badge across the store and on the Live Status page so you can verify status before buying or launching.' },
      { q: 'Where do I get setup help if I need it?', a: 'Join discord.gg/slickcheats and open a support ticket anytime — our team helps with setup, loader questions, and orders 24/7.' },
    ];

    const meterBars =
      '<i class="is-ok"></i>'.repeat(statusCounts.undetected) +
      '<i class="is-info"></i>'.repeat(statusCounts.updating) +
      '<i class="is-warn"></i>'.repeat(statusCounts.testing) +
      '<i class="is-down"></i>'.repeat(statusCounts.risky);

    // Featured hero card — pulled strictly from live Supabase catalog (zero hardcoded/fake games)
    const leadProd = popularProducts[0] || PRODUCTS[0] || null;
    const leadBounds = leadProd ? getPriceBoundsEur(leadProd) : { min: 5.99, max: 5.99 };
    const leadMinStr = formatFromEurStr(String(leadBounds.min), currency);
    const heroGamesList = gamesList.map((g) => g.n).filter(Boolean);
    const heroGamesLabel = heroGamesList.length > 1
      ? `${heroGamesList.slice(0, -1).join(', ')} & ${heroGamesList[heroGamesList.length - 1]}`
      : (heroGamesList[0] || 'Fortnite');

    const leadSlug = leadProd ? gameSlugFromRoute(leadProd.u) : 'fortnite';
    const rawLeadTitle = leadProd ? String(leadProd.n || '').trim() : 'Fortnite External';
    const cleanLeadTitle = /^test\b/i.test(rawLeadTitle)
      ? `${heroGamesList[0] || 'Fortnite'} External`
      : rawLeadTitle;
    const leadPortraitImg = leadSlug === 'fortnite'
      ? '/assets/products/hero-fortnite-portrait.svg?v=3'
      : (leadProd ? leadProd.i : '/assets/products/hero-fortnite-portrait.svg?v=3');

    const leadItem = leadProd ? {
      title: cleanLeadTitle,
      img: leadPortraitImg,
      href: leadProd.u,
      price: `From ${leadMinStr}`,
      statusClass: leadProd.t || 'st-undetected',
      statusLabel: leadProd.l || 'Undetected',
    } : {
      title: 'Fortnite External',
      img: '/assets/products/hero-fortnite-portrait.svg?v=3',
      href: '/store/',
      price: 'From €5.99',
      statusClass: 'st-undetected',
      statusLabel: 'Undetected',
    };

    const bodyHtml = `
      <!-- Hero (Centered Glassmorphism Storefront Hero) -->
      <section class="v3-hero">
        <div class="v3-wrap">
          <div class="v3-hero-split">
            <div class="v3-hero-left">
              <div class="v3-hero-badges v3-stagger" style="--stagger-delay:0ms;">
                <a class="v3-hero-rating" href="/reviews/">
                  ${renderStars(5, 13)}
                  <span><strong>${esc(revStats.avg)}</strong> · ${revStats.total} reviews · <strong>300+</strong> orders</span>
                </a>
                <span class="v3-xmas-pill">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 2v20M2 12h20M4.93 4.93l14.14 14.14M19.07 4.93 4.93 19.07"/></svg>
                  Christmas Edition
                </span>
              </div>

              <h1 class="v3-hero-title v3-stagger" style="--stagger-delay:60ms;">
                Play Smarter.
                <span>Stay Undetected.</span>
              </h1>

              <p class="v3-hero-sub v3-stagger" style="--stagger-delay:120ms;">
                Verified external software for ${esc(heroGamesLabel)}. Automated license delivery in seconds — with or without an account.
              </p>

              <div class="v3-hero-cta v3-stagger" style="--stagger-delay:180ms;">
                <a class="v3-btn v3-btn-white" href="#games">Browse Products <span class="v3-btn-arrow">→</span></a>
                <a class="v3-btn v3-btn-glass" href="https://discord.gg/slickcheats" target="_blank" rel="noopener">${ICONS.discord} Join Discord</a>
              </div>

              <button type="button" class="v3-hero-search v3-stagger" style="--stagger-delay:220ms;" data-v3-open-search="">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
                <span>Search games or products…</span>
              </button>

              <div class="v3-pay-strip v3-stagger" style="--stagger-delay:270ms;">
                <div class="v3-pay-badges" aria-label="Accepted payment methods">
                  <img class="v3-pay-logo" src="/assets/payments/visa.svg" alt="Visa" width="45" height="30"/>
                  <img class="v3-pay-logo" src="/assets/payments/mastercard.svg" alt="Mastercard" width="45" height="30"/>
                  <img class="v3-pay-logo" src="/assets/payments/apple-pay.svg" alt="Apple Pay" width="45" height="30"/>
                  <img class="v3-pay-logo" src="/assets/payments/google-pay.svg" alt="Google Pay" width="45" height="30"/>
                  <span class="v3-pay-chip is-crypto">
                    <img src="/assets/payments/btc.svg" alt="Bitcoin" width="16" height="16"/>
                    <img src="/assets/payments/ltc.svg" alt="Litecoin" width="16" height="16"/>
                    <span>Crypto -5%</span>
                  </span>
                </div>
                <div class="v3-trust-line">
                  <span class="v3-trust-item is-ok">${ICONS.shield} Undetected</span>
                  <span class="v3-trust-item">${ICONS.bolt} Instant delivery</span>
                  <span class="v3-trust-item">${ICONS.lock} Encrypted checkout</span>
                  <span class="v3-trust-item">${ICONS.headset} 24/7 support</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- Browse Games (Category Poster Cards) -->
      <section class="v3-section" id="games">
        <div class="v3-wrap">
          <div class="v3-sec-head">
            <div>
              <h2>Browse Games</h2>
              <p>Pick a game to explore available external software.</p>
            </div>
            <a class="v3-head-link" href="/store/">Full catalog →</a>
          </div>

          <div class="v3-games-grid ${gamesGridClass}">
            ${gamesList.map((g) => {
              const slug = gameSlugFromRoute(g.u);
              const catProds = PRODUCTS.filter((p) => gameSlugFromRoute(p.u) === slug);
              const prices = catProds
                .map((p) => parseFloat(String(p.p || '').replace(/[^0-9.]/g, '')))
                .filter((n) => Number.isFinite(n) && n > 0);
              const minPrice = prices.length ? `€${Math.min(...prices).toFixed(2)}` : '€5.99';
              const countLbl = catProds.length === 1 ? '1 product' : `${catProds.length} products`;
              const defaultCatImg = slug === 'fortnite'
                ? '/assets/products/cat-fortnite-banner.webp?v=1'
                : (slug === 'valorant'
                  ? '/assets/products/cat-valorant.svg?v=1'
                  : (slug === 'spoofers'
                    ? '/assets/products/cat-spoofers-banner.webp?v=1'
                    : (slug === 'rob-run' ? '/assets/products/cat-robrun.svg?v=1' : '')));
              const rawCatImg = String(g.i || '').trim();
              const isLegacyCatImg = /\/cat-(fortnite|robrun)\.png(\?|$)/i.test(rawCatImg);
              const catArt = (!rawCatImg || isLegacyCatImg)
                ? (defaultCatImg || '/assets/products/cat-fortnite-banner.webp?v=1')
                : rawCatImg;
              return `
                <a class="v3-game-card v3-reveal" href="${esc(g.u)}">
                  <img class="v3-game-card-bg" src="${esc(catArt)}" alt="${esc(g.n)}" loading="lazy"/>
                  <div class="v3-game-card-scrim"></div>
                  <div class="v3-game-card-top">
                    <span class="v3-game-count-tag"><i></i>${esc(countLbl)}</span>
                  </div>
                  <div class="v3-game-card-foot">
                    <div>
                      <h3>${esc(g.n)}</h3>
                      <div class="v3-game-card-price">From <strong>${esc(formatFromEurStr(minPrice, currency))}</strong></div>
                    </div>
                    <span class="v3-circle-arrow" aria-hidden="true">${ICONS.arrowRight}</span>
                  </div>
                </a>`;
            }).join('')}
          </div>
        </div>
      </section>

      <!-- Why SlickCheats (Clean 4-Column Icon Strip — Zero 3D Images) -->
      <section class="v3-section" style="padding-top:16px;">
        <div class="v3-wrap">
          <div class="v3-feat-strip">
            <article class="v3-why-card v3-reveal">
              <div class="v3-why-ico">${ICONS.bolt}</div>
              <h3>Delivered instantly</h3>
              <p>Keys and downloads arrive automatically by email and in your vault right after payment clears.</p>
            </article>
            <article class="v3-why-card v3-reveal">
              <div class="v3-why-ico is-ok">${ICONS.shield}</div>
              <h3>Live status monitor</h3>
              <p>Real-time status tracking on every product before you buy or launch your game.</p>
            </article>
            <article class="v3-why-card v3-reveal">
              <div class="v3-why-ico">${ICONS.card}</div>
              <h3>Card &amp; Crypto -5%</h3>
              <p>Pay with Visa, Mastercard, Apple Pay, Google Pay, or save 5% automatically with crypto.</p>
            </article>
            <article class="v3-why-card v3-reveal">
              <div class="v3-why-ico">${ICONS.headset}</div>
              <h3>24/7 Discord support</h3>
              <p>Fast setup walkthroughs and direct ticket answers from our team whenever you need help.</p>
            </article>
          </div>
        </div>
      </section>

      <!-- Live Status Monitor -->
      <section class="v3-section" style="padding-top:16px;">
        <div class="v3-wrap">
          <div class="v3-sec-head">
            <div>
              <h2>Live Status</h2>
              <p>Verify build status before buying or launching.</p>
            </div>
            <a class="v3-head-link" href="/status/">Open status page →</a>
          </div>

          <div class="v3-status-panel v3-reveal">
            <div class="v3-status-top">
              <div class="v3-status-summary">
                <span class="v3-status-pill st-undetected"><i></i>All Systems Operational</span>
                <span class="v3-status-metric"><span>${statusCounts.undetected}/${statusCounts.total}</span> <em>Undetected</em></span>
              </div>
              <div class="v3-status-legend">
                <span style="color:var(--ok);">● Undetected <strong>${statusCounts.undetected}</strong></span>
                <span style="color:var(--info);">● Updating <strong>${statusCounts.updating}</strong></span>
                <span style="color:var(--warn);">● Testing <strong>${statusCounts.testing}</strong></span>
                <span style="color:var(--danger);">● Risky <strong>${statusCounts.risky}</strong></span>
              </div>
            </div>
            ${meterBars ? `<div class="v3-meter">${meterBars}</div>` : ''}
            <div class="v3-list">
              ${liveFeed.map((p) => `
                <a class="v3-row" href="${esc(p.u)}">
                  <div class="v3-row-left">
                    <img class="v3-row-thumb" src="${esc(p.i)}" alt=""/>
                    <div><strong>${esc(p.n)}</strong><small>${esc(gameSlugFromRoute(p.u).replace(/-/g, ' '))}</small></div>
                  </div>
                  <span class="v3-status-pill ${esc(p.t)}"><i></i>${esc(p.l)}</span>
                </a>`).join('')}
            </div>
          </div>
        </div>
      </section>

      <!-- Verified Customer Reviews -->
      <section class="v3-section" style="padding-top:16px;">
        <div class="v3-wrap">
          <div class="v3-sec-head">
            <div>
              <h2>Verified Reviews</h2>
              <p>${esc(revStats.avg)} average across ${revStats.total} verified customer orders.</p>
            </div>
            <a class="v3-head-link" href="/reviews/">Read all ${revStats.total} reviews →</a>
          </div>

          <div class="v3-reviews-grid">
            ${homeReviews.map((r) => renderReviewCard(r, 'v3-reveal')).join('')}
          </div>
        </div>
      </section>

      <!-- FAQ Section -->
      <section class="v3-section" style="padding-top:16px;">
        <div class="v3-wrap">
          <div class="v3-faq-split">
            <aside class="v3-faq-aside v3-reveal">
              <h2>Frequently Asked Questions</h2>
              <p>Answers about instant delivery, guest email keys, crypto discounts, and setup support.</p>
              <a class="v3-btn v3-btn-glass" href="/support/" style="height:40px;padding:0 16px;">Open Support Desk →</a>
            </aside>
            <div class="v3-faq-list v3-reveal">
              ${faqs.map((f) => `
                <div class="v3-faq-item">
                  <button type="button" class="v3-faq-q" aria-expanded="false"><span>${esc(f.q)}</span><span class="v3-faq-ico">+</span></button>
                  <div class="v3-faq-a"><div class="v3-faq-a-inner">${esc(f.a)}</div></div>
                </div>`).join('')}
            </div>
          </div>
        </div>
      </section>

      <!-- Clean Discord Community Banner -->
      <section class="v3-section" style="padding-top:12px;padding-bottom:64px;">
        <div class="v3-wrap">
          <div class="v3-discord-banner v3-reveal">
            <div class="v3-discord-banner-left">
              <div class="v3-discord-mark">${ICONS.discordLg}</div>
              <div>
                <h2>Join the SlickCheats Discord</h2>
                <p>Get instant loader updates, live status notifications, and direct 24/7 ticket support at discord.gg/slickcheats.</p>
              </div>
            </div>
            <div class="v3-discord-banner-actions">
              <a class="v3-btn v3-btn-accent" href="https://discord.gg/slickcheats" target="_blank" rel="noopener">${ICONS.discord} Join Discord <span class="v3-btn-arrow">→</span></a>
              <a class="v3-btn v3-btn-glass" href="/status/">Live Status</a>
            </div>
          </div>
        </div>
      </section>`;

    return renderShell({ title: 'SlickCheats — Undetected Game Software', activeNav: 'home', currency, bodyHtml, reviewCount: revStats.total });
  }

  // -------------------------------------------------------------------------
  // SHARED SHOP SHELL (Category Sidebar + Search/Sort + Compact 3-Col Cards)
  // -------------------------------------------------------------------------
  function renderShopView({ activeSlug = 'all', currency }) {
    const isAll = activeSlug === 'all';
    const activeGame = isAll ? null : GAMES.find((g) => gameSlugFromRoute(g.u) === activeSlug);
    const activeName = activeGame ? activeGame.n : (isAll ? 'All Products' : activeSlug.replace(/-/g, ' '));
    const list = isAll ? PRODUCTS : PRODUCTS.filter((p) => gameSlugFromRoute(p.u) === activeSlug);

    const catItems = [
      { slug: 'all', href: '/store/', label: 'All Products', count: PRODUCTS.length },
      ...GAMES.map((g) => {
        const s = gameSlugFromRoute(g.u);
        return {
          slug: s,
          href: g.u,
          label: g.n,
          count: PRODUCTS.filter((p) => gameSlugFromRoute(p.u) === s).length,
        };
      }),
    ];

    const bodyHtml = `
      <section class="v3-section v3-shop-section">
        <div class="v3-wrap">
          <div class="v3-shop-topbar">
            <div class="v3-breadcrumb" style="margin:0;">
              <a href="/">Home</a>
              <span>›</span>
              <a href="/store/">Shop</a>
              ${isAll ? '' : `<span>›</span><span style="color:#fff;">${esc(activeName)}</span>`}
            </div>
            <a class="v3-back-link" href="${isAll ? '/' : '/store/'}">‹ ${isAll ? 'Return to home' : 'All products'}</a>
          </div>

          <div class="v3-shop-layout">
            <aside class="v3-cat-sidebar" aria-label="Categories">
              <div class="v3-cat-head">Category</div>
              <nav class="v3-cat-list">
                ${catItems.map((c) => `
                  <a class="v3-cat-link${c.slug === activeSlug ? ' is-active' : ''}" href="${esc(c.href)}">
                    <span>${esc(c.label)}</span>
                    <em>${c.count}</em>
                  </a>`).join('')}
              </nav>
            </aside>

            <div class="v3-shop-main">
              <div class="v3-shop-controls">
                <div class="v3-shop-search-wrap">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
                  <input class="v3-shop-search" data-v3-filter-input="" placeholder="Search products…"/>
                </div>
                <select class="v3-shop-sort" data-v3-sort="" aria-label="Sort products">
                  <option value="default">Sort: Featured</option>
                  <option value="price-asc">Price: Low to High</option>
                  <option value="price-desc">Price: High to Low</option>
                </select>
              </div>

              <div class="v3-shop-grid" data-v3-sort-grid="">
                ${list.length
                  ? list.map((p) => renderProductCard(p, currency)).join('')
                  : `<div class="v3-glass v3-pad" style="grid-column:1/-1;text-align:center;color:var(--text-2);">No products found in this category yet.</div>`}
              </div>
            </div>
          </div>
        </div>
      </section>`;

    return renderShell({
      title: isAll ? 'Shop Catalog — SlickCheats' : `${activeName} — SlickCheats`,
      activeNav: 'store',
      currency,
      bodyHtml,
    });
  }

  // -------------------------------------------------------------------------
  // STORE CATALOG (/store/)
  // -------------------------------------------------------------------------
  function renderStoreCatalog({ currency }) {
    return renderShopView({ activeSlug: 'all', currency });
  }

  // -------------------------------------------------------------------------
  // GAME COLLECTION PAGE (/store/<game>/)
  // -------------------------------------------------------------------------
  function renderGamePage(slug, { currency }) {
    return renderShopView({ activeSlug: slug, currency });
  }

  function formatInlineBold(text) {
    return esc(text).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  }

  function renderProductDescription(rawDesc) {
    const src = String(rawDesc || '').trim();
    if (!src) return '';
    const lines = src.split(/\r?\n/);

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
  // PRODUCT DETAIL PAGE (/store/<game>/<product>/) — Zero 3D Images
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
    const rawImg = String((prod && prod.image) || (si && si.i) || '').trim();
    const img = (!rawImg || /\/(disconnect-fortnite|fortnite-external)\.png(\?|$)/i.test(rawImg))
      ? (slug === 'fortnite' ? '/assets/products/fortnite-external-box.webp?v=6' : rawImg)
      : rawImg;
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
        }).sort((a, b) => a.priceNum - b.priceNum)
      : [{ id: 'default', label: 'Standard Access', priceNum: 0, formatted: formatFromEurStr(si && si.p, targetCur) }];

    const related = PRODUCTS.filter((p) => gameSlugFromRoute(p.u) === slug && p.u !== normRoute).slice(0, 4);
    const statusBadge = si && si.t
      ? `<span class="v3-status-pill ${esc(si.t)}"><i></i>${esc(si.l)}</span>`
      : `<span class="v3-status-pill st-undetected"><i></i>Available</span>`;

    const bodyHtml = `
      <section class="v3-section">
        <div class="v3-wrap">
          <div class="v3-breadcrumb">
            <a href="/">Home</a> <span>/</span> <a href="/store/">Catalog</a> <span>/</span> <a href="/store/${esc(slug)}/">${esc(gameName)}</a> <span>/</span> <span style="color:#fff;">${esc(title)}</span>
          </div>

          <div class="v3-pdp-grid">
            <div>
              <div class="v3-pdp-media">
                <img src="${esc(img)}" alt="${esc(title)}"/>
              </div>

              <div class="v3-pdp-perks">
                <div class="v3-pdp-perk">
                  <div class="v3-pdp-perk-ico">${ICONS.bolt}</div>
                  <div>
                    <h3>Instant Key Delivery</h3>
                    <p>License key unlocks right after payment confirms — emailed directly even for guest checkouts.</p>
                  </div>
                </div>
                <div class="v3-pdp-perk">
                  <div class="v3-pdp-perk-ico is-ok">${ICONS.card}</div>
                  <div>
                    <h3>Crypto -5% Automatic</h3>
                    <p>Pay with LTC, SOL, USDT, ETH, or BTC for an instant 5% discount at checkout.</p>
                  </div>
                </div>
                <div class="v3-pdp-perk">
                  <div class="v3-pdp-perk-ico">${ICONS.mail}</div>
                  <div>
                    <h3>No Account Required</h3>
                    <p>Your key, PDF invoice, and download link are delivered straight to your email.</p>
                  </div>
                </div>
                <div class="v3-pdp-perk">
                  <div class="v3-pdp-perk-ico">${ICONS.headset}</div>
                  <div>
                    <h3>24/7 Discord Support</h3>
                    <p>Direct setup assistance and ticket help anytime at discord.gg/slickcheats.</p>
                  </div>
                </div>
              </div>
            </div>

            <div class="v3-pdp-panel">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:10px;">
                <span class="v3-prod-cat" style="margin:0;">${esc(gameName)}</span>
                ${statusBadge}
              </div>
              <h1 style="margin:0;font-family:var(--font-display);font-size:30px;font-weight:700;letter-spacing:-0.03em;color:#fff;">${esc(title)}</h1>

              <div style="margin-top:16px;display:flex;align-items:baseline;gap:8px;">
                <strong id="v3-pdp-price" style="font-family:var(--font-display);font-size:36px;font-weight:700;font-variant-numeric:tabular-nums;color:#fff;">${esc(variants[0].formatted)}</strong>
                <span style="font-size:13px;color:var(--text-3);">${esc(targetCur)}</span>
              </div>

              ${(prod && prod.available === false) ? `
              <div style="margin-top:20px;padding:16px 18px;border-radius:16px;background:rgba(245,158,11,0.10);border:1px solid rgba(245,158,11,0.34);color:#fde68a;">
                <div style="font-weight:700;font-size:14.5px;display:flex;align-items:center;gap:8px;margin-bottom:6px;">
                  <span style="width:8px;height:8px;border-radius:999px;background:#f59e0b;display:inline-block;"></span>
                  Currently ${esc((prod && prod.softwareStatus) || 'Updating')} — Purchases Paused
                </div>
                <div style="font-size:13px;line-height:1.5;color:#cbd5e1;">
                  This software is currently being updated for safety and cannot be purchased right now. Join Discord to get notified the moment it is back online.
                </div>
              </div>

              <div class="v3-variant-list" style="opacity:0.55;pointer-events:none;user-select:none;" aria-disabled="true">
                ${variants.map((v, idx) => `
                  <label class="v3-variant-opt">
                    <input type="radio" name="variant" value="${esc(v.id)}" disabled ${idx === 0 ? 'checked' : ''}/>
                    <strong>${esc(v.label)}</strong>
                    <b>${esc(v.formatted)}</b>
                  </label>`).join('')}
              </div>

              <div style="display:grid;gap:10px;margin-top:16px;">
                <button type="button" class="v3-btn v3-btn-glass" disabled style="width:100%;opacity:0.55;cursor:not-allowed;">Currently ${esc((prod && prod.softwareStatus) || 'Updating')} — Unavailable</button>
                <a href="https://discord.gg/slickcheats" target="_blank" rel="noopener" class="v3-btn v3-btn-glass" style="width:100%;text-align:center;">${ICONS.discord} Join Discord for Updates</a>
              </div>
              ` : `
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
                  <button type="submit" class="v3-btn v3-btn-accent" style="width:100%;">Buy now <span class="v3-btn-arrow">→</span></button>
                  <button type="button" id="v3-pdp-add" class="v3-btn v3-btn-glass" style="width:100%;">Add to cart</button>
                </div>

                <div class="v3-pay-badges" style="margin-top:16px;padding-top:14px;border-top:1px solid var(--border);justify-content:flex-start;">
                  <img class="v3-pay-logo" src="/assets/payments/visa.svg" alt="Visa" width="45" height="30"/>
                  <img class="v3-pay-logo" src="/assets/payments/mastercard.svg" alt="Mastercard" width="45" height="30"/>
                  <img class="v3-pay-logo" src="/assets/payments/apple-pay.svg" alt="Apple Pay" width="45" height="30"/>
                  <img class="v3-pay-logo" src="/assets/payments/google-pay.svg" alt="Google Pay" width="45" height="30"/>
                  <span class="v3-pay-chip is-crypto">
                    <img src="/assets/payments/btc.svg" alt="Bitcoin" width="16" height="16"/>
                    <img src="/assets/payments/ltc.svg" alt="Litecoin" width="16" height="16"/>
                    <span>Crypto -5%</span>
                  </span>
                </div>
              </form>`}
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

    return renderShell({ title: `${title} — ${gameName} | SlickCheats`, activeNav: GAMES.some((g) => gameSlugFromRoute(g.u) === slug) ? slug : 'store', currency, bodyHtml });
  }

  // -------------------------------------------------------------------------
  // LIVE STATUS (/status/)
  // -------------------------------------------------------------------------
  function renderStatusPage({ currency }) {
    const tracked = PRODUCTS.filter((p) => p.t);
    const meterBars =
      '<i class="is-ok"></i>'.repeat(statusCounts.undetected) +
      '<i class="is-info"></i>'.repeat(statusCounts.updating) +
      '<i class="is-warn"></i>'.repeat(statusCounts.testing) +
      '<i class="is-down"></i>'.repeat(statusCounts.risky);

    const bodyHtml = `
      <section class="v3-section">
        <div class="v3-wrap">
          <div class="v3-sec-head">
            <div>
              <h1 style="margin:0;font-family:var(--font-display);font-size:clamp(30px,4vw,42px);font-weight:700;letter-spacing:-0.035em;">Live Status</h1>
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

          <div class="v3-status-panel">
            <div class="v3-status-top">
              <div class="v3-status-summary">
                <span class="v3-status-pill st-undetected"><i></i>All Systems Operational</span>
                <span class="v3-status-metric"><span>${statusCounts.undetected}/${statusCounts.total}</span> <em>Undetected</em></span>
              </div>
              <span style="font-family:var(--font-mono);font-size:12px;color:var(--text-3);">Live database telemetry</span>
            </div>
            ${meterBars ? `<div class="v3-meter">${meterBars}</div>` : ''}
            <div class="v3-list">
              ${tracked.map((p) => {
                const slug = gameSlugFromRoute(p.u);
                return `
                  <a class="v3-row" href="${esc(p.u)}" data-v3-filter-item="" data-tag="${esc(p.t)}" data-search="${esc((p.n + ' ' + slug + ' ' + p.l).toLowerCase())}">
                    <div class="v3-row-left">
                      <img class="v3-row-thumb" src="${esc(p.i)}" alt=""/>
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
  // AUTH (/login/ & /register/) — Clean Obsidian Form (Zero 3D Crystal)
  // -------------------------------------------------------------------------
  function renderAuthPage(mode, { currency }) {
    const isReg = mode === 'register';
    const bodyHtml = `
      <section class="v3-wrap">
        <div class="v3-auth-wrap">
          <div style="display:flex;align-items:center;gap:10px;margin-bottom:20px;">
            <span class="v3-brand-mark"><img src="/assets/slick-logo.svg?v=xmas1" alt="" width="36" height="36"/></span>
            <span style="font-family:var(--font-display);font-weight:700;font-size:17px;">Slick<em style="font-style:normal;color:var(--accent-bright);">Cheats</em></span>
          </div>

          <h1 style="margin:0 0 6px;font-family:var(--font-display);font-size:28px;font-weight:700;letter-spacing:-0.03em;">${isReg ? 'Create your account' : 'Sign in'}</h1>
          <p style="margin:0 0 22px;color:var(--text-2);font-size:14px;">${isReg ? 'Keep all your orders, invoices, and license keys in one vault.' : 'Access your orders, license keys, and loader downloads.'}</p>

          <div id="v3-auth-err" hidden="" style="margin-bottom:14px;padding:11px 14px;border-radius:10px;background:rgba(239,68,68,0.12);border:1px solid rgba(239,68,68,0.35);color:#fca5a5;font-size:13px;"></div>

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
            <button type="submit" class="v3-btn v3-btn-accent" style="width:100%;margin-top:8px;">${isReg ? 'Create account →' : 'Sign in →'}</button>
          </form>

          <p style="margin:20px 0 0;text-align:center;font-size:13.5px;color:var(--text-2);">
            ${isReg ? 'Already have an account? <a href="/login/" style="color:var(--accent-bright);font-weight:600;">Sign in</a>' : 'New to SlickCheats? <a href="/register/" style="color:var(--accent-bright);font-weight:600;">Create an account</a>'}
          </p>
        </div>
      </section>`;
    return renderShell({ title: `${isReg ? 'Register' : 'Sign In'} — SlickCheats`, currency, bodyHtml });
  }

  // -------------------------------------------------------------------------
  // REVIEWS PAGE (/reviews/?page=N) — 253 Verified Reviews, Paginated
  // -------------------------------------------------------------------------
  function renderReviewsPage({ currency, page = 1, liveReviews = [] }) {
    const PER_PAGE = 24;
    const revStats = mergeReviews(liveReviews);
    const total = revStats.total;
    const totalPages = Math.max(1, Math.ceil(total / PER_PAGE));
    const current = Math.min(totalPages, Math.max(1, parseInt(page, 10) || 1));
    const startIdx = (current - 1) * PER_PAGE;
    const slice = revStats.combined.slice(startIdx, startIdx + PER_PAGE);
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
          ? `<a class="v3-page-btn" href="${buildPageHref(current - 1)}">← Previous</a>`
          : `<span class="v3-page-btn is-disabled" aria-disabled="true">← Previous</span>`}
        <div class="v3-page-nums">${pageNumbers.join('')}</div>
        ${current < totalPages
          ? `<a class="v3-page-btn" href="${buildPageHref(current + 1)}">Next →</a>`
          : `<span class="v3-page-btn is-disabled" aria-disabled="true">Next →</span>`}
      </nav>`;

    const bodyHtml = `
      <section class="v3-section">
        <div class="v3-wrap">
          <div class="v3-sec-head">
            <div>
              <h1 style="margin:0;font-family:var(--font-display);font-size:clamp(30px,4vw,42px);font-weight:700;letter-spacing:-0.035em;">Customer Reviews</h1>
              <p>${total} verified customer reviews — 100% instant automated delivery.</p>
            </div>
          </div>

          <div class="v3-reviews-summary v3-glass">
            <div class="v3-reviews-metric">
              <strong class="v3-reviews-score">${esc(revStats.avg)}</strong>
              <div>
                <div style="margin-bottom:4px;">${renderStars(Math.round(Number(revStats.avg) || 5), 16)}</div>
                <span>Based on ${total} verified orders</span>
              </div>
            </div>
            <div class="v3-reviews-meta">
              <span class="v3-reviews-pill"><strong>${revStats.fiveStarPct}%</strong> 5-Star Rating</span>
              <span class="v3-reviews-pill">Showing <strong>${showFrom}–${showTo}</strong> of <strong>${total}</strong> · Page <strong>${current}</strong> / ${totalPages}</span>
            </div>
          </div>

          <div class="v3-reviews-grid">
            ${slice.map((r) => renderReviewCard(r)).join('')}
          </div>

          ${paginationHtml}
        </div>
      </section>`;

    return renderShell({
      title: current > 1 ? `Customer Reviews (Page ${current}) — SlickCheats` : 'Customer Reviews — SlickCheats',
      activeNav: 'reviews',
      currency,
      bodyHtml,
      reviewCount: total,
    });
  }

  // -------------------------------------------------------------------------
  // SECONDARY PAGES (Support, FAQ, Forums, Shipping, Agreements — Zero 3D Images)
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
        content: `
          <div class="v3-support-grid">
            <div class="v3-support-card">
              <div>
                <div class="v3-why-ico">${ICONS.discord}</div>
                <h3>Discord Community &amp; Tickets</h3>
                <p>Join our official Discord server for fast ticket support, live status pings, and setup walkthroughs from our team.</p>
              </div>
              <div><a class="v3-btn v3-btn-accent" href="https://discord.gg/slickcheats" target="_blank" rel="noopener">${ICONS.discord} Join SlickCheats Discord →</a></div>
            </div>
            <div class="v3-support-card">
              <div>
                <div class="v3-why-ico is-ok">${ICONS.key}</div>
                <h3>Order &amp; Key Vault</h3>
                <p>Already ordered? View your paid orders, active license keys, invoices, and loader downloads inside your account — or check your order confirmation email.</p>
              </div>
              <div><a class="v3-btn v3-btn-glass" href="/account/">Open My Account →</a></div>
            </div>
          </div>
          <div class="v3-faq-list">
            ${[
              ['How fast do I receive my key?', 'Keys are delivered automatically by email and in your account the second payment clears.'],
              ['I bought without an account — where is my key?', 'Your license key, PDF invoice, and direct order/download link are sent straight to the email you entered at checkout as soon as payment confirms.'],
              ['Which payment methods are accepted?', 'Credit/Debit Card, Apple Pay, and Google Pay via Stripe, plus Litecoin, Solana, USDT (ERC-20), Ethereum, and Bitcoin with an automatic 5% discount.'],
            ].map(([q, a]) => `<div class="v3-faq-item"><button type="button" class="v3-faq-q" aria-expanded="false"><span>${esc(q)}</span><span class="v3-faq-ico">+</span></button><div class="v3-faq-a"><div class="v3-faq-a-inner">${esc(a)}</div></div></div>`).join('')}
          </div>`,
      },
      faq: {
        nav: 'support',
        title: 'FAQ — SlickCheats',
        h1: 'Frequently Asked Questions',
        sub: 'Everything you need to know about orders, crypto payments, keys, and setup.',
        content: `<div class="v3-faq-list">
          ${[
            ['How fast do I receive my key?', 'Keys are generated and delivered automatically by email and in your account the second your payment clears.'],
            ['How long is a crypto invoice valid?', 'Every crypto invoice locks your exact live exchange rate for 60 minutes.'],
            ['Which cryptocurrencies are supported?', 'Litecoin (LTC), Solana (SOL), USDT (ERC-20), Ethereum (ETH), and Bitcoin (BTC) — all with an automatic 5% discount.'],
            ['What do I need before launching software?', 'Follow the setup instructions supplied with your order and open a Discord ticket if you need help.'],
          ].map(([q, a]) => `<div class="v3-faq-item"><button type="button" class="v3-faq-q" aria-expanded="false"><span>${esc(q)}</span><span class="v3-faq-ico">+</span></button><div class="v3-faq-a"><div class="v3-faq-a-inner">${esc(a)}</div></div></div>`).join('')}
        </div>`,
      },
      forums: {
        nav: '',
        title: 'Community — SlickCheats',
        h1: 'SlickCheats Community',
        sub: 'Release changelogs, status announcements, and member discussions live on Discord.',
        content: `<div class="v3-glass v3-pad"><p style="margin:0 0 16px;color:var(--text-2);">All live changelogs, loader updates, and customer channels are hosted in real time on our Discord server.</p><a class="v3-btn v3-btn-accent" href="https://discord.gg/slickcheats" target="_blank" rel="noopener">${ICONS.discord} Open Discord →</a></div>`,
      },
      shipping: {
        nav: 'store',
        title: 'Shipping Policy — SlickCheats',
        h1: 'Digital Delivery Policy',
        sub: 'Instant automated email & account delivery for all software licenses.',
        content: `<div class="v3-glass v3-pad"><p style="margin:0;color:var(--text-2);line-height:1.7;">All software license keys are delivered digitally and automatically the moment your payment confirms — sent straight to your email address and available in your SlickCheats account.</p></div>`,
      },
      online: {
        nav: '',
        title: 'Store Status — SlickCheats',
        h1: 'Live Store Activity',
        sub: 'All storefront services and automated delivery pipelines are operational.',
        content: `<div class="v3-glass v3-pad"><span class="v3-status-pill st-undetected"><i></i>All systems operational</span><p style="margin:14px 0 0;color:var(--text-2);">Storefront, Stripe checkout, crypto verifiers, and automated email key delivery are running normally.</p></div>`,
      },
    };

    const p = pages[kind] || {
      nav: '',
      title: `${kind.replace(/-/g, ' ')} — SlickCheats`,
      h1: kind.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
      sub: 'SlickCheats Storefront Policy',
      content: `<div class="v3-glass v3-pad"><p style="margin:0;color:var(--text-2);line-height:1.75;">All digital license keys are delivered automatically upon payment confirmation via email and your SlickCheats account. Cryptocurrency payments include an automatic 5% discount and lock the live rate for 60 minutes. For billing or order assistance, contact our support desk via <a href="/support/" style="color:var(--accent-bright);">/support/</a>.</p></div>`,
    };

    const bodyHtml = `
      <section class="v3-section">
        <div class="v3-wrap">
          <div class="v3-sec-head">
            <div>
              <h1 style="margin:0;font-family:var(--font-display);font-size:clamp(30px,4vw,42px);font-weight:700;letter-spacing:-0.035em;">${esc(p.h1)}</h1>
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
