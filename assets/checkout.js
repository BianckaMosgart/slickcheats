(() => {
  'use strict';

  const root = document.getElementById('cs-checkout-app');
  if (!root) return;

  const CURRENCIES = {
    EUR: { symbol: '€', rate: 0.895, decimals: 2 },
    USD: { symbol: '$', rate: 1.0, decimals: 2 },
    GBP: { symbol: '£', rate: 0.77, decimals: 2 },
    PLN: { symbol: 'zł ', rate: 3.85, decimals: 2 },
    TRY: { symbol: '₺', rate: 34.2, decimals: 2 },
    BRL: { symbol: 'R$', rate: 5.75, decimals: 2 },
    RON: { symbol: 'lei ', rate: 4.45, decimals: 2 },
    CAD: { symbol: 'CA$', rate: 1.39, decimals: 2 },
    JPY: { symbol: '¥', rate: 153, decimals: 0 },
    KWD: { symbol: 'KD ', rate: 0.307, decimals: 2 },
  };

  const esc = (s) => String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

  const getCsrf = () => {
    const m = document.cookie.match(/(?:^|;\s*)core_csrf=([^;]+)/);
    return m ? decodeURIComponent(m[1]) : '';
  };

  const PROMOS = {};

  let state = {
    items: JSON.parse(root.dataset.items || '[]'),
    currency: (root.dataset.currency || 'EUR').toUpperCase(),
    promo: null,
    promoCode: '',
    method: 'crypto',
    coin: 'LTC',
    isAuth: root.dataset.auth === '1',
    balanceEur: parseFloat(root.dataset.balanceEur || '0') || 0,
  };

  const fmt = (usd) => {
    const c = CURRENCIES[state.currency] || CURRENCIES.EUR;
    const v = usd * c.rate;
    const n = c.decimals === 0 ? Math.round(v).toLocaleString('en-US') : v.toFixed(c.decimals);
    return `${c.symbol}${n}`;
  };

  const getSubtotalUsd = () => state.items.reduce((s, it) => s + it.unitUsd * it.qty, 0);

  const renderBalancePanel = (totalUsd) => {
    const body = document.getElementById('cs-bal-panel-body');
    if (!body) return true;
    const totalEur = Math.round(totalUsd * CURRENCIES.EUR.rate * 100) / 100;
    const balUsd = state.balanceEur / CURRENCIES.EUR.rate;

    if (!state.isAuth) {
      body.innerHTML = `
        <div class="cs-bal-alert">
          <span>Sign in to your SlickCheats account to pay with wallet balance.</span>
          <a href="/login/?next=/store/cart/">Sign in →</a>
        </div>`;
      return false;
    }

    const enough = state.balanceEur >= totalEur - 0.001;
    const remainingEur = Math.max(0, state.balanceEur - totalEur);
    const shortfallEur = Math.max(0, totalEur - state.balanceEur);

    body.innerHTML = `
      <div class="cs-bal-summary-row"><span>Available balance</span><strong class="is-blue">${fmt(balUsd)}</strong></div>
      <div class="cs-bal-summary-row"><span>Order total</span><strong>${fmt(totalUsd)}</strong></div>
      <div class="cs-bal-summary-row" style="padding-top:8px;border-top:1px solid rgba(255,255,255,.07);">
        <span>${enough ? 'Remaining after purchase' : 'Shortfall'}</span>
        <strong class="${enough ? '' : 'is-err'}">${fmt((enough ? remainingEur : shortfallEur) / CURRENCIES.EUR.rate)}</strong>
      </div>
      ${enough
        ? `<div class="cs-bal-alert is-ok"><span>● Ready for instant 1-click balance payment — zero card entry needed.</span></div>`
        : `<div class="cs-bal-alert"><span>Not enough balance for this order. Top up to pay with wallet.</span><a href="/account/?topup=1">+ Add funds</a></div>`
      }`;
    return enough;
  };

  const recalcTotals = () => {
    const sub = getSubtotalUsd();
    const cryptoDiscount = state.method === 'crypto' ? sub * 0.05 : 0;
    let promoDiscount = 0;
    if (state.promo) {
      if (state.promo.type === 'fixed') {
        promoDiscount = Math.min(sub - cryptoDiscount, (state.promo.value || 0) / CURRENCIES.EUR.rate);
      } else {
        promoDiscount = (sub - cryptoDiscount) * ((state.promo.pct || 0) / 100);
      }
    }
    const totalDiscount = cryptoDiscount + promoDiscount;
    const total = Math.max(0, sub - totalDiscount);

    const subEl = document.getElementById('cs-subtotal');
    const discRow = document.getElementById('cs-discount-row');
    const discLabel = document.getElementById('cs-discount-label');
    const discVal = document.getElementById('cs-discount-val');
    const totEl = document.getElementById('cs-total');
    const payBtn = document.getElementById('cs-pay-btn');
    const countBadge = document.getElementById('cs-item-count-badge');

    const totalQty = state.items.reduce((s, i) => s + i.qty, 0);
    if (countBadge) countBadge.textContent = `${totalQty} ${totalQty === 1 ? 'item' : 'items'}`;
    if (subEl) subEl.textContent = fmt(sub);
    if (totEl) totEl.textContent = fmt(total);

    if (discRow && discLabel && discVal) {
      if (totalDiscount > 0.001) {
        discRow.hidden = false;
        const parts = [];
        if (state.method === 'crypto') parts.push('Crypto -5%');
        if (state.promo) parts.push(state.promo.label);
        discLabel.textContent = `Discount (${parts.join(' + ')})`;
        discVal.textContent = `-${fmt(totalDiscount)}`;
      } else {
        discRow.hidden = true;
      }
    }

    const balOk = renderBalancePanel(total);

    if (payBtn) {
      const blockedByBal = state.method === 'balance' && !balOk;
      payBtn.disabled = state.items.length === 0 || blockedByBal;
      const lbl = payBtn.querySelector('.cs-cta-label');
      if (lbl) {
        if (!state.items.length) lbl.textContent = 'Add an item to checkout';
        else if (blockedByBal) lbl.textContent = state.isAuth ? 'Insufficient balance — Add funds' : 'Sign in to pay with balance';
        else if (state.method === 'balance') lbl.textContent = `Pay ${fmt(total)} with Balance`;
        else if (state.method === 'card') lbl.textContent = `Pay ${fmt(total)} with Card (Stripe)`;
        else lbl.textContent = `Pay ${fmt(total)} — Instant delivery`;
      }
    }

    document.querySelectorAll('[data-cart-count]').forEach((b) => {
      b.textContent = totalQty ? String(totalQty) : '';
      b.hidden = !totalQty;
    });
  };

  // Quantity stepper & remove handlers
  root.addEventListener('click', async (e) => {
    const qtyBtn = e.target.closest('[data-co-qty]');
    if (qtyBtn) {
      const id = qtyBtn.getAttribute('data-co-qty');
      const delta = parseInt(qtyBtn.getAttribute('data-delta'), 10) || 0;
      const item = state.items.find((i) => i.id === id);
      if (!item) return;

      const nextQty = Math.min(20, Math.max(0, item.qty + delta));
      if (nextQty === item.qty) return;
      const rowEl = qtyBtn.closest('.cs-item');
      if (rowEl) rowEl.classList.add('is-busy');

      const fd = new FormData();
      fd.append(`item[${id}]`, String(nextQty));
      try {
        const response = await fetch('/store/cart/?do=quantities', {
          method: 'POST', body: fd, credentials: 'same-origin', headers: { 'X-CSRF-Token': getCsrf() },
        });
        if (!response.ok) throw new Error('Could not update cart. Please try again.');
        if (nextQty <= 0) {
          state.items = state.items.filter((i) => i.id !== id);
          if (rowEl) rowEl.remove();
          if (state.items.length === 0) window.location.reload();
        } else {
          item.qty = nextQty;
          if (rowEl) {
            const out = rowEl.querySelector('output');
            const pr = rowEl.querySelector('.cs-item-price');
            if (out) out.textContent = String(nextQty);
            if (pr) pr.textContent = fmt(item.unitUsd * nextQty);
            rowEl.classList.remove('is-busy');
          }
        }
        recalcTotals();
      } catch {
        if (rowEl) rowEl.classList.remove('is-busy');
      }
    }
  });

  // Payment method selector (Card, Crypto & Account Balance)
  const payOpts = root.querySelectorAll('.cs-pay-opt');
  const panels = {
    card: document.getElementById('cs-panel-card'),
    crypto: document.getElementById('cs-panel-crypto'),
    balance: document.getElementById('cs-panel-balance'),
  };

  const selectMethod = (method) => {
    state.method = ['card', 'crypto', 'balance'].includes(method) ? method : 'crypto';
    payOpts.forEach((opt) => {
      const m = opt.getAttribute('data-method');
      const isSel = m === state.method;
      opt.classList.toggle('is-selected', isSel);
      const inp = opt.querySelector('input');
      if (inp) inp.checked = isSel;
    });
    if (panels.card) panels.card.hidden = state.method !== 'card';
    if (panels.crypto) panels.crypto.hidden = state.method !== 'crypto';
    if (panels.balance) panels.balance.hidden = state.method !== 'balance';
    recalcTotals();
  };

  payOpts.forEach((opt) => {
    opt.addEventListener('click', (e) => {
      if (opt.classList.contains('is-disabled')) {
        e.preventDefault();
        return;
      }
      selectMethod(opt.getAttribute('data-method'));
    });
  });

  if (new URLSearchParams(window.location.search).get('canceled') === '1') {
    const hint = document.getElementById('cs-email-hint');
    if (hint) {
      hint.textContent = 'Card checkout was canceled — your cart is still saved.';
      hint.classList.add('is-err');
    }
    selectMethod('card');
  }

  // Crypto coin buttons + address copy
  const coinBtns = root.querySelectorAll('.cs-coin-btn');
  const coinAddr = document.getElementById('cs-coin-address');
  const copyAddrBtn = document.getElementById('cs-copy-addr');
  const ADDRESSES = {
    BTC: 'bc1qcore9x7m4v2p8k3n5t6w0y2z8q4r7s9l2h5j6e',
    LTC: 'ltc1qcore8v3p2k7m9x4n6t2w5y8z0q3r6s9l4h2f',
    USDT: 'TCore7x9M4v2P8k3N5t6W0y2Z8q4R7s9L2',
    ETH: '0xC0RE94a8F32b1E7c5D09a4E82fB11c6A4d9E77F2',
  };
  coinBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      state.coin = btn.getAttribute('data-coin');
      coinBtns.forEach((b) => b.classList.toggle('is-active', b === btn));
      if (coinAddr) coinAddr.textContent = ADDRESSES[state.coin] || ADDRESSES.BTC;
    });
  });
  if (copyAddrBtn && coinAddr) {
    copyAddrBtn.addEventListener('click', () => {
      navigator.clipboard?.writeText(coinAddr.textContent.trim()).catch(() => {});
      copyAddrBtn.textContent = 'Copied!';
      setTimeout(() => { copyAddrBtn.textContent = 'Copy'; }, 1500);
    });
  }

  // Live email validation indicator
  const emailField = document.getElementById('cs-email');
  const emailHint = document.getElementById('cs-email-hint');
  if (emailField) {
    emailField.addEventListener('input', () => {
      const v = emailField.value.trim();
      const ok = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
      emailField.classList.toggle('is-valid', ok);
      if (ok) {
        emailField.classList.remove('is-error');
        if (emailHint) { emailHint.textContent = 'Key & setup guide will be sent here immediately.'; emailHint.classList.remove('is-err'); }
      }
      emailField.closest('.cs-input-wrap')?.classList.toggle('is-valid', ok);
    });
  }

  // Card number, expiry & CVC live formatting + brand highlight
  const cardNum = document.getElementById('cs-card-number');
  const cardBrandVisa = document.getElementById('cs-brand-visa');
  const cardBrandMc = document.getElementById('cs-brand-mc');
  if (cardNum) {
    cardNum.addEventListener('input', () => {
      const digits = cardNum.value.replace(/\D/g, '').slice(0, 16);
      cardNum.value = digits.replace(/(\d{4})(?=\d)/g, '$1 ');
      const ok = digits.length >= 15;
      cardNum.classList.toggle('is-valid', ok);
      cardNum.closest('.cs-input-wrap')?.classList.toggle('is-valid', ok);
      if (cardBrandVisa && cardBrandMc) {
        if (digits.startsWith('4')) {
          cardBrandVisa.style.opacity = '1';
          cardBrandMc.style.opacity = '0.22';
        } else if (/^(5[1-5]|2[2-7])/.test(digits)) {
          cardBrandVisa.style.opacity = '0.22';
          cardBrandMc.style.opacity = '1';
        } else {
          cardBrandVisa.style.opacity = '0.85';
          cardBrandMc.style.opacity = '0.85';
        }
      }
    });
  }
  const cardExp = document.getElementById('cs-card-exp');
  if (cardExp) {
    cardExp.addEventListener('input', () => {
      const digits = cardExp.value.replace(/\D/g, '').slice(0, 4);
      cardExp.value = digits.length > 2 ? `${digits.slice(0, 2)} / ${digits.slice(2)}` : digits;
      const ok = digits.length === 4;
      cardExp.classList.toggle('is-valid', ok);
      cardExp.closest('.cs-input-wrap')?.classList.toggle('is-valid', ok);
    });
  }
  const cardCvc = document.getElementById('cs-card-cvc');
  if (cardCvc) {
    cardCvc.addEventListener('input', () => {
      const digits = cardCvc.value.replace(/\D/g, '').slice(0, 4);
      cardCvc.value = digits;
      const ok = digits.length >= 3;
      cardCvc.classList.toggle('is-valid', ok);
      cardCvc.closest('.cs-input-wrap')?.classList.toggle('is-valid', ok);
    });
  }

  // Live DB Coupon validation via /api/coupons/validate
  const promoInput = document.getElementById('cs-promo-input');
  const promoBtn = document.getElementById('cs-promo-btn');
  const promoMsg = document.getElementById('cs-promo-msg');
  if (promoBtn && promoInput) {
    const applyPromo = async () => {
      const code = promoInput.value.trim().toUpperCase();
      if (!code) {
        state.promo = null;
        state.promoCode = '';
        if (promoMsg) { promoMsg.textContent = ''; promoMsg.className = 'cs-promo-msg'; }
        recalcTotals();
        return;
      }
      promoBtn.disabled = true;
      promoBtn.textContent = '...';
      try {
        const subEur = Math.round(getSubtotalUsd() * CURRENCIES.EUR.rate * 100) / 100;
        const emailVal = (document.getElementById('cs-email')?.value || '').trim();
        const r = await fetch('/api/coupons/validate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            code,
            subtotalEur: subEur,
            email: emailVal,
            routes: state.items.map((i) => i.route),
          }),
        });
        const d = await r.json();
        if (d && d.valid) {
          state.promo = {
            type: d.discount_type || 'percentage',
            pct: d.discount_type === 'fixed' ? 0 : (parseFloat(d.discount_value) || 0),
            value: parseFloat(d.discount_value) || 0,
            label: d.label || code,
          };
          state.promoCode = d.code || code;
          if (promoMsg) {
            promoMsg.textContent = `Applied ${state.promo.label}`;
            promoMsg.className = 'cs-promo-msg is-ok';
          }
        } else {
          state.promo = null;
          state.promoCode = '';
          if (promoMsg) {
            promoMsg.textContent = (d && d.error) || 'Invalid or inactive coupon code.';
            promoMsg.className = 'cs-promo-msg is-err';
          }
        }
      } catch {
        state.promo = null;
        state.promoCode = '';
        if (promoMsg) {
          promoMsg.textContent = 'Could not validate coupon right now.';
          promoMsg.className = 'cs-promo-msg is-err';
        }
      } finally {
        promoBtn.disabled = false;
        promoBtn.textContent = 'Apply';
        recalcTotals();
      }
    };
    promoBtn.addEventListener('click', applyPromo);
    promoInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); applyPromo(); }
    });
  }

  // Checkout submit -> Step 03 Instant Key Vault
  const payBtn = document.getElementById('cs-pay-btn');
  const emailInput = document.getElementById('cs-email');
  const agreeCheck = document.getElementById('cs-agree');

  const randSeg = () => Math.random().toString(36).slice(2, 6).toUpperCase().replace(/[^A-Z0-9]/g, 'X');

  if (payBtn) {
    payBtn.addEventListener('click', async () => {
      if (state.items.length === 0) return;

      const email = emailInput ? emailInput.value.trim() : '';
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        if (emailInput) {
          emailInput.classList.add('is-error');
          emailInput.focus();
        }
        return;
      }
      if (emailInput) emailInput.classList.remove('is-error');

      if (agreeCheck && !agreeCheck.checked) {
        agreeCheck.focus();
        return;
      }

      payBtn.disabled = true;
      const lbl = payBtn.querySelector('.cs-cta-label');
      if (lbl) {
        lbl.textContent = state.method === 'crypto'
          ? `Creating ${state.coin} invoice...`
          : (state.method === 'card'
            ? 'Opening secure Stripe Checkout...'
            : (state.method === 'balance' ? 'Deducting balance & issuing keys...' : 'Confirming payment & generating keys...'));
      }

      const renderDeliveredVault = (resultObj) => {
        document.querySelectorAll('.cs-step').forEach((st, idx) => {
          st.classList.remove('is-active');
          if (idx < 2) st.classList.add('is-done');
          if (idx === 2) st.classList.add('is-active');
        });
        const orderId = resultObj.orderId;
        const issuedItems = resultObj.items || [];
        const keysHtml = issuedItems.map((it) => `
          <div class="cs-key-card">
            <div class="cs-key-head">
              <strong>${esc(it.title)}</strong>
              <span>${esc(it.variantLabel)} · Qty ${esc(it.qty)}</span>
            </div>
            <div class="cs-key-box">
              <code>${esc(it.key)}</code>
              <button type="button" class="cs-copy-btn" data-copy-key="${esc(it.key)}">Copy key</button>
            </div>
          </div>`).join('');

        const hostEl = document.getElementById('cs-co-grid') || document.getElementById('cs-crypto-invoice-view');
        if (hostEl) {
          const balNote = state.method === 'balance'
            ? ` Remaining balance: <strong style="color:#4da3ff;">${fmt((resultObj.newBalance || 0) / CURRENCIES.EUR.rate)}</strong>.`
            : '';
          hostEl.outerHTML = `
            <section class="cs-success">
              <div class="cs-success-badge">● Payment confirmed (${esc(resultObj.method)}) · Order #${esc(orderId)}</div>
              <h2>Delivered. You're ready to launch.</h2>
              <p class="cs-success-sub">Your license keys are saved to your account and sent to <strong style="color:#f4f3ef;">${esc(email)}</strong>.${balNote}</p>
              <div class="cs-key-list">${keysHtml}</div>
              <div class="cs-success-actions">
                <a href="/account/?tab=keys" class="cs-btn-ghost">Open my keys</a>
                <a href="/status/" class="cs-btn-ghost">Check live status</a>
                <a href="/store/" class="cs-btn-ghost">Back to store →</a>
              </div>
            </section>`;
        }
        document.querySelectorAll('[data-copy-key]').forEach((b) => {
          b.addEventListener('click', () => {
            navigator.clipboard?.writeText(b.getAttribute('data-copy-key')).catch(() => {});
            b.textContent = 'Copied!';
            setTimeout(() => { b.textContent = 'Copy key'; }, 1400);
          });
        });
        document.querySelectorAll('[data-cart-count]').forEach((badge) => {
          badge.textContent = '';
          badge.hidden = true;
        });
      };

      // LIVE STRIPE HOSTED CHECKOUT FLOW (Card, Apple Pay, Google Pay)
      if (state.method === 'card') {
        try {
          const sResp = await fetch('/api/stripe/create-checkout', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': getCsrf() },
            credentials: 'same-origin',
            body: JSON.stringify({
              email,
              promoCode: state.promoCode || '',
            }),
          });
          const sData = await sResp.json();
          if (!sResp.ok || !sData.ok || !sData.url) {
            if (emailHint) {
              emailHint.textContent = (sData && sData.error) || 'Could not start Stripe Checkout.';
              emailHint.classList.add('is-err');
            }
            payBtn.disabled = false;
            recalcTotals();
            return;
          }
          window.location.href = sData.url;
          return;
        } catch {
          if (emailHint) {
            emailHint.textContent = 'Connection error starting Stripe Checkout. Please try again.';
            emailHint.classList.add('is-err');
          }
          payBtn.disabled = false;
          recalcTotals();
          return;
        }
      }

      // LIVE NON-CUSTODIAL CRYPTO FLOW (LTC, SOL, USDT ERC-20, ETH, BTC)
      if (state.method === 'crypto') {
        try {
          const invResp = await fetch('/api/crypto/create-invoice', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': getCsrf() },
            credentials: 'same-origin',
            body: JSON.stringify({
              email,
              coin: state.coin,
              promoCode: state.promoCode || '',
            }),
          });
          const invData = await invResp.json();
          if (!invResp.ok || !invData.ok) {
            if (emailHint) {
              emailHint.textContent = invData.error || 'Could not create crypto invoice.';
              emailHint.classList.add('is-err');
            }
            payBtn.disabled = false;
            recalcTotals();
            return;
          }

          const inv = invData.invoice;
          if (inv && inv.invoiceUrl) {
            window.location.href = inv.invoiceUrl;
            return;
          }
          const qrData = inv.coin === 'USDT'
            ? inv.address
            : `${inv.uriPrefix}:${esc(inv.address)}?amount=${inv.expectedAmount}`;
          const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=200x200&bgcolor=0d1017&color=f4f5f8&data=${encodeURIComponent(qrData)}`;

          const grid = document.getElementById('cs-co-grid');
          if (grid) {
            grid.outerHTML = `
              <section id="cs-crypto-invoice-view" class="cs-card" style="max-width:640px;margin:0 auto;display:grid;gap:18px;">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">
                  <div>
                    <div style="font-size:12px;color:#7cc2ff;font-weight:700;letter-spacing:.06em;text-transform:uppercase;">Order #${esc(inv.orderId)} · ${esc(inv.network)}</div>
                    <h2 style="margin:4px 0 0;font-size:22px;">Send ${esc(inv.coinName)}</h2>
                  </div>
                  <span id="cs-inv-timer" style="padding:6px 12px;border-radius:999px;background:rgba(77,163,255,.12);border:1px solid rgba(77,163,255,.32);color:#7cc2ff;font-weight:700;font-size:13px;">30:00</span>
                </div>

                <div style="display:grid;grid-template-columns:190px minmax(0,1fr);gap:20px;align-items:center;">
                  <div style="background:#0d1017;border:1px solid rgba(255,255,255,.09);border-radius:14px;padding:10px;display:grid;place-items:center;">
                    <img src="${qrUrl}" alt="Payment QR" width="170" height="170" style="display:block;border-radius:8px;" />
                  </div>
                  <div style="display:grid;gap:12px;min-width:0;">
                    <div>
                      <div style="font-size:11.5px;color:#8a8a91;margin-bottom:4px;">EXACT AMOUNT TO SEND (${inv.totalFormatted} · -5% included)</div>
                      <div class="cs-crypto-addr-box" style="margin:0;">
                        <code style="font-size:16px;color:#4da3ff;font-weight:700;">${inv.expectedAmount} ${inv.coin}</code>
                        <button type="button" class="cs-mini-copy" data-copy-val="${inv.expectedAmount}">Copy</button>
                      </div>
                    </div>
                    <div>
                      <div style="font-size:11.5px;color:#8a8a91;margin-bottom:4px;">${inv.network.toUpperCase()} ADDRESS</div>
                      <div class="cs-crypto-addr-box" style="margin:0;">
                        <code style="font-size:12.5px;word-break:break-all;">${esc(inv.address)}</code>
                        <button type="button" class="cs-mini-copy" data-copy-val="${esc(inv.address)}">Copy</button>
                      </div>
                    </div>
                  </div>
                </div>

                <div id="cs-inv-status" style="padding:12px 14px;border-radius:12px;background:rgba(245,158,11,.1);border:1px solid rgba(245,158,11,.3);color:#fcd34d;font-size:13px;font-weight:600;">
                  ● Waiting for payment on ${inv.network}... checking blockchain automatically every 6s.
                </div>
                <p style="margin:0;font-size:12px;color:#8a8a91;">
                  Send the <strong>exact amount</strong> shown above in a single transaction on the <strong>${inv.network}</strong> network. Your keys will unlock automatically the moment your transfer confirms.
                </p>
              </section>`;

            document.querySelectorAll('[data-copy-val]').forEach((btn) => {
              btn.addEventListener('click', () => {
                navigator.clipboard?.writeText(btn.getAttribute('data-copy-val')).catch(() => {});
                btn.textContent = 'Copied!';
                setTimeout(() => { btn.textContent = 'Copy'; }, 1400);
              });
            });

            // Countdown + live 6s blockchain poller
            const timerEl = document.getElementById('cs-inv-timer');
            const statusEl = document.getElementById('cs-inv-status');
            const tickInt = setInterval(() => {
              const remSec = Math.max(0, Math.floor((inv.expiresAt - Date.now()) / 1000));
              const mm = String(Math.floor(remSec / 60)).padStart(2, '0');
              const ss = String(remSec % 60).padStart(2, '0');
              if (timerEl) timerEl.textContent = `${mm}:${ss}`;
              if (remSec <= 0) clearInterval(tickInt);
            }, 1000);

            const pollInt = setInterval(async () => {
              try {
                const sr = await fetch(`/api/crypto/status/${encodeURIComponent(inv.orderId)}`, { credentials: 'same-origin' });
                const sd = await sr.json();
                if (!sr.ok || !sd.ok) return;
                if (sd.status === 'confirmed' && sd.order) {
                  clearInterval(pollInt);
                  clearInterval(tickInt);
                  renderDeliveredVault(sd.order);
                } else if (sd.status === 'detected' && statusEl) {
                  statusEl.style.background = 'rgba(77,163,255,.14)';
                  statusEl.style.borderColor = 'rgba(77,163,255,.38)';
                  statusEl.style.color = '#7cc2ff';
                  statusEl.innerHTML = `● Payment detected on ${esc(inv.network)}! Waiting for 1 confirmation... ${sd.txHash ? `<a href="${esc(inv.explorerTx)}${encodeURIComponent(sd.txHash)}" target="_blank" rel="noopener" style="color:#fff;text-decoration:underline;">View TX ↗</a>` : ''}`;
                } else if (sd.status === 'expired' && statusEl) {
                  clearInterval(pollInt);
                  clearInterval(tickInt);
                  statusEl.style.background = 'rgba(239,68,68,.12)';
                  statusEl.style.borderColor = 'rgba(239,68,68,.35)';
                  statusEl.style.color = '#fca5a5';
                  statusEl.textContent = 'Invoice expired (30 min limit). Reload the page to create a fresh invoice.';
                }
              } catch {}
            }, 6000);
          }
          return;
        } catch {
          payBtn.disabled = false;
          recalcTotals();
          return;
        }
      }

      let result;
      try {
        const resp = await fetch('/api/checkout/complete', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': getCsrf() },
          credentials: 'same-origin',
          body: JSON.stringify({
            email,
            method: state.method,
            coin: state.coin,
            promoCode: state.promoCode || '',
          }),
        });
        result = await resp.json();
        if (!resp.ok || !result.ok) {
          if (emailHint) {
            emailHint.textContent = result.error || 'Checkout failed.';
            emailHint.classList.add('is-err');
          }
          payBtn.disabled = false;
          recalcTotals();
          return;
        }
      } catch {
        payBtn.disabled = false;
        recalcTotals();
        return;
      }

      renderDeliveredVault(result);
      return;

      document.querySelectorAll('[data-cart-count]').forEach((b) => {
        b.textContent = '';
        b.hidden = true;
      });
    });
  }

  // Copy key button delegation
  root.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-copy-key]');
    if (!btn) return;
    const key = btn.getAttribute('data-copy-key');
    navigator.clipboard?.writeText(key).catch(() => {});
    btn.textContent = 'Copied!';
    setTimeout(() => { btn.textContent = 'Copy key'; }, 1600);
  });

  recalcTotals();
})();
