(() => {
  'use strict';

  const content = document.getElementById('adm-content');
  const titleEl = document.getElementById('adm-page-title');
  const subEl = document.getElementById('adm-page-sub');
  const shell = document.getElementById('adm-shell');
  const modalBackdrop = document.getElementById('adm-modal-backdrop');
  const modalEl = document.getElementById('adm-modal');
  const toastsEl = document.getElementById('adm-toasts');
  const schemaBanner = document.getElementById('adm-schema-banner');
  const seedBanner = document.getElementById('adm-seed-banner');

  const SECTIONS = {
    overview: { title: 'Overview', sub: 'Real-time store analytics, revenue trends & inventory health' },
    categories: { title: 'Categories', sub: 'Manage game collections, icons, badges & display ordering' },
    products: { title: 'Products & Pricing', sub: 'Products, multi-tier pricing, software status & loader delivery' },
    keys: { title: 'License Keys & Inventory', sub: 'Key pool stock, bulk .txt/.csv import, revoke & replacement' },
    orders: { title: 'Orders', sub: 'Inspect purchases, delivered keys, IP addresses, fulfill & refund' },
    users: { title: 'Customers & Roles', sub: 'Manage accounts, balances, order history, RBAC roles & bans' },
    coupons: { title: 'Coupons & Promotions', sub: 'Percentage or fixed discounts, usage limits & restrictions' },
    tickets: { title: 'Support Tickets', sub: 'Live customer support desk, replies, internal notes & full customer inspector' },
    reviews: { title: 'Reviews & Feedback', sub: 'Verified buyer feedback synced with Supabase — edit ratings, reply & moderate' },
    settings: { title: 'Settings, Gateways & Webhooks', sub: 'Branding, maintenance mode, encrypted gateways & Discord alerts' },
    api: { title: 'Developer API & Docs', sub: 'Store API keys for external loaders & live REST endpoint reference' },
    audit: { title: 'Audit Logs', sub: 'Immutable log of all critical admin & staff actions' },
  };

  let currentSection = 'overview';
  let currentAdmin = null;
  let revWindow = '30d';
  let chartDays = 14;
  let lastOverview = null;

  const esc = (s) => String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

  const fmtEur = (n) => `€${(parseFloat(n) || 0).toFixed(2)}`;
  const fmtDate = (iso) => {
    if (!iso) return '—';
    const d = new Date(iso);
    return isNaN(d.getTime()) ? String(iso) : d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  };

  const toast = (msg, type = 'ok') => {
    const el = document.createElement('div');
    el.className = `adm-toast is-${type}`;
    el.textContent = msg;
    toastsEl.appendChild(el);
    setTimeout(() => el.remove(), 3400);
  };

  const getCsrfToken = () => {
    const m = document.cookie.match(/(?:^|;\s*)core_csrf=([^;]+)/);
    return m ? decodeURIComponent(m[1]) : '';
  };

  const api = async (url, { method = 'GET', body } = {}) => {
    const opts = { method, credentials: 'same-origin', headers: {} };
    if (method !== 'GET' && method !== 'HEAD') {
      const csrf = getCsrfToken();
      if (csrf) opts.headers['X-CSRF-Token'] = csrf;
    }
    if (body !== undefined) {
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(body);
    }
    const resp = await fetch(url, opts);
    const data = await resp.json().catch(() => ({ ok: false, error: `HTTP ${resp.status}` }));
    if (resp.status === 401) {
      window.location.href = '/login/?next=/admin/';
      throw new Error('Unauthorized');
    }
    if (!resp.ok || data.ok === false) {
      throw new Error(data.error || `Request failed (${resp.status})`);
    }
    return data;
  };

  const openModal = (title, bodyHtml, footerHtml = '') => {
    modalEl.innerHTML = `
      <div class="adm-modal-head">
        <h2>${esc(title)}</h2>
        <button type="button" class="adm-icon-btn" id="adm-modal-close" aria-label="Close">×</button>
      </div>
      <div class="adm-modal-body">${bodyHtml}</div>
      ${footerHtml ? `<div class="adm-modal-foot">${footerHtml}</div>` : ''}
    `;
    modalBackdrop.classList.add('is-open');
    document.getElementById('adm-modal-close')?.addEventListener('click', closeModal);
  };

  const closeModal = () => modalBackdrop.classList.remove('is-open');
  modalBackdrop.addEventListener('click', (e) => { if (e.target === modalBackdrop) closeModal(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });

  const statusBadge = (st) => {
    const s = String(st || '');
    const low = s.toLowerCase();
    if (['active', 'paid', 'undetected', 'available', 'delivered', 'answered'].includes(low)) return `<span class="adm-badge is-green">● ${esc(s)}</span>`;
    if (['updating', 'testing', 'pending', 'staff', 'waiting', 'high', 'support_required', 'support required'].includes(low)) return `<span class="adm-badge is-amber">● ${esc(s)}</span>`;
    if (['risky', 'revoked', 'refunded', 'failed', 'banned', 'out of stock', 'urgent'].includes(low)) return `<span class="adm-badge is-red">● ${esc(s)}</span>`;
    if (['admin', 'sold', 'open'].includes(low)) return `<span class="adm-badge is-blue">${esc(s)}</span>`;
    return `<span class="adm-badge">${esc(s)}</span>`;
  };

  // Upload file helper (returns uploaded URL via /api/admin/upload)
  const uploadFileToServer = (file, folder = 'loaders') => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const res = await api('/api/admin/upload', {
          method: 'POST',
          body: { filename: file.name, dataBase64: reader.result, folder },
        });
        resolve(res);
      } catch (err) {
        reject(err);
      }
    };
    reader.onerror = () => reject(new Error('Could not read file'));
    reader.readAsDataURL(file);
  });

  // ---------------------------------------------------------------------------
  // 1. OVERVIEW ANALYTICS + INTERACTIVE SVG CHART
  // ---------------------------------------------------------------------------
  function renderChart(series, days) {
    const slice = series.slice(-days);
    const box = document.getElementById('adm-chart-box');
    if (!box || !slice.length) return;

    const w = 720, h = 220, padL = 48, padR = 16, padT = 18, padB = 30;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;
    const maxRev = Math.max(10, ...slice.map((d) => d.revenue));
    const maxOrd = Math.max(1, ...slice.map((d) => d.orders));

    const pts = slice.map((d, i) => {
      const x = padL + (slice.length === 1 ? plotW / 2 : (i / (slice.length - 1)) * plotW);
      const y = padT + plotH - (d.revenue / maxRev) * plotH;
      const barH = (d.orders / maxOrd) * (plotH * 0.45);
      return { ...d, x, y, barH };
    });

    const linePath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
    const areaPath = `${linePath} L${pts[pts.length - 1].x.toFixed(1)},${padT + plotH} L${pts[0].x.toFixed(1)},${padT + plotH} Z`;

    const yTicks = [0, 0.5, 1].map((t) => {
      const val = maxRev * t;
      const y = padT + plotH - t * plotH;
      return `<line x1="${padL}" y1="${y}" x2="${w - padR}" y2="${y}" stroke="rgba(255,255,255,.06)"/>
              <text x="${padL - 8}" y="${y + 4}" text-anchor="end" fill="#646875" font-size="11">€${Math.round(val)}</text>`;
    }).join('');

    const barW = Math.max(6, Math.min(20, (plotW / slice.length) * 0.45));
    const bars = pts.map((p) =>
      `<rect x="${(p.x - barW / 2).toFixed(1)}" y="${(padT + plotH - p.barH).toFixed(1)}" width="${barW.toFixed(1)}" height="${p.barH.toFixed(1)}" rx="3" fill="rgba(77,163,255,0.22)"/>`
    ).join('');

    const dots = pts.map((p, i) =>
      `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4" fill="#4da3ff" stroke="#0a0a0c" stroke-width="2" data-pt="${i}" style="cursor:pointer;"/>`
    ).join('');

    const stepX = Math.max(1, Math.ceil(slice.length / 7));
    const xLabels = pts.filter((_, i) => i % stepX === 0 || i === pts.length - 1).map((p) =>
      `<text x="${p.x.toFixed(1)}" y="${h - 8}" text-anchor="middle" fill="#646875" font-size="11">${p.date.slice(5)}</text>`
    ).join('');

    box.innerHTML = `
      <svg class="adm-chart-svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">
        <defs>
          <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#4da3ff" stop-opacity="0.34"/>
            <stop offset="100%" stop-color="#4da3ff" stop-opacity="0"/>
          </linearGradient>
        </defs>
        ${yTicks}
        ${bars}
        <path d="${areaPath}" fill="url(#revGrad)"/>
        <path d="${linePath}" fill="none" stroke="#4da3ff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
        ${dots}
        ${xLabels}
      </svg>
      <div class="adm-chart-tip" id="adm-chart-tip"></div>
    `;

    const tip = document.getElementById('adm-chart-tip');
    box.querySelectorAll('[data-pt]').forEach((c) => {
      c.addEventListener('mouseenter', (e) => {
        const p = pts[parseInt(c.getAttribute('data-pt'), 10)];
        tip.innerHTML = `<strong>${p.date}</strong><br><span style="color:#4da3ff;">Revenue: ${fmtEur(p.revenue)}</span> · Orders: ${p.orders}`;
        tip.style.display = 'block';
        const r = box.getBoundingClientRect();
        tip.style.left = `${Math.min(r.width - 170, Math.max(8, e.clientX - r.left - 60))}px`;
        tip.style.top = `${Math.max(4, e.clientY - r.top - 56)}px`;
      });
      c.addEventListener('mouseleave', () => { tip.style.display = 'none'; });
    });
  }

  async function loadOverview() {
    const data = await api('/api/admin/overview');
    lastOverview = data;
    currentAdmin = data.admin;

    document.getElementById('adm-me-name').textContent = data.admin.username || data.admin.email;
    document.getElementById('adm-me-role').textContent = data.admin.role;
    document.getElementById('adm-me-av').textContent = (data.admin.username || 'A')[0].toUpperCase();

    schemaBanner.hidden = data.schemaReady;
    seedBanner.hidden = !data.needsSeed;

    const lsBadge = document.getElementById('nav-lowstock-badge');
    if (lsBadge) {
      lsBadge.textContent = String(data.kpis.lowStockCount || 0);
      lsBadge.hidden = !data.kpis.lowStockCount;
    }
    const tkBadge = document.getElementById('nav-tickets-badge');
    if (tkBadge) {
      const openCnt = data.kpis.openTickets || 0;
      tkBadge.textContent = String(openCnt);
      tkBadge.hidden = !openCnt;
    }

    const revVal = data.kpis.revenue[revWindow] ?? data.kpis.revenue.d30;

    content.innerHTML = `
      <div class="adm-kpi-grid">
        <div class="adm-kpi is-accent">
          <div class="adm-kpi-head">
            <span class="adm-kpi-label">Total Revenue</span>
            <div class="adm-pill-group" id="rev-win-pills">
              ${[['today', '1D'], ['d7', '7D'], ['d30', '30D'], ['allTime', 'All']].map(([k, lbl]) =>
                `<button type="button" class="adm-pill ${revWindow === k ? 'is-active' : ''}" data-rev="${k}">${lbl}</button>`
              ).join('')}
            </div>
          </div>
          <div class="adm-kpi-val is-blue" id="kpi-rev-val">${fmtEur(revVal)}</div>
          <div class="adm-kpi-sub">
            <span>Today: ${fmtEur(data.kpis.revenue.today)}</span>
            <span>All-Time: ${fmtEur(data.kpis.revenue.allTime)}</span>
          </div>
        </div>

        <div class="adm-kpi">
          <div class="adm-kpi-head"><span class="adm-kpi-label">Total Orders</span>${statusBadge('Live')}</div>
          <div class="adm-kpi-val">${data.kpis.totalOrders}</div>
          <div class="adm-kpi-sub"><span>Synced with Supabase Postgres</span></div>
        </div>

        <div class="adm-kpi">
          <div class="adm-kpi-head"><span class="adm-kpi-label">Active Customers</span><span class="adm-badge is-blue">${data.kpis.totalUsers} total</span></div>
          <div class="adm-kpi-val">${data.kpis.activeCustomers}</div>
          <div class="adm-kpi-sub"><span>Verified accounts</span></div>
        </div>

        <div class="adm-kpi">
          <div class="adm-kpi-head">
            <span class="adm-kpi-label">Low-Stock Alerts</span>
            <span class="adm-badge ${data.kpis.lowStockCount > 0 ? 'is-amber' : 'is-green'}">${data.kpis.availableKeys} keys in pool</span>
          </div>
          <div class="adm-kpi-val" style="color:${data.kpis.lowStockCount > 0 ? 'var(--amber)' : 'var(--green)'};">${data.kpis.lowStockCount}</div>
          <div class="adm-kpi-sub"><span>Products with &lt;5 available keys</span></div>
        </div>
      </div>

      <div class="adm-grid-2">
        <section class="adm-card">
          <div class="adm-card-head">
            <h2 class="adm-card-title">Revenue &amp; Order Volume</h2>
            <div class="adm-pill-group" id="chart-days-pills">
              ${[7, 14, 30].map((d) => `<button type="button" class="adm-pill ${chartDays === d ? 'is-active' : ''}" data-days="${d}">${d}D</button>`).join('')}
            </div>
          </div>
          <div class="adm-chart-box" id="adm-chart-box"></div>
        </section>

        <section class="adm-card">
          <div class="adm-card-head">
            <h2 class="adm-card-title">Low-Stock Inventory</h2>
            <button type="button" class="adm-btn adm-btn-sm adm-btn-ghost" data-jump="keys">Manage keys →</button>
          </div>
          ${data.lowStock.length === 0
            ? `<p style="color:var(--muted);margin:0;">All active products have healthy key pools.</p>`
            : `<div class="adm-table-wrap"><table class="adm-table">
                 <thead><tr><th>Product</th><th>Status</th><th>Available</th></tr></thead>
                 <tbody>
                   ${data.lowStock.map((ls) => `
                     <tr>
                       <td><strong>${esc(ls.name)}</strong></td>
                       <td>${statusBadge(ls.status)}</td>
                       <td><span class="adm-badge ${ls.available === 0 ? 'is-red' : 'is-amber'}">${ls.available} keys</span></td>
                     </tr>`).join('')}
                 </tbody>
               </table></div>`}
        </section>
      </div>

      <div class="adm-grid-eq">
        <section class="adm-card">
          <div class="adm-card-head">
            <h2 class="adm-card-title">Recent Orders</h2>
            <button type="button" class="adm-btn adm-btn-sm adm-btn-ghost" data-jump="orders">View all →</button>
          </div>
          <div class="adm-table-wrap">
            <table class="adm-table">
              <thead><tr><th>Order</th><th>Customer</th><th>Total</th><th>Status</th></tr></thead>
              <tbody>
                ${data.recentOrders.length === 0
                  ? `<tr><td colspan="4" style="color:var(--muted);text-align:center;">No orders yet.</td></tr>`
                  : data.recentOrders.map((o) => `
                    <tr>
                      <td><code>${esc(o.id)}</code></td>
                      <td>${esc(o.email)}</td>
                      <td><strong>${fmtEur(o.total_eur)}</strong></td>
                      <td>${o.manual_support_required ? statusBadge('Support Required') : statusBadge(o.payment_status || 'Paid')}</td>
                    </tr>`).join('')}
              </tbody>
            </table>
          </div>
        </section>

        <section class="adm-card">
          <div class="adm-card-head">
            <h2 class="adm-card-title">Recent Audit Activity</h2>
            <button type="button" class="adm-btn adm-btn-sm adm-btn-ghost" data-jump="audit">Full log →</button>
          </div>
          <div class="adm-table-wrap">
            <table class="adm-table">
              <thead><tr><th>Action</th><th>Admin</th><th>When</th></tr></thead>
              <tbody>
                ${data.recentAudit.length === 0
                  ? `<tr><td colspan="3" style="color:var(--muted);text-align:center;">No audit events recorded yet.</td></tr>`
                  : data.recentAudit.slice(0, 8).map((a) => `
                    <tr>
                      <td><code>${esc(a.action)}</code></td>
                      <td>${esc(a.admin_email)}</td>
                      <td style="color:var(--muted);">${fmtDate(a.created_at)}</td>
                    </tr>`).join('')}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    `;

    renderChart(data.chartSeries, chartDays);

    document.querySelectorAll('#rev-win-pills [data-rev]').forEach((btn) => {
      btn.addEventListener('click', () => {
        revWindow = btn.getAttribute('data-rev');
        document.querySelectorAll('#rev-win-pills .adm-pill').forEach((b) => b.classList.toggle('is-active', b === btn));
        document.getElementById('kpi-rev-val').textContent = fmtEur(lastOverview.kpis.revenue[revWindow]);
      });
    });
    document.querySelectorAll('#chart-days-pills [data-days]').forEach((btn) => {
      btn.addEventListener('click', () => {
        chartDays = parseInt(btn.getAttribute('data-days'), 10);
        document.querySelectorAll('#chart-days-pills .adm-pill').forEach((b) => b.classList.toggle('is-active', b === btn));
        renderChart(lastOverview.chartSeries, chartDays);
      });
    });
    document.querySelectorAll('[data-jump]').forEach((b) => {
      b.addEventListener('click', () => navigate(b.getAttribute('data-jump')));
    });
  }

  // ---------------------------------------------------------------------------
  // 2. CATEGORIES CRUD
  // ---------------------------------------------------------------------------
  async function loadCategories() {
    const { categories } = await api('/api/admin/categories');
    content.innerHTML = `
      <div class="adm-card">
        <div class="adm-toolbar" style="margin-bottom:16px;">
          <h2 class="adm-card-title">All Categories (${categories.length})</h2>
          <button type="button" class="adm-btn adm-btn-primary" id="btn-new-cat">+ New Category</button>
        </div>
        <div class="adm-table-wrap">
          <table class="adm-table">
            <thead><tr><th>Order</th><th>Category</th><th>Slug</th><th>Badge / Icon</th><th style="text-align:right;">Actions</th></tr></thead>
            <tbody>
              ${categories.length === 0
                ? `<tr><td colspan="5" style="text-align:center;color:var(--muted);">No categories yet.</td></tr>`
                : categories.map((c) => `
                  <tr>
                    <td><code>#${c.display_order}</code></td>
                    <td>
                      <div class="adm-cell-flex">
                        ${c.image_url ? `<img class="adm-thumb" src="${esc(c.image_url)}" alt="">` : ''}
                        <strong>${esc(c.name)}</strong>
                      </div>
                    </td>
                    <td><code>${esc(c.slug)}</code></td>
                    <td>${c.badge ? `<span class="adm-badge is-blue">${esc(c.badge)}</span> ` : ''}<span class="adm-badge">${esc(c.icon)}</span></td>
                    <td>
                      <div class="adm-actions">
                        <button type="button" class="adm-btn adm-btn-sm adm-btn-ghost" data-edit-cat="${c.id}">Edit</button>
                        <button type="button" class="adm-btn adm-btn-sm adm-btn-danger-ghost" data-del-cat="${c.id}">Delete</button>
                      </div>
                    </td>
                  </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;

    const openCatModal = (cat = null) => {
      openModal(
        cat ? `Edit Category: ${cat.name}` : 'Create Category',
        `<form id="cat-form" class="adm-form-grid">
          <div class="adm-field"><label>Name</label><input class="adm-input" name="name" value="${esc(cat?.name || '')}" required></div>
          <div class="adm-field"><label>Slug</label><input class="adm-input" name="slug" value="${esc(cat?.slug || '')}" placeholder="auto-from-name"></div>
          <div class="adm-field"><label>Icon Name</label><input class="adm-input" name="icon" value="${esc(cat?.icon || 'gamepad')}"></div>
          <div class="adm-field"><label>Badge Label (optional)</label><input class="adm-input" name="badge" value="${esc(cat?.badge || '')}" placeholder="New arrival / Hot"></div>
          <div class="adm-field"><label>Display Order</label><input class="adm-input" name="display_order" type="number" value="${cat?.display_order ?? categories.length}"></div>
          <div class="adm-field"><label>Cover Image URL</label><input class="adm-input" name="image_url" value="${esc(cat?.image_url || '')}" placeholder="/uploads/store_picker/..."></div>
        </form>`,
        `<button type="button" class="adm-btn adm-btn-ghost" id="m-cancel">Cancel</button>
         <button type="button" class="adm-btn adm-btn-primary" id="m-save">${cat ? 'Save Changes' : 'Create Category'}</button>`
      );
      document.getElementById('m-cancel').onclick = closeModal;
      document.getElementById('m-save').onclick = async () => {
        const fd = new FormData(document.getElementById('cat-form'));
        const payload = Object.fromEntries(fd.entries());
        try {
          if (cat) await api(`/api/admin/categories/${cat.id}`, { method: 'PUT', body: payload });
          else await api('/api/admin/categories', { method: 'POST', body: payload });
          toast(cat ? 'Category updated' : 'Category created');
          closeModal();
          loadCategories();
        } catch (err) { toast(err.message, 'err'); }
      };
    };

    document.getElementById('btn-new-cat').onclick = () => openCatModal(null);
    content.querySelectorAll('[data-edit-cat]').forEach((b) => {
      b.onclick = () => openCatModal(categories.find((c) => c.id === b.getAttribute('data-edit-cat')));
    });
    content.querySelectorAll('[data-del-cat]').forEach((b) => {
      b.onclick = async () => {
        if (!confirm('Delete this category? Products will remain uncategorized.')) return;
        try {
          await api(`/api/admin/categories/${b.getAttribute('data-del-cat')}`, { method: 'DELETE' });
          toast('Category deleted');
          loadCategories();
        } catch (err) { toast(err.message, 'err'); }
      };
    });
  }

  // ---------------------------------------------------------------------------
  // 3. PRODUCTS LIST + DEDICATED FULL-PAGE PRODUCT EDITOR
  //    Routes: /admin/products | /admin/products/new | /admin/products/:id/edit
  // ---------------------------------------------------------------------------
  async function loadProducts() {
    const { products } = await api('/api/admin/products');
    let searchQ = '';
    let filterStatus = '';

    const renderTable = () => {
      const filtered = products.filter((p) => {
        if (filterStatus && p.software_status !== filterStatus && p.status !== filterStatus) return false;
        if (searchQ && !p.name.toLowerCase().includes(searchQ) && !p.category_name.toLowerCase().includes(searchQ)) return false;
        return true;
      });
      const tbody = document.getElementById('prod-tbody');
      if (!tbody) return;
      tbody.innerHTML = filtered.length === 0
        ? `<tr><td colspan="6" style="text-align:center;color:var(--muted);">No matching products.</td></tr>`
        : filtered.map((p) => {
          const minPrice = p.tiers.length ? Math.min(...p.tiers.map((t) => parseFloat(t.price_eur) || 0)) : 0;
          const editPath = `/admin/products/${p.id}/edit`;
          const keysPath = `/admin/keys?product_id=${encodeURIComponent(p.id)}`;
          return `
            <tr>
              <td>
                <div class="adm-cell-flex">
                  ${p.thumbnail_url ? `<img class="adm-thumb" src="${esc(p.thumbnail_url)}" alt="">` : `<div class="adm-thumb"></div>`}
                  <div>
                    <a href="${editPath}" class="adm-prod-link" data-nav-path="${editPath}">${esc(p.name)}</a>
                    <div style="font-size:11.5px;color:var(--muted);">${esc(p.category_name)} · ${p.tiers.length} tier(s)</div>
                  </div>
                </div>
              </td>
              <td>${statusBadge(p.live_status || p.status)}</td>
              <td>${statusBadge(p.software_status)}</td>
              <td><strong>${p.tiers.length ? `From ${fmtEur(minPrice)}` : '—'}</strong></td>
              <td>
                <a href="${keysPath}" data-nav-path="${keysPath}" style="text-decoration:none;">
                  <span class="adm-badge ${p.available_stock === 0 ? 'is-red' : (p.available_stock < 5 ? 'is-amber' : 'is-green')}">${p.available_stock === 0 ? 'Out of Stock' : `${p.available_stock} in stock`}</span>
                </a>
              </td>
              <td>
                <div class="adm-actions">
                  <a href="${editPath}" class="adm-btn adm-btn-sm adm-btn-ghost" data-nav-path="${editPath}">Edit</a>
                  <button type="button" class="adm-btn adm-btn-sm adm-btn-danger-ghost" data-del-prod="${p.id}">Delete</button>
                </div>
              </td>
            </tr>`;
        }).join('');

      tbody.querySelectorAll('[data-del-prod]').forEach((b) => {
        b.onclick = async () => {
          if (!confirm('Delete this product and its tiers/keys?')) return;
          try {
            await api(`/api/admin/products/${b.getAttribute('data-del-prod')}`, { method: 'DELETE' });
            toast('Product deleted');
            loadProducts();
          } catch (err) { toast(err.message, 'err'); }
        };
      });
    };

    content.innerHTML = `
      <div class="adm-card">
        <div class="adm-toolbar" style="margin-bottom:16px;">
          <div class="adm-filters">
            <input class="adm-input adm-search" id="prod-search" placeholder="Search products or category...">
            <select class="adm-select" id="prod-filter" style="width:160px;">
              <option value="">All statuses</option>
              <option value="Undetected">Undetected</option>
              <option value="Updating">Updating</option>
              <option value="Testing">Testing</option>
              <option value="Risky">Risky</option>
              <option value="Hidden">Hidden</option>
            </select>
          </div>
          <div class="adm-actions">
            <a href="/admin/keys" class="adm-btn adm-btn-ghost" data-nav-path="/admin/keys">Stock Keys</a>
            <a href="/admin/products/new" class="adm-btn adm-btn-primary" data-nav-path="/admin/products/new">+ New Product</a>
          </div>
        </div>
        <div class="adm-table-wrap">
          <table class="adm-table">
            <thead><tr><th>Product</th><th>Live Availability</th><th>Software Status</th><th>Starting Price</th><th>Live Stock</th><th style="text-align:right;">Actions</th></tr></thead>
            <tbody id="prod-tbody"></tbody>
          </table>
        </div>
      </div>
    `;

    document.getElementById('prod-search').oninput = (e) => { searchQ = e.target.value.trim().toLowerCase(); renderTable(); };
    document.getElementById('prod-filter').onchange = (e) => { filterStatus = e.target.value; renderTable(); };
    renderTable();
  }

  async function loadProductEditor(productId = null) {
    let prod = null;
    let categories = [];

    if (productId) {
      const data = await api(`/api/admin/products/${encodeURIComponent(productId)}`);
      prod = data.product;
      categories = data.categories || [];
      titleEl.textContent = `Edit Product`;
      subEl.textContent = `${prod.name} · ${prod.route || '/' + prod.slug}`;
      document.title = `Edit: ${prod.name} — SlickCheats Admin`;
    } else {
      const data = await api('/api/admin/categories');
      categories = data.categories || [];
      titleEl.textContent = 'Create New Product';
      subEl.textContent = 'Configure pricing tiers, live software status, media gallery & loader delivery';
      document.title = 'New Product — SlickCheats Admin';
    }

    const tiers = (prod?.tiers && prod.tiers.length)
      ? prod.tiers.map((t) => ({ id: t.id, label: t.label, price_eur: parseFloat(t.price_eur) || 0, available_stock: t.available_stock || 0 }))
      : [
          { label: '1 Day', price_eur: 4.99, available_stock: 0 },
          { label: '7 Days', price_eur: 14.99, available_stock: 0 },
          { label: '30 Days', price_eur: 29.99, available_stock: 0 },
        ];

    const keysPath = prod ? `/admin/keys?product_id=${encodeURIComponent(prod.id)}` : '/admin/keys';

    content.innerHTML = `
      <div class="adm-editor-bar">
        <div class="adm-editor-crumb">
          <a href="/admin/products" class="adm-btn adm-btn-sm adm-btn-ghost" data-nav-path="/admin/products">← Back to Products</a>
          <span class="adm-editor-crumb-sep">/</span>
          <strong>${prod ? esc(prod.name) : 'New Product'}</strong>
          ${prod ? statusBadge(prod.software_status) : '<span class="adm-badge is-blue">Draft</span>'}
        </div>
        <div class="adm-actions">
          ${prod ? `<a href="${keysPath}" class="adm-btn adm-btn-sm adm-btn-ghost" data-nav-path="${keysPath}">Key Pool (${prod.available_stock || 0})</a>` : ''}
          ${prod ? `<button type="button" class="adm-btn adm-btn-sm adm-btn-danger-ghost" id="pe-delete">Delete</button>` : ''}
          <button type="button" class="adm-btn adm-btn-primary" id="pe-save">${prod ? 'Save Changes' : 'Create Product'}</button>
        </div>
      </div>

      <form id="prod-editor-form" class="adm-editor-layout">
        <!-- Left Main Column -->
        <div class="adm-editor-stack">
          <section class="adm-card">
            <div class="adm-card-head">
              <h2 class="adm-card-title">General Information</h2>
              ${prod?.route ? `<a href="${esc(prod.route)}" target="_blank" rel="noopener" class="adm-btn adm-btn-sm adm-btn-ghost">View in Store ↗</a>` : ''}
            </div>
            <div class="adm-form-grid">
              <div class="adm-field">
                <label>Product Name</label>
                <input class="adm-input" id="pe-name" name="name" value="${esc(prod?.name || '')}" placeholder="e.g. Ham Vanity" required>
              </div>
              <div class="adm-field">
                <label>URL Slug</label>
                <input class="adm-input" id="pe-slug" name="slug" value="${esc(prod?.slug || '')}" placeholder="auto-from-name">
              </div>
              <div class="adm-field">
                <label>Storefront Route</label>
                <input class="adm-input" name="route" value="${esc(prod?.route || '')}" placeholder="/store/fivem/product-slug/">
              </div>
              <div class="adm-field">
                <label>Display Order</label>
                <input class="adm-input" name="display_order" type="number" value="${prod?.display_order ?? 0}">
              </div>
              <div class="adm-field is-full">
                <label>Description</label>
                <textarea class="adm-textarea" name="description" style="min-height:130px;" placeholder="Features, supported OS/builds, notes...">${esc(prod?.description || '')}</textarea>
              </div>
            </div>
          </section>

          <section class="adm-card">
            <div class="adm-card-head">
              <h2 class="adm-card-title">Pricing Tiers &amp; Variants (EUR)</h2>
              <button type="button" class="adm-btn adm-btn-sm adm-btn-primary" id="pe-add-tier">+ Add Tier</button>
            </div>
            <div class="adm-tier-head">
              <span>Tier Label</span>
              <span>Price (EUR)</span>
              <span class="adm-tier-stock-col">Key Stock</span>
              <span></span>
            </div>
            <div id="pe-tiers-host"></div>
            <div class="adm-tier-presets">
              <span style="font-size:11.5px;color:var(--muted);align-self:center;margin-right:4px;">Quick add:</span>
              <button type="button" class="adm-btn adm-btn-sm adm-btn-ghost" data-preset="1 Day|4.99">+ 1 Day</button>
              <button type="button" class="adm-btn adm-btn-sm adm-btn-ghost" data-preset="7 Days|14.99">+ 7 Days</button>
              <button type="button" class="adm-btn adm-btn-sm adm-btn-ghost" data-preset="30 Days|29.99">+ 30 Days</button>
              <button type="button" class="adm-btn adm-btn-sm adm-btn-ghost" data-preset="Lifetime|79.99">+ Lifetime</button>
            </div>
          </section>

          <section class="adm-card">
            <div class="adm-card-head">
              <h2 class="adm-card-title">Media Gallery &amp; Showcase</h2>
              <label class="adm-btn adm-btn-sm adm-btn-ghost" style="cursor:pointer;">+ Upload Gallery Image<input type="file" accept="image/*" id="pe-gallery-file" hidden></label>
            </div>
            <div class="adm-form-grid">
              <div class="adm-field is-full">
                <label>YouTube Showcase Video URL</label>
                <input class="adm-input" name="youtube_url" value="${esc(prod?.youtube_url || '')}" placeholder="https://www.youtube.com/watch?v=...">
              </div>
              <div class="adm-field is-full">
                <label>Gallery Image URLs (one per line)</label>
                <textarea class="adm-textarea" id="pe-gallery-text" name="gallery_text" style="min-height:96px;" placeholder="/uploads/media/screen1.png">${esc((prod?.gallery_urls || []).join('\n'))}</textarea>
                <div class="adm-gallery-thumbs" id="pe-gallery-preview"></div>
              </div>
            </div>
          </section>
        </div>

        <!-- Right Sidebar Column -->
        <div class="adm-editor-stack">
          <section class="adm-card">
            <div class="adm-card-head"><h2 class="adm-card-title">Status &amp; Category</h2></div>
            <div style="display:grid;gap:14px;">
              <div class="adm-field">
                <label>Category</label>
                <select class="adm-select" name="category_id">
                  <option value="">Uncategorized</option>
                  ${categories.map((c) => `<option value="${c.id}" ${prod?.category_id === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
                </select>
              </div>
              <div class="adm-field">
                <label>Listing Status</label>
                <select class="adm-select" name="status">
                  ${['Active', 'Hidden', 'Out of Stock', 'Updating'].map((s) => `<option ${prod?.status === s ? 'selected' : ''}>${s}</option>`).join('')}
                </select>
              </div>
              <div class="adm-field">
                <label>Software Status Badge (Live Status)</label>
                <select class="adm-select" name="software_status">
                  ${['Undetected', 'Updating', 'Testing', 'Risky', 'Maintenance'].map((s) => `<option ${prod?.software_status === s ? 'selected' : ''}>${s}</option>`).join('')}
                </select>
              </div>
            </div>
          </section>

          <section class="adm-card">
            <div class="adm-card-head"><h2 class="adm-card-title">Main Thumbnail</h2></div>
            <div class="adm-preview-box" id="pe-thumb-preview">
              ${prod?.thumbnail_url ? `<img src="${esc(prod.thumbnail_url)}" alt="">` : `<div class="adm-preview-empty">No thumbnail set</div>`}
            </div>
            <div style="display:grid;gap:8px;">
              <input class="adm-input" id="pe-thumb" name="thumbnail_url" value="${esc(prod?.thumbnail_url || '')}" placeholder="/uploads/media/thumb.png">
              <label class="adm-btn adm-btn-ghost" style="cursor:pointer;width:100%;">Upload Thumbnail Image<input type="file" accept="image/*" id="pe-thumb-file" hidden></label>
            </div>
          </section>

          <section class="adm-card">
            <div class="adm-card-head"><h2 class="adm-card-title">Loader / File Delivery</h2></div>
            <div style="display:grid;gap:10px;">
              <div class="adm-field">
                <label>Download URL or Uploaded Loader Path</label>
                <input class="adm-input" id="pe-loader-url" name="loader_url" value="${esc(prod?.loader_url || '')}" placeholder="https://... or upload below">
                <input type="hidden" id="pe-loader-name" name="loader_filename" value="${esc(prod?.loader_filename || '')}">
              </div>
              <div id="pe-loader-badge" style="font-size:12px;color:var(--muted);">
                ${prod?.loader_filename ? `Attached file: <code>${esc(prod.loader_filename)}</code>` : 'No local file uploaded yet.'}
              </div>
              <label class="adm-btn adm-btn-ghost" style="cursor:pointer;width:100%;">Upload Loader (.exe / .zip / .rar)<input type="file" id="pe-loader-file" hidden></label>
            </div>
          </section>
        </div>
      </form>
    `;

    // Tiers builder
    const tiersHost = document.getElementById('pe-tiers-host');
    const paintTiers = () => {
      tiersHost.innerHTML = tiers.length === 0
        ? `<div style="color:var(--muted);font-size:13px;padding:10px 0;">No pricing tiers yet. Add at least one tier.</div>`
        : tiers.map((t, idx) => `
          <div class="adm-tier-row-full">
            <input class="adm-input" data-t-lbl="${idx}" value="${esc(t.label)}" placeholder="e.g. 7 Days / Lifetime">
            <input class="adm-input" data-t-prc="${idx}" type="number" step="0.01" min="0" value="${t.price_eur}" placeholder="0.00">
            <span class="adm-tier-stock-col"><span class="adm-badge ${(t.available_stock || 0) < 5 ? 'is-amber' : 'is-green'}">${t.available_stock || 0} keys</span></span>
            <button type="button" class="adm-btn adm-btn-sm adm-btn-danger-ghost" data-t-del="${idx}" title="Remove tier">×</button>
          </div>`).join('');
      tiersHost.querySelectorAll('[data-t-lbl]').forEach((i) => { i.oninput = () => { tiers[i.dataset.tLbl].label = i.value; }; });
      tiersHost.querySelectorAll('[data-t-prc]').forEach((i) => { i.oninput = () => { tiers[i.dataset.tPrc].price_eur = parseFloat(i.value) || 0; }; });
      tiersHost.querySelectorAll('[data-t-del]').forEach((b) => { b.onclick = () => { tiers.splice(parseInt(b.dataset.tDel, 10), 1); paintTiers(); }; });
    };
    paintTiers();

    document.getElementById('pe-add-tier').onclick = () => { tiers.push({ label: '', price_eur: 19.99, available_stock: 0 }); paintTiers(); };
    content.querySelectorAll('[data-preset]').forEach((b) => {
      b.onclick = () => {
        const [label, prc] = b.dataset.preset.split('|');
        tiers.push({ label, price_eur: parseFloat(prc) || 0, available_stock: 0 });
        paintTiers();
      };
    });

    // Live thumbnail preview
    const thumbInput = document.getElementById('pe-thumb');
    const thumbPrev = document.getElementById('pe-thumb-preview');
    const syncThumbPreview = () => {
      const url = thumbInput.value.trim();
      thumbPrev.innerHTML = url
        ? `<img src="${esc(url)}" alt="">`
        : `<div class="adm-preview-empty">No thumbnail set</div>`;
    };
    thumbInput.addEventListener('input', syncThumbPreview);

    // Live gallery preview
    const galText = document.getElementById('pe-gallery-text');
    const galPrev = document.getElementById('pe-gallery-preview');
    const syncGalleryPreview = () => {
      const urls = galText.value.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
      galPrev.innerHTML = urls.map((u) => `<img src="${esc(u)}" alt="">`).join('');
    };
    syncGalleryPreview();
    galText.addEventListener('input', syncGalleryPreview);

    // Uploads
    document.getElementById('pe-thumb-file').onchange = async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      try {
        const r = await uploadFileToServer(f, 'media');
        thumbInput.value = r.url;
        syncThumbPreview();
        toast(`Uploaded ${r.filename}`);
      } catch (err) { toast(err.message, 'err'); }
    };
    document.getElementById('pe-gallery-file').onchange = async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      try {
        const r = await uploadFileToServer(f, 'media');
        galText.value = (galText.value.trim() ? galText.value.trim() + '\n' : '') + r.url;
        syncGalleryPreview();
        toast(`Added ${r.filename} to gallery`);
      } catch (err) { toast(err.message, 'err'); }
    };
    document.getElementById('pe-loader-file').onchange = async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      try {
        const r = await uploadFileToServer(f, 'loaders');
        document.getElementById('pe-loader-url').value = r.url;
        document.getElementById('pe-loader-name').value = r.filename;
        document.getElementById('pe-loader-badge').innerHTML = `Attached file: <code>${esc(r.filename)}</code>`;
        toast(`Attached loader ${r.filename}`);
      } catch (err) { toast(err.message, 'err'); }
    };

    // Save handler
    const saveBtn = document.getElementById('pe-save');
    const doSave = async () => {
      const form = document.getElementById('prod-editor-form');
      if (!form.reportValidity()) return;
      const fd = new FormData(form);
      const obj = Object.fromEntries(fd.entries());
      obj.gallery_urls = String(obj.gallery_text || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
      delete obj.gallery_text;
      obj.tiers = tiers.filter((t) => String(t.label || '').trim());

      saveBtn.disabled = true;
      saveBtn.textContent = 'Saving...';
      try {
        if (prod) {
          await api(`/api/admin/products/${prod.id}`, { method: 'PUT', body: obj });
          toast('Product saved');
          saveBtn.disabled = false;
          saveBtn.textContent = 'Save Changes';
          renderCurrentRoute();
        } else {
          const created = await api('/api/admin/products', { method: 'POST', body: obj });
          toast('Product created');
          if (created.product?.id) {
            navigateTo(`/admin/products/${created.product.id}/edit`);
          } else {
            navigateTo('/admin/products');
          }
        }
      } catch (err) {
        toast(err.message, 'err');
        saveBtn.disabled = false;
        saveBtn.textContent = prod ? 'Save Changes' : 'Create Product';
      }
    };
    saveBtn.onclick = doSave;

    if (prod) {
      document.getElementById('pe-delete').onclick = async () => {
        if (!confirm(`Delete "${prod.name}" and all its pricing tiers/keys?`)) return;
        try {
          await api(`/api/admin/products/${prod.id}`, { method: 'DELETE' });
          toast('Product deleted');
          navigateTo('/admin/products');
        } catch (err) { toast(err.message, 'err'); }
      };
    }
  }

  // ---------------------------------------------------------------------------
  // 4. LICENSE KEY INVENTORY POOL & BULK IMPORT
  // ---------------------------------------------------------------------------
  async function loadKeys(filters = {}) {
    const qs = new URLSearchParams();
    if (filters.status) qs.set('status', filters.status);
    if (filters.product_id) qs.set('product_id', filters.product_id);
    if (filters.q) qs.set('q', filters.q);
    const { keys, products, tiers } = await api(`/api/admin/keys?${qs.toString()}`);

    content.innerHTML = `
      <div class="adm-card">
        <div class="adm-toolbar" style="margin-bottom:16px;">
          <div class="adm-filters">
            <input class="adm-input adm-search" id="k-search" value="${esc(filters.q || '')}" placeholder="Search key, buyer email, order...">
            <select class="adm-select" id="k-status" style="width:140px;">
              <option value="">All statuses</option>
              ${['Available', 'Sold', 'Revoked'].map((s) => `<option value="${s}" ${filters.status === s ? 'selected' : ''}>${s}</option>`).join('')}
            </select>
            <select class="adm-select" id="k-prod" style="width:190px;">
              <option value="">All products</option>
              ${products.map((p) => `<option value="${p.id}" ${filters.product_id === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}
            </select>
            <button type="button" class="adm-btn adm-btn-ghost" id="k-apply">Filter</button>
          </div>
          <div class="adm-actions">
            <button type="button" class="adm-btn adm-btn-primary" id="btn-bulk-keys">+ Stock License Keys</button>
          </div>
        </div>

        <div class="adm-table-wrap">
          <table class="adm-table">
            <thead><tr><th>License Key</th><th>Product / Tier</th><th>Status</th><th>Buyer / Order</th><th>Added</th><th style="text-align:right;">Actions</th></tr></thead>
            <tbody>
              ${keys.length === 0
                ? `<tr><td colspan="6" style="text-align:center;color:var(--muted);">No license keys match your filters. Use Stock License Keys to add inventory.</td></tr>`
                : keys.map((k) => `
                  <tr>
                    <td><code>${esc(k.key_value)}</code></td>
                    <td><strong>${esc(k.product_name)}</strong><div style="font-size:11.5px;color:var(--muted);">${esc(k.tier_label)}</div></td>
                    <td>${statusBadge(k.status)}</td>
                    <td>${k.buyer_email ? `${esc(k.buyer_email)}<div style="font-size:11.5px;color:var(--muted);">${esc(k.order_id || '')}</div>` : '<span style="color:var(--subtle);">Unassigned</span>'}</td>
                    <td style="color:var(--muted);">${fmtDate(k.created_at)}</td>
                    <td>
                      <div class="adm-actions">
                        ${k.status !== 'Revoked'
                          ? `<button type="button" class="adm-btn adm-btn-sm adm-btn-danger-ghost" data-k-revoke="${k.id}">Revoke</button>`
                          : `<button type="button" class="adm-btn adm-btn-sm adm-btn-ghost" data-k-restore="${k.id}">Restore</button>`}
                        ${k.order_id ? `<button type="button" class="adm-btn adm-btn-sm adm-btn-ghost" data-k-replace="${k.id}">Replace</button>` : ''}
                      </div>
                    </td>
                  </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;

    const applyF = () => loadKeys({
      q: document.getElementById('k-search').value.trim(),
      status: document.getElementById('k-status').value,
      product_id: document.getElementById('k-prod').value,
    });
    document.getElementById('k-apply').onclick = applyF;
    document.getElementById('k-search').onkeydown = (e) => { if (e.key === 'Enter') applyF(); };

    document.getElementById('btn-bulk-keys').onclick = () => {
      openModal(
        'Stock License Keys',
        `<div class="adm-form-grid">
          <div class="adm-field">
            <label>Product</label>
            <select class="adm-select" id="bi-prod">
              ${products.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}
            </select>
          </div>
          <div class="adm-field">
            <label>Pricing Tier</label>
            <select class="adm-select" id="bi-tier"></select>
          </div>
          <div class="adm-field is-full">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <label>Keys (one per line or CSV)</label>
              <label class="adm-btn adm-btn-sm adm-btn-ghost" style="cursor:pointer;">Upload .txt / .csv<input type="file" accept=".txt,.csv" id="bi-file" hidden></label>
            </div>
            <textarea class="adm-textarea" id="bi-raw" style="min-height:150px;font-family:monospace;" placeholder="Paste the real keys for the selected product and tier"></textarea>
            <small id="bi-count" style="color:var(--muted);">0 keys ready</small>
          </div>
        </div>`,
        `<button type="button" class="adm-btn adm-btn-ghost" id="m-cancel">Cancel</button>
         <button type="button" class="adm-btn adm-btn-primary" id="m-import">Import Keys →</button>`
      );

      const prodSel = document.getElementById('bi-prod');
      const tierSel = document.getElementById('bi-tier');
      const rawBox = document.getElementById('bi-raw');
      const countLbl = document.getElementById('bi-count');

      const syncTiers = () => {
        const pid = prodSel.value;
        const pts = tiers.filter((t) => t.product_id === pid);
        tierSel.innerHTML = `<option value="">Any tier (shared pool)</option>` + pts.map((t) => `<option value="${t.id}">${esc(t.label)} (${fmtEur(t.price_eur)})</option>`).join('');
      };
      const syncCount = () => {
        const c = rawBox.value.split(/[\r\n,;]+/).map((s) => s.trim()).filter(Boolean).length;
        countLbl.textContent = `${c} key(s) detected`;
      };
      if (products.some((product) => product.id === filters.product_id)) prodSel.value = filters.product_id;
      prodSel.onchange = syncTiers;
      rawBox.oninput = syncCount;
      syncTiers();

      document.getElementById('bi-file').onchange = (e) => {
        const f = e.target.files?.[0];
        if (!f) return;
        const reader = new FileReader();
        reader.onload = () => { rawBox.value = (rawBox.value ? rawBox.value + '\n' : '') + reader.result; syncCount(); };
        reader.readAsText(f);
      };

      document.getElementById('m-cancel').onclick = closeModal;
      document.getElementById('m-import').onclick = async (e) => {
        const button = e.currentTarget;
        button.disabled = true;
        try {
          const r = await api('/api/admin/keys/import', {
            method: 'POST',
            body: { product_id: prodSel.value, tier_id: tierSel.value || null, raw_keys: rawBox.value },
          });
          toast(`Stocked ${r.inserted} key(s)${r.skipped ? ` · ${r.skipped} duplicates skipped` : ''}`);
          closeModal();
          await loadKeys({ product_id: prodSel.value, status: 'Available' });
        } catch (err) {
          toast(err.message, 'err');
        } finally {
          button.disabled = false;
        }
      };
    };

    content.querySelectorAll('[data-k-revoke]').forEach((b) => {
      b.onclick = async () => {
        try {
          await api(`/api/admin/keys/${b.dataset.kRevoke}`, { method: 'PUT', body: { action: 'revoke' } });
          toast('Key revoked');
          loadKeys(filters);
        } catch (err) { toast(err.message, 'err'); }
      };
    });
    content.querySelectorAll('[data-k-restore]').forEach((b) => {
      b.onclick = async () => {
        try {
          await api(`/api/admin/keys/${b.dataset.kRestore}`, { method: 'PUT', body: { action: 'restore' } });
          toast('Key restored');
          loadKeys(filters);
        } catch (err) { toast(err.message, 'err'); }
      };
    });
    content.querySelectorAll('[data-k-replace]').forEach((b) => {
      b.onclick = async () => {
        const rep = prompt('Enter the replacement license key:');
        if (!rep) return;
        try {
          await api(`/api/admin/keys/${b.dataset.kReplace}`, { method: 'PUT', body: { action: 'replace', replacement_key: rep } });
          toast('Key replaced and buyer account updated');
          loadKeys(filters);
        } catch (err) { toast(err.message, 'err'); }
      };
    });
  }

  // ---------------------------------------------------------------------------
  // 5. ORDERS MANAGEMENT
  // ---------------------------------------------------------------------------
  async function loadOrders(filters = {}) {
    const qs = new URLSearchParams();
    if (filters.status) qs.set('status', filters.status);
    if (filters.method) qs.set('method', filters.method);
    if (filters.q) qs.set('q', filters.q);
    const { orders } = await api(`/api/admin/orders?${qs.toString()}`);

    content.innerHTML = `
      <div class="adm-card">
        <div class="adm-toolbar" style="margin-bottom:16px;">
          <div class="adm-filters">
            <input class="adm-input adm-search" id="o-search" value="${esc(filters.q || '')}" placeholder="Order ID, email, IP or key...">
            <select class="adm-select" id="o-status" style="width:140px;">
              <option value="">All status</option>
              ${['pending', 'paid', 'cancelled', 'refunded', 'expired'].map((s) => `<option value="${s}" ${filters.status === s ? 'selected' : ''}>${s.toUpperCase()}</option>`).join('')}
            </select>
            <select class="adm-select" id="o-method" style="width:140px;">
              <option value="">All methods</option>
              ${['card', 'crypto', 'balance'].map((m) => `<option value="${m}" ${filters.method === m ? 'selected' : ''}>${m.toUpperCase()}</option>`).join('')}
            </select>
            <button type="button" class="adm-btn adm-btn-ghost" id="o-apply">Filter</button>
          </div>
          <span class="adm-badge is-blue">${orders.length} order(s)</span>
        </div>

        <div class="adm-table-wrap">
          <table class="adm-table">
            <thead><tr><th>Order ID</th><th>Customer</th><th>Method</th><th>Total</th><th>Status</th><th>Date</th><th style="text-align:right;">Inspect</th></tr></thead>
            <tbody>
              ${orders.length === 0
                ? `<tr><td colspan="7" style="text-align:center;color:var(--muted);">No orders found.</td></tr>`
                : orders.map((o) => `
                  <tr>
                    <td><code>${esc(o.id)}</code></td>
                    <td><strong>${esc(o.email)}</strong><div style="font-size:11.5px;color:var(--muted);">IP: ${esc(o.ip_address || '—')}</div></td>
                    <td><span class="adm-badge">${esc(o.payment_method)}</span></td>
                    <td><strong>${fmtEur(o.total_eur)}</strong>${o.coupon_code ? `<div style="font-size:11px;color:var(--green);">${esc(o.coupon_code)}</div>` : ''}</td>
                    <td>${o.manual_support_required ? statusBadge('Support Required') : statusBadge(o.payment_status || 'Paid')}</td>
                    <td style="color:var(--muted);">${fmtDate(o.created_at)}</td>
                    <td style="text-align:right;"><button type="button" class="adm-btn adm-btn-sm adm-btn-ghost" data-view-ord="${esc(o.id)}">Details</button></td>
                  </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;

    const applyO = () => loadOrders({
      q: document.getElementById('o-search').value.trim(),
      status: document.getElementById('o-status').value,
      method: document.getElementById('o-method').value,
    });
    document.getElementById('o-apply').onclick = applyO;
    document.getElementById('o-search').onkeydown = (e) => { if (e.key === 'Enter') applyO(); };

    content.querySelectorAll('[data-view-ord]').forEach((b) => {
      b.onclick = () => {
        const o = orders.find((x) => x.id === b.dataset.viewOrd);
        if (!o) return;
          const st = String(o.payment_status || o.status || 'pending').toLowerCase();
          openModal(
          `Order #${o.id}${o.invoice_number ? ` · ${o.invoice_number}` : ''}`,
          `<div style="display:grid;gap:14px;">
            <div class="adm-form-grid">
              <div><small style="color:var(--muted);">Customer Email</small><div><strong>${esc(o.email)}</strong></div></div>
              <div><small style="color:var(--muted);">Order Status</small><div>${o.manual_support_required ? statusBadge('Support Required') : statusBadge(st)} · ${esc(o.payment_method)}</div></div>
              <div><small style="color:var(--muted);">Total / Coupon</small><div><strong>${fmtEur(o.total_eur)}</strong> ${o.coupon_code ? `(${esc(o.coupon_code)})` : ''}</div></div>
              <div><small style="color:var(--muted);">Customer IP</small><div><code>${esc(o.ip_address || '127.0.0.1')}</code></div></div>
            </div>
            ${o.invoice_pdf_url ? `<div><a class="adm-btn adm-btn-sm adm-btn-ghost" href="${esc(o.invoice_pdf_url)}" target="_blank" rel="noopener">Download Invoice PDF</a></div>` : ''}
            <div>
              <strong style="display:block;margin-bottom:8px;">Items &amp; Keys</strong>
              ${(o.items || []).length === 0
                ? `<p style="color:var(--muted);margin:0;">No line items linked.</p>`
                : (o.items || []).map((it) => `
                  <div style="display:flex;justify-content:space-between;align-items:center;padding:10px 12px;border-radius:12px;background:#0c0d10;border:1px solid var(--border);margin-bottom:8px;">
                    <div><strong>${esc(it.product_name)}</strong> <span style="color:var(--muted);">(${esc(it.variant_label)} ×${it.quantity})</span><div><code>${esc(it.license_key)}</code></div></div>
                    ${statusBadge(it.status)}
                  </div>`).join('')}
            </div>
          </div>`,
          `${['pending', 'expired', 'late_payment_review'].includes(st) ? `<button type="button" class="adm-btn" id="oa-req-support" style="background:rgba(245,158,11,0.18);border:1px solid rgba(251,191,36,0.45);color:#fde68a;">Request Admin Support</button>` : ''}
           ${st === 'pending' ? `<button type="button" class="adm-btn adm-btn-primary" id="oa-mark-paid">Mark as Paid</button>` : ''}
           ${st === 'pending' ? `<button type="button" class="adm-btn adm-btn-danger-ghost" id="oa-cancel">Cancel Order</button>` : ''}
           <button type="button" class="adm-btn adm-btn-ghost" id="oa-resend">Resend Invoice</button>
           ${st === 'paid' ? `<button type="button" class="adm-btn adm-btn-danger-ghost" id="oa-refund">Refund &amp; Revoke</button>` : ''}`
        );
        const runAct = async (action) => {
          let note = '';
          let confirmed = false;
          if (action === 'request_support') {
            if (!confirm(`Mark #${o.id} as Completed (Request Admin Support) WITHOUT calling Eon?\n\n• No Eon key will be generated and Eon balance will NEVER be deducted for this order (even after restock).\n• The customer will be told to open a Discord support ticket with #${o.id}.`)) return;
            note = prompt('Optional internal note (e.g. Eon empty / key delivered in ticket):', 'Eon balance empty — customer to open Discord ticket') ?? '';
            confirmed = true;
          } else if (action === 'mark_paid') {
            if (!confirm(`Confirm payment for order #${o.id} (€${(parseFloat(o.total_eur) || 0).toFixed(2)})?\nThis will unlock digital delivery and keys.`)) return;
            note = prompt('Optional payment confirmation note (e.g. TX ID / Bank Ref):', '') ?? '';
            confirmed = true;
          } else if (action === 'cancel') {
            if (!confirm(`Cancel unpaid order #${o.id}?`)) return;
            note = prompt('Cancellation reason (optional):', 'Cancelled by admin') ?? '';
          } else if (action === 'refund') {
            note = prompt('Refund reason (optional):', 'Customer requested refund') ?? '';
            if (!confirm(`Mark #${o.id} as Refunded & IMMEDIATELY revoke keys and downloads?`)) return;
          }
          try {
            await api(`/api/admin/orders/${encodeURIComponent(o.id)}/action`, { method: 'POST', body: { action, note, reason: note, confirmed } });
            toast(action === 'request_support' ? 'Order locked for Discord Support (zero Eon deduction)' : `Order ${action} completed`);
            closeModal();
            loadOrders(filters);
          } catch (err) { toast(err.message, 'err'); }
        };
        const reqSupBtn = document.getElementById('oa-req-support');
        if (reqSupBtn) reqSupBtn.onclick = () => runAct('request_support');
        const mpBtn = document.getElementById('oa-mark-paid');
        if (mpBtn) mpBtn.onclick = () => runAct('mark_paid');
        const cnBtn = document.getElementById('oa-cancel');
        if (cnBtn) cnBtn.onclick = () => runAct('cancel');
        const rsBtn = document.getElementById('oa-resend');
        if (rsBtn) rsBtn.onclick = () => runAct('resend');
        const rfBtn = document.getElementById('oa-refund');
        if (rfBtn) rfBtn.onclick = () => runAct('refund');
      };
    });
  }

  // ---------------------------------------------------------------------------
  // 6. CUSTOMERS & RBAC ROLES
  // ---------------------------------------------------------------------------
  async function loadUsers(q = '') {
    const { users } = await api(`/api/admin/users${q ? '?q=' + encodeURIComponent(q) : ''}`);
    content.innerHTML = `
      <div class="adm-card">
        <div class="adm-toolbar" style="margin-bottom:16px;">
          <div class="adm-filters">
            <input class="adm-input adm-search" id="u-search" value="${esc(q)}" placeholder="Search username or email...">
            <button type="button" class="adm-btn adm-btn-ghost" id="u-apply">Search</button>
          </div>
          <span class="adm-badge is-blue">${users.length} account(s)</span>
        </div>
        <div class="adm-table-wrap">
          <table class="adm-table">
            <thead><tr><th>User</th><th>Role</th><th>Status</th><th>Balance</th><th>Orders / Spent</th><th>Joined</th><th style="text-align:right;">Manage</th></tr></thead>
            <tbody>
              ${users.map((u) => `
                <tr>
                  <td><strong>${esc(u.username)}</strong><div style="font-size:11.5px;color:var(--muted);">${esc(u.email)}</div></td>
                  <td>${statusBadge(u.role || 'USER')}</td>
                  <td>${u.is_banned ? statusBadge('Banned') : statusBadge('Active')}</td>
                  <td><strong style="color:var(--accent);">${fmtEur(u.balance)}</strong></td>
                  <td>${u.order_count} · ${fmtEur(u.total_spent)}</td>
                  <td style="color:var(--muted);">${fmtDate(u.created_at)}</td>
                  <td style="text-align:right;"><button type="button" class="adm-btn adm-btn-sm adm-btn-ghost" data-edit-u="${u.id}">Manage</button></td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;

    document.getElementById('u-apply').onclick = () => loadUsers(document.getElementById('u-search').value.trim());
    document.getElementById('u-search').onkeydown = (e) => { if (e.key === 'Enter') loadUsers(e.target.value.trim()); };

    content.querySelectorAll('[data-edit-u]').forEach((b) => {
      b.onclick = () => {
        const u = users.find((x) => x.id === b.dataset.editU);
        if (!u) return;
        openModal(
          `Manage User: ${u.username}`,
          `<div class="adm-form-grid">
            <div class="adm-field">
              <label>Account Role (RBAC)</label>
              <select class="adm-select" id="mu-role" ${currentAdmin?.role !== 'ADMIN' ? 'disabled' : ''}>
                ${['USER', 'STAFF', 'ADMIN'].map((r) => `<option value="${r}" ${u.role === r ? 'selected' : ''}>${r}</option>`).join('')}
              </select>
            </div>
            <div class="adm-field">
              <label>Wallet Balance (€)</label>
              <input class="adm-input" id="mu-bal" type="number" step="0.01" min="0" value="${(parseFloat(u.balance) || 0).toFixed(2)}">
            </div>
            <div class="adm-field is-full">
              <label class="adm-check"><input type="checkbox" id="mu-ban" ${u.is_banned ? 'checked' : ''}> Ban account from logging in &amp; purchasing</label>
            </div>
            <div class="adm-field is-full">
              <label>Ban Reason</label>
              <input class="adm-input" id="mu-ban-reason" value="${esc(u.ban_reason || '')}" placeholder="Chargeback / abuse / TOS violation">
            </div>
            <div class="adm-field is-full">
              <label>Owned Products (${u.owned_products.length}) &amp; Recent Orders (${u.orders.length})</label>
              <div style="max-height:160px;overflow-y:auto;padding:10px;border-radius:12px;background:#0c0d10;border:1px solid var(--border);font-size:12.5px;">
                ${u.owned_products.length === 0
                  ? '<span style="color:var(--muted);">No owned products yet.</span>'
                  : u.owned_products.map((p) => `<div style="display:flex;justify-content:space-between;padding:4px 0;border-bottom:1px solid rgba(255,255,255,.04);"><span><strong>${esc(p.product_name)}</strong> (${esc(p.variant_label)})</span><code>${esc(p.license_key)}</code></div>`).join('')}
              </div>
            </div>
          </div>`,
          `<button type="button" class="adm-btn adm-btn-ghost" id="m-cancel">Cancel</button>
           <button type="button" class="adm-btn adm-btn-primary" id="m-save">Save User</button>`
        );
        document.getElementById('m-cancel').onclick = closeModal;
        document.getElementById('m-save').onclick = async () => {
          const payload = {
            balance: parseFloat(document.getElementById('mu-bal').value) || 0,
            is_banned: document.getElementById('mu-ban').checked,
            ban_reason: document.getElementById('mu-ban-reason').value.trim(),
          };
          if (currentAdmin?.role === 'ADMIN') payload.role = document.getElementById('mu-role').value;
          try {
            await api(`/api/admin/users/${u.id}`, { method: 'PUT', body: payload });
            toast('User updated');
            closeModal();
            loadUsers(q);
          } catch (err) { toast(err.message, 'err'); }
        };
      };
    });
  }

  // ---------------------------------------------------------------------------
  // 7. COUPONS & PROMOTIONS CRUD
  // ---------------------------------------------------------------------------
  async function loadCoupons() {
    const { coupons, products, categories } = await api('/api/admin/coupons');
    content.innerHTML = `
      <div class="adm-card">
        <div class="adm-toolbar" style="margin-bottom:16px;">
          <h2 class="adm-card-title">Coupons &amp; Discount Codes (${coupons.length})</h2>
          <button type="button" class="adm-btn adm-btn-primary" id="btn-new-coupon">+ New Coupon</button>
        </div>
        <div class="adm-table-wrap">
          <table class="adm-table">
            <thead><tr><th>Code</th><th>Discount</th><th>Usage</th><th>Min Order</th><th>Expires</th><th>Status</th><th style="text-align:right;">Actions</th></tr></thead>
            <tbody>
              ${coupons.map((c) => `
                <tr>
                  <td><code>${esc(c.code)}</code></td>
                  <td><strong>${c.discount_type === 'fixed' ? fmtEur(c.discount_value) : `${c.discount_value}%`}</strong></td>
                  <td>${c.used_count} / ${c.max_uses ?? '∞'} <span style="color:var(--muted);">(${c.max_uses_per_user}/user)</span></td>
                  <td>${fmtEur(c.min_order_eur)}</td>
                  <td style="color:var(--muted);">${c.expires_at ? fmtDate(c.expires_at) : 'Never'}</td>
                  <td>${c.is_active ? statusBadge('Active') : statusBadge('Hidden')}</td>
                  <td>
                    <div class="adm-actions">
                      <button type="button" class="adm-btn adm-btn-sm adm-btn-ghost" data-edit-cp="${c.id}">Edit</button>
                      <button type="button" class="adm-btn adm-btn-sm adm-btn-danger-ghost" data-del-cp="${c.id}">Delete</button>
                    </div>
                  </td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;

    const openCouponModal = (cp = null) => {
      openModal(
        cp ? `Edit Coupon: ${cp.code}` : 'Create Coupon',
        `<form id="cp-form" class="adm-form-grid">
          <div class="adm-field"><label>Code</label><input class="adm-input" name="code" value="${esc(cp?.code || '')}" placeholder="SUMMER20" required></div>
          <div class="adm-field">
            <label>Discount Type</label>
            <select class="adm-select" name="discount_type">
              <option value="percentage" ${cp?.discount_type !== 'fixed' ? 'selected' : ''}>Percentage (%)</option>
              <option value="fixed" ${cp?.discount_type === 'fixed' ? 'selected' : ''}>Fixed Amount (€)</option>
            </select>
          </div>
          <div class="adm-field"><label>Discount Value</label><input class="adm-input" name="discount_value" type="number" step="0.01" min="0.01" value="${cp?.discount_value ?? 10}" required></div>
          <div class="adm-field"><label>Min Order (€)</label><input class="adm-input" name="min_order_eur" type="number" step="0.01" min="0" value="${cp?.min_order_eur ?? 0}"></div>
          <div class="adm-field"><label>Max Total Uses (blank = unlimited)</label><input class="adm-input" name="max_uses" type="number" min="1" value="${cp?.max_uses ?? ''}"></div>
          <div class="adm-field"><label>Max Uses Per User</label><input class="adm-input" name="max_uses_per_user" type="number" min="1" value="${cp?.max_uses_per_user ?? 1}"></div>
          <div class="adm-field"><label>Expiration Date (optional)</label><input class="adm-input" name="expires_at" type="datetime-local" value="${cp?.expires_at ? new Date(cp.expires_at).toISOString().slice(0, 16) : ''}"></div>
          <div class="adm-field">
            <label>Restrict to Product (optional)</label>
            <select class="adm-select" name="restricted_product_id">
              <option value="">All products</option>
              ${products.map((p) => `<option value="${p.id}" ${cp?.restricted_product_id === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}
            </select>
          </div>
          <div class="adm-field">
            <label>Restrict to Category (optional)</label>
            <select class="adm-select" name="restricted_category_id">
              <option value="">All categories</option>
              ${categories.map((c) => `<option value="${c.id}" ${cp?.restricted_category_id === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
            </select>
          </div>
          <div class="adm-field" style="justify-content:center;">
            <label class="adm-check"><input type="checkbox" name="is_active" ${cp?.is_active !== false ? 'checked' : ''}> Active</label>
          </div>
        </form>`,
        `<button type="button" class="adm-btn adm-btn-ghost" id="m-cancel">Cancel</button>
         <button type="button" class="adm-btn adm-btn-primary" id="m-save">${cp ? 'Save Coupon' : 'Create Coupon'}</button>`
      );
      document.getElementById('m-cancel').onclick = closeModal;
      document.getElementById('m-save').onclick = async () => {
        const f = document.getElementById('cp-form');
        const fd = new FormData(f);
        const obj = Object.fromEntries(fd.entries());
        obj.is_active = f.querySelector('[name="is_active"]').checked;
        try {
          if (cp) await api(`/api/admin/coupons/${cp.id}`, { method: 'PUT', body: obj });
          else await api('/api/admin/coupons', { method: 'POST', body: obj });
          toast(cp ? 'Coupon updated' : 'Coupon created');
          closeModal();
          loadCoupons();
        } catch (err) { toast(err.message, 'err'); }
      };
    };

    document.getElementById('btn-new-coupon').onclick = () => openCouponModal(null);
    content.querySelectorAll('[data-edit-cp]').forEach((b) => {
      b.onclick = () => openCouponModal(coupons.find((c) => c.id === b.dataset.editCp));
    });
    content.querySelectorAll('[data-del-cp]').forEach((b) => {
      b.onclick = async () => {
        if (!confirm('Delete this coupon?')) return;
        try {
          await api(`/api/admin/coupons/${b.dataset.delCp}`, { method: 'DELETE' });
          toast('Coupon deleted');
          loadCoupons();
        } catch (err) { toast(err.message, 'err'); }
      };
    });
  }

  // ---------------------------------------------------------------------------
  // 8. STORE SETTINGS, ENCRYPTED PAYMENT GATEWAYS & DISCORD WEBHOOKS
  // ---------------------------------------------------------------------------
  async function loadSettings() {
    const { settings } = await api('/api/admin/settings');
    const gw = settings.gateways || {};
    const ev = settings.webhook_events || { new_order: true, low_stock: true, status_change: true };

    content.innerHTML = `
      <form id="settings-form" style="display:flex;flex-direction:column;gap:18px;">
        <section class="adm-card">
          <div class="adm-card-head"><h2 class="adm-card-title">General &amp; Branding</h2></div>
          <div class="adm-form-grid">
            <div class="adm-field"><label>Store Name</label><input class="adm-input" name="store_name" value="${esc(settings.store_name || 'SlickCheats')}"></div>
            <div class="adm-field"><label>Discord Invite URL</label><input class="adm-input" name="discord_invite" value="${esc(settings.discord_invite || '')}"></div>
            <div class="adm-field"><label>Logo URL</label><input class="adm-input" name="logo_url" value="${esc(settings.logo_url || '')}"></div>
            <div class="adm-field"><label>Favicon URL</label><input class="adm-input" name="favicon_url" value="${esc(settings.favicon_url || '')}"></div>
            <div class="adm-field is-full"><label>Announcement Banner Text</label><input class="adm-input" name="announcement_text" value="${esc(settings.announcement_text || '')}"></div>
            <div class="adm-field"><label>Announcement Link</label><input class="adm-input" name="announcement_link" value="${esc(settings.announcement_link || '')}"></div>
            <div class="adm-field" style="justify-content:center;gap:10px;">
              <label class="adm-check"><input type="checkbox" name="announcement_enabled" ${settings.announcement_enabled ? 'checked' : ''}> Show Announcement Banner</label>
              <label class="adm-check"><input type="checkbox" name="maintenance_mode" ${settings.maintenance_mode ? 'checked' : ''}> Enable Maintenance Mode</label>
            </div>
          </div>
        </section>

        <section class="adm-card">
          <div class="adm-card-head"><h2 class="adm-card-title">Payment Gateways (AES-256-GCM Encrypted Secrets)</h2></div>
          <div class="adm-form-grid">
            <div class="adm-field is-full">
              <label class="adm-check"><input type="checkbox" id="gw-card-en" ${gw.card?.enabled !== false ? 'checked' : ''}> <strong>Stripe / Credit &amp; Debit Cards</strong></label>
            </div>
            <div class="adm-field"><label>Stripe Publishable Key</label><input class="adm-input" id="gw-card-pub" value="${esc(gw.card?.public_key || '')}" placeholder="pk_live_..."></div>
            <div class="adm-field"><label>Stripe Secret Key (stored encrypted)</label><input class="adm-input" id="gw-card-sec" type="password" value="" placeholder="${esc(gw.card?.secret_key_masked || 'sk_live_...')}"></div>

            <div class="adm-field is-full" style="margin-top:8px;">
              <label class="adm-check"><input type="checkbox" id="gw-crypto-en" ${gw.crypto?.enabled !== false ? 'checked' : ''}> <strong>Cryptocurrency (Sellix / Coinbase Commerce)</strong></label>
            </div>
            <div class="adm-field"><label>Crypto API Key (stored encrypted)</label><input class="adm-input" id="gw-crypto-key" type="password" value="" placeholder="${esc(gw.crypto?.api_key_masked || 'Enter API key...')}"></div>
            <div class="adm-field"><label>Crypto Webhook Secret (encrypted)</label><input class="adm-input" id="gw-crypto-wh" type="password" value="" placeholder="${esc(gw.crypto?.webhook_secret_masked || 'Enter webhook secret...')}"></div>

            <div class="adm-field is-full" style="margin-top:8px;">
              <label class="adm-check"><input type="checkbox" id="gw-bal-en" ${gw.balance?.enabled !== false ? 'checked' : ''}> <strong>Account Wallet Balance</strong> (atomic Postgres deduction)</label>
            </div>
          </div>
        </section>

        <section class="adm-card">
          <div class="adm-card-head">
            <h2 class="adm-card-title">Resend Email Test (Live Delivery Check)</h2>
            <button type="button" class="adm-btn adm-btn-sm adm-btn-primary" id="btn-test-email">Send Test Email →</button>
          </div>
          <div class="adm-form-grid">
            <div class="adm-field">
              <label>Recipient Email Address</label>
              <input class="adm-input" id="te-email" type="email" value="${esc(currentAdmin?.email || '')}" placeholder="recipient@example.com">
            </div>
            <div class="adm-field">
              <label>Template to Test</label>
              <select class="adm-select" id="te-type">
                <option value="order_completed">Order Completed + License Key (license-delivery-confirmation)</option>
                <option value="welcome">Welcome / Registration Email (account-activation)</option>
              </select>
            </div>
            <div class="adm-field is-full" id="te-status" hidden style="padding:10px 14px;border-radius:10px;font-size:13px;"></div>
          </div>
        </section>

        <section class="adm-card">
          <div class="adm-card-head">
            <h2 class="adm-card-title">Discord Webhooks &amp; Alerts</h2>
            <button type="button" class="adm-btn adm-btn-sm adm-btn-ghost" id="btn-test-wh">Send Test Webhook →</button>
          </div>
          <div class="adm-form-grid">
            <div class="adm-field is-full">
              <label>Discord Webhook URL</label>
              <input class="adm-input" id="wh-url" name="discord_webhook_url" value="${esc(settings.discord_webhook_url || '')}" placeholder="https://discord.com/api/webhooks/...">
            </div>
            <div class="adm-field is-full" style="flex-direction:row;flex-wrap:wrap;gap:18px;">
              <label class="adm-check"><input type="checkbox" id="wh-order" ${ev.new_order !== false ? 'checked' : ''}> New Order Embeds</label>
              <label class="adm-check"><input type="checkbox" id="wh-stock" ${ev.low_stock !== false ? 'checked' : ''}> Low Key Stock Warnings (&lt;5 keys)</label>
              <label class="adm-check"><input type="checkbox" id="wh-status" ${ev.status_change !== false ? 'checked' : ''}> Software Status Changes</label>
            </div>
          </div>
        </section>

        <div style="display:flex;justify-content:flex-end;">
          <button type="submit" class="adm-btn adm-btn-primary">Save All Settings →</button>
        </div>
      </form>
    `;

    document.getElementById('btn-test-email').onclick = async () => {
      const btn = document.getElementById('btn-test-email');
      const email = document.getElementById('te-email').value.trim();
      const type = document.getElementById('te-type').value;
      const box = document.getElementById('te-status');
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return toast('Enter a valid email address first.', 'err');
      }
      btn.disabled = true;
      btn.textContent = 'Sending...';
      if (box) box.hidden = true;
      try {
        const res = await api('/api/admin/email/test', { method: 'POST', body: { email, type } });
        toast(`Test email sent to ${res.to} (${res.templateId})`);
        if (box) {
          box.hidden = false;
          box.style.background = 'rgba(52,211,153,.12)';
          box.style.border = '1px solid rgba(52,211,153,.35)';
          box.style.color = '#6ee7b7';
          box.textContent = `✓ Delivered via Resend (HTTP ${res.httpStatus}) to ${res.to} using template "${res.templateId}".`;
        }
      } catch (err) {
        toast(err.message, 'err');
        if (box) {
          box.hidden = false;
          box.style.background = 'rgba(239,68,68,.12)';
          box.style.border = '1px solid rgba(239,68,68,.35)';
          box.style.color = '#fca5a5';
          box.textContent = `✕ ${err.message}`;
        }
      } finally {
        btn.disabled = false;
        btn.textContent = 'Send Test Email →';
      }
    };

    document.getElementById('btn-test-wh').onclick = async () => {
      const url = document.getElementById('wh-url').value.trim();
      if (!url) return toast('Enter a Discord Webhook URL first.', 'err');
      try {
        await api('/api/admin/webhooks/test', { method: 'POST', body: { webhook_url: url } });
        toast('Test embed delivered to Discord!');
      } catch (err) { toast(err.message, 'err'); }
    };

    document.getElementById('settings-form').onsubmit = async (e) => {
      e.preventDefault();
      const f = e.target;
      const fd = new FormData(f);
      const payload = {
        store_name: fd.get('store_name'),
        logo_url: fd.get('logo_url'),
        favicon_url: fd.get('favicon_url'),
        discord_invite: fd.get('discord_invite'),
        announcement_text: fd.get('announcement_text'),
        announcement_link: fd.get('announcement_link'),
        announcement_enabled: f.querySelector('[name="announcement_enabled"]').checked,
        maintenance_mode: f.querySelector('[name="maintenance_mode"]').checked,
        discord_webhook_url: fd.get('discord_webhook_url'),
        webhook_events: {
          new_order: document.getElementById('wh-order').checked,
          low_stock: document.getElementById('wh-stock').checked,
          status_change: document.getElementById('wh-status').checked,
        },
        gateways: {
          card: {
            enabled: document.getElementById('gw-card-en').checked,
            public_key: document.getElementById('gw-card-pub').value.trim(),
            secret_key: document.getElementById('gw-card-sec').value.trim(),
          },
          crypto: {
            enabled: document.getElementById('gw-crypto-en').checked,
            api_key: document.getElementById('gw-crypto-key').value.trim(),
            webhook_secret: document.getElementById('gw-crypto-wh').value.trim(),
          },
          balance: { enabled: document.getElementById('gw-bal-en').checked },
        },
      };
      try {
        await api('/api/admin/settings', { method: 'PUT', body: payload });
        toast('Settings & encrypted gateways saved');
        loadSettings();
      } catch (err) { toast(err.message, 'err'); }
    };
  }

  // ---------------------------------------------------------------------------
  // 9. DEVELOPER API KEYS & BUILT-IN REST DOCS
  // ---------------------------------------------------------------------------
  async function loadApiKeys() {
    const { apiKeys } = await api('/api/admin/api-keys');
    const origin = window.location.origin;

    content.innerHTML = `
      <div class="adm-card">
        <div class="adm-toolbar" style="margin-bottom:16px;">
          <h2 class="adm-card-title">Store API Keys (${apiKeys.length})</h2>
          <div class="adm-filters">
            <input class="adm-input" id="ak-name" placeholder="Key label (e.g. FiveM Loader)" style="width:220px;">
            <button type="button" class="adm-btn adm-btn-primary" id="ak-create">+ Generate API Key</button>
          </div>
        </div>
        <div id="ak-reveal" hidden style="margin-bottom:16px;padding:14px 16px;border-radius:14px;background:rgba(52,211,153,.1);border:1px solid rgba(52,211,153,.35);"></div>
        <div class="adm-table-wrap">
          <table class="adm-table">
            <thead><tr><th>Name</th><th>Prefix</th><th>Status</th><th>Last Used</th><th>Created</th><th style="text-align:right;">Action</th></tr></thead>
            <tbody>
              ${apiKeys.length === 0
                ? `<tr><td colspan="6" style="text-align:center;color:var(--muted);">No API keys generated yet.</td></tr>`
                : apiKeys.map((k) => `
                  <tr>
                    <td><strong>${esc(k.name)}</strong></td>
                    <td><code>${esc(k.key_prefix)}</code></td>
                    <td>${k.is_active ? statusBadge('Active') : statusBadge('Revoked')}</td>
                    <td style="color:var(--muted);">${k.last_used_at ? fmtDate(k.last_used_at) : 'Never'}</td>
                    <td style="color:var(--muted);">${fmtDate(k.created_at)}</td>
                    <td style="text-align:right;">${k.is_active ? `<button type="button" class="adm-btn adm-btn-sm adm-btn-danger-ghost" data-rev-ak="${k.id}">Revoke</button>` : '—'}</td>
                  </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <div class="adm-card">
        <div class="adm-card-head"><h2 class="adm-card-title">REST API Documentation (External Loaders &amp; Apps)</h2></div>
        <p style="color:var(--muted);margin-top:0;">Pass your generated key via the <code>x-api-key</code> header. Keys are hashed with SHA-256 in Postgres and verified via <code>SECURITY DEFINER</code> RPCs.</p>

        <h3 style="font-size:14px;margin:16px 0 6px;">1. Verify License Key — <code>POST ${origin}/api/v1/verify-license</code></h3>
        <pre class="adm-pre">curl -X POST "${origin}/api/v1/verify-license" \\
  -H "Content-Type: application/json" \\
  -H "x-api-key: cs_live_YOUR_API_KEY" \\
  -d '{"license_key": "SLICK-XXXX-YYYY-ZZZZ"}'</pre>

        <h3 style="font-size:14px;margin:18px 0 6px;">2. Fetch Live Product Statuses — <code>GET ${origin}/api/v1/products/status</code></h3>
        <pre class="adm-pre">curl "${origin}/api/v1/products/status" \\
  -H "x-api-key: cs_live_YOUR_API_KEY"</pre>

        <h3 style="font-size:14px;margin:18px 0 6px;">3. C++ / Loader / JS Example</h3>
        <pre class="adm-pre">const res = await fetch('${origin}/api/v1/verify-license', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'x-api-key': 'cs_live_YOUR_API_KEY' },
  body: JSON.stringify({ license_key: userKey })
});
const { valid, product, tier, status } = await res.json();</pre>
      </div>
    `;

    document.getElementById('ak-create').onclick = async () => {
      const name = document.getElementById('ak-name').value.trim() || 'External Loader Key';
      try {
        const r = await api('/api/admin/api-keys', { method: 'POST', body: { name } });
        const rev = document.getElementById('ak-reveal');
        rev.hidden = false;
        rev.innerHTML = `<strong style="color:var(--green);">API Key created (copy now — shown only once):</strong><div style="display:flex;gap:10px;align-items:center;margin-top:8px;"><code>${esc(r.rawKey)}</code><button type="button" class="adm-btn adm-btn-sm adm-btn-primary" id="ak-cp">Copy</button></div>`;
        document.getElementById('ak-cp').onclick = () => { navigator.clipboard?.writeText(r.rawKey); toast('Copied API key'); };
        toast('API key generated');
        setTimeout(loadApiKeys, 6000);
      } catch (err) { toast(err.message, 'err'); }
    };

    content.querySelectorAll('[data-rev-ak]').forEach((b) => {
      b.onclick = async () => {
        if (!confirm('Revoke this API key immediately?')) return;
        try {
          await api(`/api/admin/api-keys/${b.dataset.revAk}`, { method: 'DELETE' });
          toast('API key revoked');
          loadApiKeys();
        } catch (err) { toast(err.message, 'err'); }
      };
    });
  }

  // ---------------------------------------------------------------------------
  // 10. AUDIT LOGS
  // ---------------------------------------------------------------------------
  async function loadAudit(q = '') {
    const { logs } = await api(`/api/admin/audit-logs${q ? '?q=' + encodeURIComponent(q) : ''}`);
    content.innerHTML = `
      <div class="adm-card">
        <div class="adm-toolbar" style="margin-bottom:16px;">
          <div class="adm-filters">
            <input class="adm-input adm-search" id="al-search" value="${esc(q)}" placeholder="Filter by action, admin, target...">
            <button type="button" class="adm-btn adm-btn-ghost" id="al-apply">Filter</button>
          </div>
          <span class="adm-badge">${logs.length} event(s)</span>
        </div>
        <div class="adm-table-wrap">
          <table class="adm-table">
            <thead><tr><th>Timestamp</th><th>Admin</th><th>Action</th><th>Target</th><th>Details</th><th>IP</th></tr></thead>
            <tbody>
              ${logs.length === 0
                ? `<tr><td colspan="6" style="text-align:center;color:var(--muted);">No audit logs yet.</td></tr>`
                : logs.map((l) => `
                  <tr>
                    <td style="color:var(--muted);white-space:nowrap;">${fmtDate(l.created_at)}</td>
                    <td>${esc(l.admin_email)}</td>
                    <td><code>${esc(l.action)}</code></td>
                    <td>${esc(l.target_type)} <span style="color:var(--muted);">${esc(l.target_id.slice(0, 12))}</span></td>
                    <td style="max-width:300px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--muted);" title="${esc(JSON.stringify(l.details))}">${esc(JSON.stringify(l.details))}</td>
                    <td><code>${esc(l.ip_address || '—')}</code></td>
                  </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
    document.getElementById('al-apply').onclick = () => loadAudit(document.getElementById('al-search').value.trim());
    document.getElementById('al-search').onkeydown = (e) => { if (e.key === 'Enter') loadAudit(e.target.value.trim()); };
  }

  // ---------------------------------------------------------------------------
  // 11. SUPPORT TICKETS DESK (/admin/tickets & /admin/tickets/:id)
  // ---------------------------------------------------------------------------
  let ticketPollTimer = null;
  const clearTicketPoll = () => { if (ticketPollTimer) { clearInterval(ticketPollTimer); ticketPollTimer = null; } };

  async function loadTickets(filters = {}) {
    clearTicketPoll();
    const qs = new URLSearchParams();
    if (filters.status) qs.set('status', filters.status);
    if (filters.priority) qs.set('priority', filters.priority);
    if (filters.q) qs.set('q', filters.q);
    const { tickets, counts } = await api(`/api/admin/tickets?${qs.toString()}`);

    const tkBadge = document.getElementById('nav-tickets-badge');
    if (tkBadge) {
      const activeCnt = (counts.open || 0) + (counts.waiting || 0) + (counts.answered || 0);
      tkBadge.textContent = String(activeCnt);
      tkBadge.hidden = !activeCnt;
    }

    content.innerHTML = `
      <div class="adm-kpi-grid" style="margin-bottom:18px;">
        <div class="adm-kpi is-accent">
          <div class="adm-kpi-head"><span class="adm-kpi-label">Open / Needs Reply</span><span class="adm-badge is-blue">${counts.unread || 0} unread</span></div>
          <div class="adm-kpi-val is-blue">${counts.open || 0}</div>
          <div class="adm-kpi-sub"><span>Waiting on support team</span></div>
        </div>
        <div class="adm-kpi">
          <div class="adm-kpi-head"><span class="adm-kpi-label">Answered</span></div>
          <div class="adm-kpi-val" style="color:var(--green);">${counts.answered || 0}</div>
          <div class="adm-kpi-sub"><span>Replied by staff</span></div>
        </div>
        <div class="adm-kpi">
          <div class="adm-kpi-head"><span class="adm-kpi-label">Waiting</span></div>
          <div class="adm-kpi-val" style="color:var(--amber);">${counts.waiting || 0}</div>
          <div class="adm-kpi-sub"><span>On hold / pending user</span></div>
        </div>
        <div class="adm-kpi">
          <div class="adm-kpi-head"><span class="adm-kpi-label">Closed / Total</span></div>
          <div class="adm-kpi-val">${counts.closed || 0} <span style="font-size:15px;color:var(--muted);font-weight:600;">/ ${counts.all || 0}</span></div>
          <div class="adm-kpi-sub"><span>Resolved tickets</span></div>
        </div>
      </div>

      <div class="adm-card">
        <div class="adm-toolbar" style="margin-bottom:16px;">
          <div class="adm-filters">
            <input class="adm-input adm-search" id="tkt-search" value="${esc(filters.q || '')}" placeholder="Search #TKT, subject, user, email, order...">
            <select class="adm-select" id="tkt-status" style="width:140px;">
              <option value="">All statuses</option>
              ${['Open', 'Answered', 'Waiting', 'Closed'].map((s) => `<option value="${s}" ${filters.status === s ? 'selected' : ''}>${s}</option>`).join('')}
            </select>
            <select class="adm-select" id="tkt-prio" style="width:130px;">
              <option value="">All priorities</option>
              ${['Urgent', 'High', 'Normal', 'Low'].map((p) => `<option value="${p}" ${filters.priority === p ? 'selected' : ''}>${p}</option>`).join('')}
            </select>
            <button type="button" class="adm-btn adm-btn-ghost" id="tkt-apply">Filter</button>
          </div>
          <span class="adm-badge">${tickets.length} ticket(s)</span>
        </div>

        <div class="adm-table-wrap">
          <table class="adm-table">
            <thead><tr><th>Ticket</th><th>Customer</th><th>Category</th><th>Priority</th><th>Status</th><th>Updated</th><th style="text-align:right;">Actions</th></tr></thead>
            <tbody>
              ${tickets.length === 0
                ? `<tr><td colspan="7" style="text-align:center;color:var(--muted);">No support tickets found.</td></tr>`
                : tickets.map((t) => {
                  const detailPath = `/admin/tickets/${t.id}`;
                  return `
                    <tr>
                      <td>
                        <div>
                          <a href="${detailPath}" class="adm-prod-link" data-nav-path="${detailPath}">
                            ${t.unread_by_staff && t.status !== 'Closed' ? '<span class="adm-unread-dot" title="Unread user reply"></span>' : ''}${esc(t.subject)}
                          </a>
                          <div style="font-size:11.5px;color:var(--muted);"><code>${esc(t.ticket_number)}</code> · ${t.message_count} msg(s)${t.order_id ? ` · Order #${esc(t.order_id)}` : ''}</div>
                        </div>
                      </td>
                      <td>
                        <strong>${esc(t.username || 'User')}</strong>
                        <div style="font-size:11.5px;color:var(--muted);">${esc(t.user_email)}</div>
                      </td>
                      <td><span class="adm-badge">${esc(t.category)}</span></td>
                      <td>${statusBadge(t.priority)}</td>
                      <td>${statusBadge(t.status)}</td>
                      <td style="color:var(--muted);white-space:nowrap;">${fmtDate(t.updated_at)}</td>
                      <td>
                        <div class="adm-actions">
                          <a href="${detailPath}" class="adm-btn adm-btn-sm adm-btn-primary" data-nav-path="${detailPath}">Open Desk</a>
                        </div>
                      </td>
                    </tr>`;
                }).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;

    const applyT = () => loadTickets({
      q: document.getElementById('tkt-search').value.trim(),
      status: document.getElementById('tkt-status').value,
      priority: document.getElementById('tkt-prio').value,
    });
    document.getElementById('tkt-apply').onclick = applyT;
    document.getElementById('tkt-status').onchange = applyT;
    document.getElementById('tkt-prio').onchange = applyT;
    document.getElementById('tkt-search').onkeydown = (e) => { if (e.key === 'Enter') applyT(); };
  }

  async function loadTicketDetail(ticketId) {
    clearTicketPoll();
    const data = await api(`/api/admin/tickets/${encodeURIComponent(ticketId)}`);
    const { ticket, customer } = data;
    let messages = data.messages || [];
    const prof = customer.profile || {};

    titleEl.textContent = `${ticket.ticket_number} · ${ticket.subject}`;
    subEl.textContent = `${prof.username || ticket.username} (${prof.email || ticket.user_email}) · ${ticket.category}`;
    document.title = `${ticket.ticket_number} — SlickCheats Admin`;

    const renderMessages = () => {
      const box = document.getElementById('adm-tkt-thread');
      const cntEl = document.getElementById('adm-tkt-msg-count');
      if (cntEl) cntEl.textContent = String(messages.length);
      if (!box) return;
      box.innerHTML = messages.length === 0
        ? `<div style="color:var(--muted);text-align:center;padding:24px;">No messages yet.</div>`
        : messages.map((m) => {
          const rawBody = String(m.body || '');
          if (rawBody.startsWith('[SYSTEM] ')) {
            const cleanText = rawBody.slice(9);
            const low = cleanText.toLowerCase();
            const tone = (low.includes('closed') || low.includes('resolved')) ? 'is-closed' : (low.includes('waiting') ? 'is-waiting' : '');
            const ico = tone === 'is-closed' ? '✓' : '●';
            return `<div class="adm-tkt-syslog ${tone}"><span>${ico}</span><span>${esc(cleanText)}</span><span style="opacity:.65;">· ${fmtDate(m.created_at)}</span></div>`;
          }
          const isStaff = m.sender_role === 'ADMIN' || m.sender_role === 'STAFF';
          const cls = m.is_internal ? 'is-internal' : (isStaff ? 'is-staff' : '');
          const badge = m.is_internal
            ? '<span class="adm-badge is-amber">Internal Staff Note</span>'
            : (isStaff ? `<span class="adm-badge is-blue">${esc(m.sender_role)}</span>` : '<span class="adm-badge">Customer</span>');
          return `<div class="adm-tkt-msg ${cls}"><div class="adm-tkt-msg-head"><div class="adm-tkt-msg-who"><span>${esc(m.sender_name || m.sender_email || 'User')}</span>${badge}</div><span style="color:var(--muted);">${fmtDate(m.created_at)}</span></div><div class="adm-tkt-msg-body">${esc(rawBody)}</div></div>`;
        }).join('');
      box.scrollTop = box.scrollHeight;
    };

    content.innerHTML = `
      <div class="adm-editor-bar">
        <div class="adm-editor-crumb">
          <a href="/admin/tickets" class="adm-btn adm-btn-sm adm-btn-ghost" data-nav-path="/admin/tickets">← All Tickets</a>
          <span class="adm-editor-crumb-sep">/</span>
          <code>${esc(ticket.ticket_number)}</code>
          <strong>${esc(ticket.subject)}</strong>
          <span id="tkt-status-badge">${statusBadge(ticket.status)}</span>
        </div>
        <div class="adm-actions">
          <select class="adm-select" id="td-status" style="width:130px;height:34px;">
            ${['Open', 'Answered', 'Waiting', 'Closed'].map((s) => `<option value="${s}" ${ticket.status === s ? 'selected' : ''}>${s}</option>`).join('')}
          </select>
          <select class="adm-select" id="td-prio" style="width:120px;height:34px;">
            ${['Low', 'Normal', 'High', 'Urgent'].map((p) => `<option value="${p}" ${ticket.priority === p ? 'selected' : ''}>${p}</option>`).join('')}
          </select>
          <button type="button" class="adm-btn adm-btn-sm adm-btn-danger-ghost" id="td-delete">Delete Ticket</button>
        </div>
      </div>

      <div class="adm-editor-layout">
        <!-- Left Column: Live Conversation & Reply Desk -->
        <div class="adm-editor-stack">
          <section class="adm-card">
            <div class="adm-card-head">
              <h2 class="adm-card-title">Conversation (<span id="adm-tkt-msg-count">${messages.length}</span>)</h2>
              <span style="font-size:12px;color:var(--muted);">Category: <strong>${esc(ticket.category)}</strong>${ticket.order_id ? ` · Order <code>#${esc(ticket.order_id)}</code>` : ''} · IP <code>${esc(ticket.ip_address || '—')}</code></span>
            </div>
            <div class="adm-tkt-thread" id="adm-tkt-thread"></div>
          </section>

          <section class="adm-card">
            <div class="adm-card-head">
              <h2 class="adm-card-title">Reply to Customer</h2>
              <div class="adm-actions">
                <button type="button" class="adm-btn adm-btn-sm adm-btn-ghost" data-canned="Hey! Can you share a screenshot of the error or your loader logs so we can sort this out right away?">Ask Logs</button>
                <button type="button" class="adm-btn adm-btn-sm adm-btn-ghost" data-canned="Your HWID has been reset — restart the loader as Administrator and paste your key again.">HWID Reset</button>
                <button type="button" class="adm-btn adm-btn-sm adm-btn-ghost" data-canned="Thanks for reaching out! Glad we got this resolved — feel free to open a new ticket anytime.">Resolved</button>
              </div>
            </div>
            <form id="td-reply-form" style="display:grid;gap:12px;">
              <textarea class="adm-textarea" id="td-reply-text" style="min-height:115px;" placeholder="Type your reply to ${esc(prof.username || ticket.username)}... (Ctrl+Enter to send)"></textarea>
              <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;">
                <div style="display:flex;align-items:center;gap:16px;flex-wrap:wrap;">
                  <label class="adm-check"><input type="checkbox" id="td-internal"> Internal staff note (hidden from customer)</label>
                  <label class="adm-check"><input type="checkbox" id="td-close-after"> Close ticket after reply</label>
                </div>
                <button type="submit" class="adm-btn adm-btn-primary" id="td-send-btn">Send Reply →</button>
              </div>
            </form>

            <!-- DeepSeek AI Professional Rewrite Helper -->
            <div style="margin-top:14px;padding-top:14px;border-top:1px solid var(--border);display:grid;gap:8px;">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
                <span style="font-size:12px;font-weight:700;color:var(--accent-hi);">DeepSeek AI Reply Polisher</span>
                <span style="font-size:11.5px;color:var(--muted);">Type rough notes → AI rewrites cleanly into the reply box above</span>
              </div>
              <div style="display:flex;gap:8px;flex-wrap:wrap;">
                <input class="adm-input" id="td-ai-input" style="flex:1;min-width:220px;" placeholder="e.g. sag ihm er soll defender aus machen und loader als admin starten..." />
                <select class="adm-select" id="td-ai-tone" style="width:140px;">
                  <option value="professional">Professional</option>
                  <option value="short">Short &amp; Direct</option>
                  <option value="friendly">Friendly</option>
                </select>
                <button type="button" class="adm-btn adm-btn-ghost" id="td-ai-btn" style="border-color:rgba(77,163,255,.38);color:var(--accent-hi);">Rewrite with AI ✨</button>
              </div>
            </div>
          </section>
        </div>

        <!-- Right Column: Full Customer 360° Inspector -->
        <div class="adm-editor-stack">
          <section class="adm-card">
            <div class="adm-card-head">
              <h2 class="adm-card-title">Customer Profile</h2>
              ${prof.is_banned ? statusBadge('Banned') : statusBadge(prof.role || 'USER')}
            </div>
            <div style="display:flex;align-items:center;gap:12px;margin-bottom:14px;">
              <div class="adm-me-av" style="width:42px;height:42px;font-size:17px;">${esc((prof.username || prof.email || 'U')[0].toUpperCase())}</div>
              <div style="min-width:0;">
                <strong style="display:block;font-size:15px;">${esc(prof.username || 'User')}</strong>
                <span style="font-size:12px;color:var(--muted);word-break:break-all;">${esc(prof.email || ticket.user_email)}</span>
              </div>
            </div>
            <div>
              <div class="adm-user-kv"><span>Balance</span><strong style="color:var(--accent-hi);">${fmtEur(prof.balance || 0)}</strong></div>
              <div class="adm-user-kv"><span>Total Spent</span><strong>${fmtEur(customer.totalSpent || 0)}</strong></div>
              <div class="adm-user-kv"><span>Orders</span><strong>${customer.orderCount || 0}</strong></div>
              <div class="adm-user-kv"><span>Owned Keys</span><strong>${(customer.ownedProducts || []).length}</strong></div>
              <div class="adm-user-kv"><span>Ticket IP</span><strong><code>${esc(ticket.ip_address || '—')}</code></strong></div>
              <div class="adm-user-kv"><span>Member Since</span><strong>${fmtDate(prof.created_at)}</strong></div>
              ${prof.is_banned && prof.ban_reason ? `<div class="adm-user-kv"><span>Ban Reason</span><strong style="color:var(--red);">${esc(prof.ban_reason)}</strong></div>` : ''}
            </div>
            <div class="adm-actions" style="margin-top:14px;justify-content:stretch;">
              <button type="button" class="adm-btn adm-btn-sm adm-btn-ghost" id="td-edit-bal" style="flex:1;">Edit Balance</button>
              <button type="button" class="adm-btn adm-btn-sm ${prof.is_banned ? 'adm-btn-ghost' : 'adm-btn-danger-ghost'}" id="td-toggle-ban" style="flex:1;">${prof.is_banned ? 'Unban User' : 'Ban User'}</button>
            </div>
          </section>

          <section class="adm-card">
            <div class="adm-card-head">
              <h2 class="adm-card-title">Recent Orders (${(customer.orders || []).length})</h2>
            </div>
            ${(customer.orders || []).length === 0
              ? `<p style="color:var(--muted);font-size:12.5px;margin:0;">No orders placed by this user.</p>`
              : `<div class="adm-mini-list">
                   ${customer.orders.slice(0, 8).map((o) => `
                     <div class="adm-mini-item">
                       <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                         <code>#${esc(o.id)}</code>
                         ${statusBadge(o.payment_status || 'Paid')}
                       </div>
                       <div style="display:flex;justify-content:space-between;color:var(--muted);margin-top:4px;">
                         <span>${esc(o.payment_method)} · ${fmtDate(o.created_at)}</span>
                         <strong style="color:var(--ink);">${fmtEur(o.total_eur)}</strong>
                       </div>
                     </div>`).join('')}
                 </div>`}
          </section>

          <section class="adm-card">
            <div class="adm-card-head">
              <h2 class="adm-card-title">Owned Products &amp; Keys (${(customer.ownedProducts || []).length})</h2>
            </div>
            ${(customer.ownedProducts || []).length === 0
              ? `<p style="color:var(--muted);font-size:12.5px;margin:0;">No active products or license keys.</p>`
              : `<div class="adm-mini-list">
                   ${customer.ownedProducts.slice(0, 12).map((p) => `
                     <div class="adm-mini-item">
                       <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                         <strong>${esc(p.product_title || p.product_name || 'Product')}</strong>
                         ${statusBadge(p.status || 'Active')}
                       </div>
                       <div style="color:var(--muted);margin:3px 0;">${esc(p.variant_label || '')}</div>
                       <code style="display:block;font-size:11px;word-break:break-all;cursor:pointer;" title="Click to copy" data-copy-key="${esc(p.license_key)}">${esc(p.license_key)}</code>
                     </div>`).join('')}
                 </div>`}
          </section>

          ${(customer.otherTickets || []).length > 0 ? `
            <section class="adm-card">
              <div class="adm-card-head"><h2 class="adm-card-title">Other Tickets (${customer.otherTickets.length})</h2></div>
              <div class="adm-mini-list">
                ${customer.otherTickets.map((ot) => `
                  <a href="/admin/tickets/${ot.id}" data-nav-path="/admin/tickets/${ot.id}" class="adm-mini-item" style="text-decoration:none;color:inherit;display:block;">
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                      <strong>${esc(ot.subject)}</strong>
                      ${statusBadge(ot.status)}
                    </div>
                    <div style="color:var(--muted);margin-top:3px;">${esc(ot.ticket_number)} · ${fmtDate(ot.updated_at)}</div>
                  </a>`).join('')}
              </div>
            </section>` : ''}
        </div>
      </div>
    `;

    renderMessages();

    // Canned response buttons
    content.querySelectorAll('[data-canned]').forEach((b) => {
      b.onclick = () => {
        const ta = document.getElementById('td-reply-text');
        ta.value = b.getAttribute('data-canned');
        ta.focus();
      };
    });

    // Click to copy user's license key
    content.querySelectorAll('[data-copy-key]').forEach((el) => {
      el.onclick = () => {
        navigator.clipboard?.writeText(el.getAttribute('data-copy-key'));
        toast('License key copied');
      };
    });

    // Status & Priority live update
    document.getElementById('td-status').onchange = async (e) => {
      try {
        const res = await api(`/api/admin/tickets/${ticketId}`, { method: 'PUT', body: { status: e.target.value } });
        document.getElementById('tkt-status-badge').innerHTML = statusBadge(e.target.value);
        if (res.systemMessage) {
          messages.push(res.systemMessage);
          renderMessages();
        }
        toast(`Status set to ${e.target.value}`);
      } catch (err) { toast(err.message, 'err'); }
    };
    document.getElementById('td-prio').onchange = async (e) => {
      try {
        await api(`/api/admin/tickets/${ticketId}`, { method: 'PUT', body: { priority: e.target.value } });
        toast(`Priority set to ${e.target.value}`);
      } catch (err) { toast(err.message, 'err'); }
    };
    document.getElementById('td-delete').onclick = async () => {
      if (!confirm(`Permanently delete ticket ${ticket.ticket_number}?`)) return;
      try {
        await api(`/api/admin/tickets/${ticketId}`, { method: 'DELETE' });
        toast('Ticket deleted');
        navigateTo('/admin/tickets');
      } catch (err) { toast(err.message, 'err'); }
    };

    // Quick balance edit & ban/unban directly from Ticket Customer 360° panel
    document.getElementById('td-edit-bal').onclick = async () => {
      const next = prompt(`Set EUR balance for ${prof.username || prof.email}:`, String(prof.balance ?? 0));
      if (next === null) return;
      const num = parseFloat(next);
      if (isNaN(num) || num < 0) return toast('Enter a valid non-negative number', 'err');
      try {
        await api(`/api/admin/users/${prof.id}`, { method: 'PUT', body: { balance: num } });
        toast(`Balance updated to €${num.toFixed(2)}`);
        loadTicketDetail(ticketId);
      } catch (err) { toast(err.message, 'err'); }
    };
    document.getElementById('td-toggle-ban').onclick = async () => {
      const nextBan = !prof.is_banned;
      let banReason = '';
      if (nextBan) {
        banReason = prompt(`Reason for banning ${prof.email}:`, 'Chargeback / Terms violation') ?? '';
      }
      try {
        await api(`/api/admin/users/${prof.id}`, { method: 'PUT', body: { is_banned: nextBan, ban_reason: banReason } });
        toast(nextBan ? 'User banned' : 'User unbanned');
        loadTicketDetail(ticketId);
      } catch (err) { toast(err.message, 'err'); }
    };

    // Reply form submit
    const replyForm = document.getElementById('td-reply-form');
    const replyTa = document.getElementById('td-reply-text');

    // DeepSeek AI Polisher handler
    const aiInput = document.getElementById('td-ai-input');
    const aiTone = document.getElementById('td-ai-tone');
    const aiBtn = document.getElementById('td-ai-btn');
    const runAiRewrite = async () => {
      const rough = aiInput.value.trim() || replyTa.value.trim();
      if (!rough) {
        toast('Type what you want to say first', 'err');
        aiInput.focus();
        return;
      }
      aiBtn.disabled = true;
      aiBtn.textContent = 'Rewriting...';
      try {
        const res = await api(`/api/admin/tickets/${ticketId}/ai-draft`, {
          method: 'POST',
          body: { roughText: rough, tone: aiTone.value },
        });
        if (res.draft) {
          replyTa.value = res.draft;
          replyTa.focus();
          toast('Rewritten by DeepSeek AI — review & send');
        }
      } catch (err) {
        toast(err.message, 'err');
      } finally {
        aiBtn.disabled = false;
        aiBtn.textContent = 'Rewrite with AI ✨';
      }
    };
    aiBtn.onclick = runAiRewrite;
    aiInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        runAiRewrite();
      }
    });
    replyTa.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        replyForm.requestSubmit();
      }
    });
    replyForm.onsubmit = async (e) => {
      e.preventDefault();
      const text = replyTa.value.trim();
      if (!text) return;
      const isInternal = document.getElementById('td-internal').checked;
      const closeAfter = document.getElementById('td-close-after').checked;
      const btn = document.getElementById('td-send-btn');
      btn.disabled = true;
      btn.textContent = 'Sending...';
      try {
        const res = await api(`/api/admin/tickets/${ticketId}/reply`, {
          method: 'POST',
          body: { message: text, is_internal: isInternal, close_after: closeAfter },
        });
        replyTa.value = '';
        document.getElementById('td-internal').checked = false;
        document.getElementById('td-close-after').checked = false;
        if (res.message) messages.push(res.message);
        if (res.systemMessage) messages.push(res.systemMessage);
        renderMessages();
        if (!isInternal) {
          const nextSt = closeAfter ? 'Closed' : 'Answered';
          document.getElementById('td-status').value = nextSt;
          document.getElementById('tkt-status-badge').innerHTML = statusBadge(nextSt);
        }
        toast(isInternal ? 'Internal staff note added' : 'Reply sent to customer');
      } catch (err) {
        toast(err.message, 'err');
      } finally {
        btn.disabled = false;
        btn.textContent = 'Send Reply →';
      }
    };

    // Live-poll new customer messages every 6 seconds while viewing this ticket
    ticketPollTimer = setInterval(async () => {
      if (parseAdminRoute().ticketId !== ticketId) return clearTicketPoll();
      try {
        const fresh = await api(`/api/admin/tickets/${encodeURIComponent(ticketId)}`);
        if ((fresh.messages || []).length !== messages.length) {
          messages = fresh.messages || [];
          renderMessages();
        }
      } catch {}
    }, 6000);
  }

  // ---------------------------------------------------------------------------
  // 11.5. CUSTOMER REVIEWS & FEEDBACK (Supabase synced: edit 1-5★, reply, delete)
  // ---------------------------------------------------------------------------
  function renderAdminStars(n) {
    const k = Math.min(5, Math.max(1, Number(n) || 5));
    return `<span style="color:#facc15;letter-spacing:1px;font-size:14px;" title="${k}/5">${'★'.repeat(k)}<span style="color:rgba(148,163,184,0.28);">${'★'.repeat(5 - k)}</span></span>`;
  }

  async function loadReviews(filters = {}) {
    const qs = new URLSearchParams();
    if (filters.q) qs.set('q', filters.q);
    if (filters.rating) qs.set('rating', filters.rating);
    if (filters.status) qs.set('status', filters.status);
    const data = await api(`/api/admin/reviews${qs.toString() ? `?${qs}` : ''}`);
    const list = data.reviews || [];
    const st = data.stats || { total: 0, published: 0, hidden: 0, replied: 0, avgRating: 5.0 };

    content.innerHTML = `
      <div class="adm-kpi-grid" style="margin-bottom:18px;">
        <div class="adm-kpi"><span>Buyer Feedbacks</span><strong>${st.total}</strong><small>${st.published} published · ${st.hidden} hidden</small></div>
        <div class="adm-kpi"><span>Average Rating</span><strong>${Number(st.avgRating || 5).toFixed(1)} ★</strong><small>Synced live to storefront</small></div>
        <div class="adm-kpi"><span>Admin Replies</span><strong>${st.replied}</strong><small>${Math.max(0, st.total - st.replied)} awaiting reply</small></div>
      </div>

      <div class="adm-toolbar">
        <div style="display:flex;gap:8px;flex-wrap:wrap;flex:1;">
          <input class="adm-input" id="rev-q" placeholder="Search buyer, order ID, product, comment..." value="${esc(filters.q || '')}" style="max-width:300px;" />
          <select class="adm-select" id="rev-rating" style="width:140px;">
            <option value="">All Ratings</option>
            ${[5, 4, 3, 2, 1].map((n) => `<option value="${n}" ${String(filters.rating || '') === String(n) ? 'selected' : ''}>${n} Star${n > 1 ? 's' : ''}</option>`).join('')}
          </select>
          <select class="adm-select" id="rev-status" style="width:150px;">
            <option value="">All Statuses</option>
            <option value="published" ${filters.status === 'published' ? 'selected' : ''}>Published</option>
            <option value="hidden" ${filters.status === 'hidden' ? 'selected' : ''}>Hidden</option>
            <option value="replied" ${filters.status === 'replied' ? 'selected' : ''}>Replied</option>
            <option value="unreplied" ${filters.status === 'unreplied' ? 'selected' : ''}>No Reply Yet</option>
          </select>
          <button type="button" class="adm-btn adm-btn-ghost" id="rev-filter-btn">Filter</button>
        </div>
        <button type="button" class="adm-btn adm-btn-primary" id="rev-add-btn">+ Add Feedback</button>
      </div>

      <div class="adm-card" style="padding:0;overflow:hidden;">
        ${list.length === 0 ? `<div class="adm-empty" style="padding:36px 20px;">No customer feedbacks found yet. Verified buyers can leave 1–5 star feedback right after checkout on their paid invoice page.</div>` : `
        <div class="adm-table-wrap">
          <table class="adm-table">
            <thead>
              <tr>
                <th>Buyer / Order</th>
                <th>Rating</th>
                <th>Feedback &amp; Admin Reply</th>
                <th>Status</th>
                <th>Date</th>
                <th style="text-align:right;">Actions</th>
              </tr>
            </thead>
            <tbody>
              ${list.map((r) => `
                <tr>
                  <td style="min-width:165px;">
                    <div style="font-weight:600;color:#fff;">${esc(r.author)}</div>
                    ${r.email ? `<div style="font-size:12px;color:var(--muted);">${esc(r.email)}</div>` : ''}
                    ${r.orderId ? `<div style="font-size:11.5px;font-family:var(--mono);color:#93c5fd;margin-top:2px;">#${esc(r.orderId)}</div>` : '<div style="font-size:11.5px;color:var(--muted);">Manual entry</div>'}
                    ${r.productName ? `<div style="font-size:11.5px;color:#cbd5e1;margin-top:2px;">${esc(r.productName)}</div>` : ''}
                  </td>
                  <td style="white-space:nowrap;">${renderAdminStars(r.rating)}<div style="font-size:11.5px;color:var(--muted);margin-top:2px;">${r.rating} / 5</div></td>
                  <td style="max-width:420px;">
                    <div style="color:#f4f5f8;font-size:13.5px;line-height:1.5;white-space:pre-line;word-break:break-word;">${esc(r.quote)}</div>
                    ${r.adminReply ? `
                      <div style="margin-top:8px;padding:8px 10px;border-radius:8px;background:rgba(59,130,246,0.12);border:1px solid rgba(96,165,250,0.28);">
                        <div style="font-size:11px;font-weight:700;color:#93c5fd;margin-bottom:2px;">Reply (${esc(r.adminRepliedBy || 'SlickCheats Team')})</div>
                        <div style="font-size:12.5px;color:#dbeafe;white-space:pre-line;word-break:break-word;">${esc(r.adminReply)}</div>
                      </div>` : ''}
                  </td>
                  <td>${r.isPublished ? statusBadge('Active') : statusBadge('Pending')}</td>
                  <td style="white-space:nowrap;font-size:12.5px;color:var(--muted);">${esc(fmtDate(r.createdAt))}</td>
                  <td style="text-align:right;white-space:nowrap;">
                    <button type="button" class="adm-btn adm-btn-sm adm-btn-primary" data-rev-reply="${esc(r.id)}">${r.adminReply ? 'Edit Reply' : 'Reply'}</button>
                    <button type="button" class="adm-btn adm-btn-sm adm-btn-ghost" data-rev-edit="${esc(r.id)}">Edit</button>
                    <button type="button" class="adm-btn adm-btn-sm adm-btn-danger-ghost" data-rev-del="${esc(r.id)}">Delete</button>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>`}
      </div>
    `;

    const byId = new Map(list.map((r) => [r.id, r]));
    const applyFilter = () => loadReviews({
      q: document.getElementById('rev-q')?.value.trim() || '',
      rating: document.getElementById('rev-rating')?.value || '',
      status: document.getElementById('rev-status')?.value || '',
    });

    document.getElementById('rev-filter-btn')?.addEventListener('click', applyFilter);
    document.getElementById('rev-q')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') applyFilter(); });
    document.getElementById('rev-rating')?.addEventListener('change', applyFilter);
    document.getElementById('rev-status')?.addEventListener('change', applyFilter);
    document.getElementById('rev-add-btn')?.addEventListener('click', () => openReviewEditorModal(null, filters));

    content.querySelectorAll('[data-rev-reply]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const rev = byId.get(btn.getAttribute('data-rev-reply'));
        if (rev) openReviewReplyModal(rev, filters);
      });
    });
    content.querySelectorAll('[data-rev-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const rev = byId.get(btn.getAttribute('data-rev-edit'));
        if (rev) openReviewEditorModal(rev, filters);
      });
    });
    content.querySelectorAll('[data-rev-del]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const rev = byId.get(btn.getAttribute('data-rev-del'));
        if (!rev) return;
        if (!window.confirm(`Permanently delete feedback from "${rev.author}"?`)) return;
        try {
          await api(`/api/admin/reviews/${encodeURIComponent(rev.id)}`, { method: 'DELETE' });
          toast('Feedback deleted.');
          await loadReviews(filters);
        } catch (err) {
          toast(err.message, 'err');
        }
      });
    });
  }

  function openReviewReplyModal(rev, filters) {
    openModal(
      `Reply to ${rev.author}`,
      `
      <div style="padding:12px;border-radius:10px;background:rgba(255,255,255,0.03);border:1px solid var(--border);margin-bottom:14px;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
          <strong>${esc(rev.author)}</strong>
          ${renderAdminStars(rev.rating)}
        </div>
        <div style="font-size:13.5px;color:#cbd5e1;white-space:pre-line;">${esc(rev.quote)}</div>
      </div>
      <div class="adm-field">
        <label for="m-rev-reply">Official SlickCheats Reply (leave empty to remove reply)</label>
        <textarea id="m-rev-reply" class="adm-textarea" rows="4" maxlength="600" placeholder="Thanks for your feedback! Glad everything worked smoothly...">${esc(rev.adminReply || '')}</textarea>
      </div>
      `,
      `
      <button type="button" class="adm-btn adm-btn-ghost" id="m-rev-cancel">Cancel</button>
      <button type="button" class="adm-btn adm-btn-primary" id="m-rev-save-reply">Save Reply</button>
      `
    );
    document.getElementById('m-rev-cancel')?.addEventListener('click', closeModal);
    document.getElementById('m-rev-save-reply')?.addEventListener('click', async () => {
      const replyText = document.getElementById('m-rev-reply')?.value || '';
      try {
        await api(`/api/admin/reviews/${encodeURIComponent(rev.id)}`, {
          method: 'PATCH',
          body: { admin_reply: replyText },
        });
        closeModal();
        toast(replyText.trim() ? 'Reply published.' : 'Reply cleared.');
        await loadReviews(filters);
      } catch (err) {
        toast(err.message, 'err');
      }
    });
  }

  function openReviewEditorModal(rev, filters) {
    const isNew = !rev;
    openModal(
      isNew ? 'Add Customer Feedback' : `Edit Feedback — ${rev.author}`,
      `
      <div class="adm-form-grid">
        <div class="adm-field">
          <label for="m-rev-author">Author Name</label>
          <input id="m-rev-author" class="adm-input" maxlength="32" value="${esc(rev ? rev.author : '')}" placeholder="e.g. kris.v" />
        </div>
        <div class="adm-field">
          <label for="m-rev-rating">Star Rating (1–5)</label>
          <select id="m-rev-rating" class="adm-select">
            ${[5, 4, 3, 2, 1].map((n) => `<option value="${n}" ${(rev ? rev.rating : 5) === n ? 'selected' : ''}>${'★'.repeat(n)} (${n} / 5)</option>`).join('')}
          </select>
        </div>
        <div class="adm-field" style="grid-column:1 / -1;">
          <label for="m-rev-prod">Product Name (optional)</label>
          <input id="m-rev-prod" class="adm-input" maxlength="120" value="${esc(rev ? (rev.productName || '') : '')}" placeholder="e.g. Fortnite External" />
        </div>
        <div class="adm-field" style="grid-column:1 / -1;">
          <label for="m-rev-quote">Feedback Comment</label>
          <textarea id="m-rev-quote" class="adm-textarea" rows="3" maxlength="600" placeholder="Customer feedback text...">${esc(rev ? rev.quote : '')}</textarea>
        </div>
        <div class="adm-field" style="grid-column:1 / -1;">
          <label for="m-rev-reply-edit">Admin Reply (optional)</label>
          <textarea id="m-rev-reply-edit" class="adm-textarea" rows="2" maxlength="600" placeholder="Optional reply from SlickCheats Team...">${esc(rev ? (rev.adminReply || '') : '')}</textarea>
        </div>
        <div class="adm-field" style="grid-column:1 / -1;">
          <label style="display:flex;align-items:center;gap:8px;cursor:pointer;">
            <input type="checkbox" id="m-rev-pub" ${!rev || rev.isPublished ? 'checked' : ''} />
            <span>Published on storefront (/reviews/ &amp; homepage)</span>
          </label>
        </div>
      </div>
      `,
      `
      <button type="button" class="adm-btn adm-btn-ghost" id="m-rev-ed-cancel">Cancel</button>
      <button type="button" class="adm-btn adm-btn-primary" id="m-rev-ed-save">${isNew ? 'Create Feedback' : 'Save Changes'}</button>
      `
    );
    document.getElementById('m-rev-ed-cancel')?.addEventListener('click', closeModal);
    document.getElementById('m-rev-ed-save')?.addEventListener('click', async () => {
      const payload = {
        author: document.getElementById('m-rev-author')?.value.trim() || '',
        rating: Number(document.getElementById('m-rev-rating')?.value || 5),
        product_name: document.getElementById('m-rev-prod')?.value.trim() || '',
        quote: document.getElementById('m-rev-quote')?.value.trim() || '',
        admin_reply: document.getElementById('m-rev-reply-edit')?.value || '',
        is_published: Boolean(document.getElementById('m-rev-pub')?.checked),
      };
      try {
        if (isNew) {
          await api('/api/admin/reviews', { method: 'POST', body: payload });
          toast('Feedback added.');
        } else {
          await api(`/api/admin/reviews/${encodeURIComponent(rev.id)}`, { method: 'PATCH', body: payload });
          toast('Feedback updated.');
        }
        closeModal();
        await loadReviews(filters);
      } catch (err) {
        toast(err.message, 'err');
      }
    });
  }

  // ---------------------------------------------------------------------------
  // PATH-BASED ROUTER (/admin/products, /admin/products/new, /admin/products/:id/edit, /admin/tickets/:id, etc.)
  // ---------------------------------------------------------------------------
  function sectionToPath(sec) {
    if (!sec || sec === 'overview') return '/admin/';
    return `/admin/${sec}`;
  }

  function parseAdminRoute(pathname = window.location.pathname, search = window.location.search) {
    const clean = pathname.replace(/\/+$/, '') || '/admin';
    const qs = new URLSearchParams(search || '');
    if (clean === '/admin' || clean === '/admin/overview') {
      return { section: 'overview', mode: 'list', qs };
    }
    if (clean === '/admin/products/new') {
      return { section: 'products', mode: 'new', qs };
    }
    const prodEdit = clean.match(/^\/admin\/products\/([a-f0-9-]+)(?:\/edit)?$/i);
    if (prodEdit) {
      return { section: 'products', mode: 'edit', productId: prodEdit[1], qs };
    }
    const tktDetail = clean.match(/^\/admin\/tickets\/([a-f0-9-]+)$/i);
    if (tktDetail) {
      return { section: 'tickets', mode: 'detail', ticketId: tktDetail[1], qs };
    }
    const secMatch = clean.match(/^\/admin\/([a-z0-9-]+)$/i);
    if (secMatch && SECTIONS[secMatch[1]]) {
      return { section: secMatch[1], mode: 'list', qs };
    }
    return { section: 'overview', mode: 'list', qs };
  }

  async function renderCurrentRoute() {
    clearTicketPoll();
    const route = parseAdminRoute();
    currentSection = route.section;
    titleEl.textContent = SECTIONS[currentSection].title;
    subEl.textContent = SECTIONS[currentSection].sub;
    document.title = `${SECTIONS[currentSection].title} — SlickCheats Admin`;

    document.querySelectorAll('#adm-nav .adm-nav-item').forEach((b) => {
      b.classList.toggle('is-active', b.getAttribute('data-section') === currentSection);
    });
    shell.classList.remove('is-mobile-open');
    closeModal();
    content.innerHTML = '<div class="adm-loading">Loading...</div>';

    // Keep sidebar admin identity hydrated even when deep-linking directly to /admin/products
    if (!currentAdmin) {
      fetch('/api/auth/me', { credentials: 'same-origin' })
        .then((r) => r.ok ? r.json() : null)
        .then((d) => {
          if (d?.user) {
            currentAdmin = d.user;
            document.getElementById('adm-me-name').textContent = d.user.username || d.user.email;
            document.getElementById('adm-me-role').textContent = d.user.role || 'ADMIN';
            document.getElementById('adm-me-av').textContent = (d.user.username || d.user.email || 'A')[0].toUpperCase();
          }
        })
        .catch(() => {});
    }

    try {
      if (currentSection === 'overview') await loadOverview();
      else if (currentSection === 'categories') await loadCategories();
      else if (currentSection === 'products') {
        if (route.mode === 'new') await loadProductEditor(null);
        else if (route.mode === 'edit') await loadProductEditor(route.productId);
        else await loadProducts();
      } else if (currentSection === 'keys') {
        const initFilters = {};
        if (route.qs.get('product_id')) initFilters.product_id = route.qs.get('product_id');
        if (route.qs.get('status')) initFilters.status = route.qs.get('status');
        if (route.qs.get('q')) initFilters.q = route.qs.get('q');
        await loadKeys(initFilters);
      } else if (currentSection === 'orders') await loadOrders();
      else if (currentSection === 'users') await loadUsers();
      else if (currentSection === 'coupons') await loadCoupons();
      else if (currentSection === 'tickets') {
        if (route.mode === 'detail' && route.ticketId) await loadTicketDetail(route.ticketId);
        else await loadTickets();
      } else if (currentSection === 'reviews') await loadReviews();
      else if (currentSection === 'settings') await loadSettings();
      else if (currentSection === 'api') await loadApiKeys();
      else if (currentSection === 'audit') await loadAudit();
    } catch (err) {
      content.innerHTML = `<div class="adm-card"><strong style="color:var(--red);">Error:</strong> ${esc(err.message)}<p style="color:var(--muted);margin-top:8px;">Make sure <code>supabase/admin_schema.sql</code> has been executed in your Supabase SQL Editor.</p></div>`;
    }
  }

  function navigateTo(target, { replace = false } = {}) {
    const dest = target.startsWith('/admin') ? target : sectionToPath(target);
    const currentFull = window.location.pathname + window.location.search;
    if (dest !== currentFull) {
      if (replace) window.history.replaceState({}, '', dest);
      else window.history.pushState({}, '', dest);
    }
    return renderCurrentRoute();
  }

  // Backward-compatible alias used by dashboard jump buttons
  const navigate = (sec) => navigateTo(sec);

  // Intercept sidebar links & any internal [data-nav-path] link (keeps Ctrl/Cmd/middle-click native)
  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const navLink = e.target.closest('#adm-nav a.adm-nav-item, a[data-nav-path]');
    if (!navLink) return;
    const dest = navLink.getAttribute('data-nav-path') || navLink.getAttribute('href');
    if (dest && dest.startsWith('/admin')) {
      e.preventDefault();
      navigateTo(dest);
    }
  });

  window.addEventListener('popstate', () => renderCurrentRoute());

  // Ctrl+S / Cmd+S quick save when on the full-page product editor
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      const saveBtn = document.getElementById('pe-save');
      if (saveBtn) {
        e.preventDefault();
        saveBtn.click();
      }
    }
  });

  document.getElementById('adm-collapse-btn').onclick = () => shell.classList.toggle('is-collapsed');
  document.getElementById('adm-mobile-menu').onclick = () => shell.classList.toggle('is-mobile-open');
  document.getElementById('adm-backdrop').onclick = () => shell.classList.remove('is-mobile-open');
  document.getElementById('adm-refresh-btn').onclick = () => renderCurrentRoute();
  document.getElementById('adm-signout-btn').onclick = async () => {
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' });
    window.location.href = '/';
  };
  document.getElementById('adm-seed-btn').onclick = async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    btn.textContent = 'Importing...';
    try {
      const r = await api('/api/admin/seed-catalog', { method: 'POST' });
      toast(`Imported ${r.catsCreated} categories, ${r.prodsCreated} products, ${r.tiersCreated} tiers`);
      seedBanner.hidden = true;
      renderCurrentRoute();
    } catch (err) {
      toast(err.message, 'err');
      btn.disabled = false;
      btn.textContent = 'Import 63 Products →';
    }
  };

  renderCurrentRoute();
})();
