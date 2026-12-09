'use strict';

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderAffiliateAdminHtml({ authenticated, origin }) {
  const safeOrigin = esc(origin || 'https://www.slickcheats.com');
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8"/>
  <meta name="viewport" content="width=device-width,initial-scale=1"/>
  <meta name="robots" content="noindex,nofollow"/>
  <title>Affiliate Admin — SlickCheats</title>
  <link rel="preconnect" href="https://fonts.googleapis.com"/>
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin/>
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@600;700&display=swap" rel="stylesheet"/>
  <style>
    :root {
      --bg: #05070c;
      --card: rgba(15, 22, 38, 0.72);
      --border: rgba(255, 255, 255, 0.08);
      --border-hi: rgba(59, 130, 246, 0.36);
      --text: #f3f6fc;
      --text-2: #9aa7bd;
      --text-3: #64748b;
      --accent: #3b82f6;
      --accent-hi: #60a5fa;
      --ok: #34d399;
      --warn: #fbbf24;
      --danger: #f87171;
      --ease: cubic-bezier(0.16, 1, 0.3, 1);
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      background:
        radial-gradient(900px 500px at 15% -10%, rgba(59,130,246,0.14), transparent 60%),
        radial-gradient(700px 420px at 88% 0%, rgba(56,189,248,0.08), transparent 55%),
        var(--bg);
      color: var(--text);
      font-family: 'Inter', system-ui, -apple-system, sans-serif;
      -webkit-font-smoothing: antialiased;
    }
    .wrap { max-width: 1280px; margin: 0 auto; padding: 28px 22px 72px; }
    .topbar {
      display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap;
      padding: 14px 20px; border-radius: 16px; margin-bottom: 26px;
      background: rgba(10, 15, 28, 0.78); border: 1px solid var(--border); backdrop-filter: blur(18px);
    }
    .brand { display: flex; align-items: center; gap: 12px; }
    .brand img { width: 32px; height: 32px; display: block; }
    .brand h1 { margin: 0; font-family: 'Plus Jakarta Sans', sans-serif; font-size: 18px; font-weight: 700; letter-spacing: -0.02em; }
    .brand small { display: block; font-size: 12px; color: var(--text-3); }
    .top-actions { display: flex; align-items: center; gap: 10px; }
    .btn {
      display: inline-flex; align-items: center; justify-content: center; gap: 8px;
      height: 38px; padding: 0 16px; border-radius: 10px; font-size: 13.5px; font-weight: 600;
      cursor: pointer; border: 1px solid var(--border); background: rgba(255,255,255,0.04); color: var(--text);
      text-decoration: none; transition: all 0.2s var(--ease);
    }
    .btn:hover { background: rgba(255,255,255,0.09); border-color: rgba(255,255,255,0.16); }
    .btn:active { transform: scale(0.98); }
    .btn-primary {
      background: linear-gradient(180deg, #4f8ff8 0%, #2563eb 100%);
      border-color: rgba(147,197,253,0.4); color: #fff;
      box-shadow: 0 8px 24px -10px rgba(59,130,246,0.65);
    }
    .btn-primary:hover { filter: brightness(1.08); }
    .btn-sm { height: 30px; padding: 0 10px; font-size: 12px; border-radius: 8px; }
    .btn-danger { color: #fca5a5; border-color: rgba(248,113,113,0.25); background: rgba(248,113,113,0.08); }
    .btn-danger:hover { background: rgba(248,113,113,0.18); border-color: rgba(248,113,113,0.45); }

    .card {
      background: var(--card); border: 1px solid var(--border); border-radius: 18px;
      padding: 22px 24px; backdrop-filter: blur(18px);
    }
    .card-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 18px; flex-wrap: wrap; }
    .card-head h2 { margin: 0; font-family: 'Plus Jakarta Sans', sans-serif; font-size: 17px; font-weight: 700; letter-spacing: -0.02em; }
    .card-head span { font-size: 12.5px; color: var(--text-3); }

    /* Login Box */
    .login-shell { min-height: 100vh; display: grid; place-items: center; padding: 24px; }
    .login-card { width: 100%; max-width: 410px; padding: 32px; }
    .login-card h1 { margin: 14px 0 6px; font-family: 'Plus Jakarta Sans', sans-serif; font-size: 24px; letter-spacing: -0.03em; }
    .login-card p { margin: 0 0 22px; color: var(--text-2); font-size: 13.5px; }

    /* KPIs */
    .kpis { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 14px; margin-bottom: 22px; }
    .kpi { padding: 18px 20px; border-radius: 16px; background: var(--card); border: 1px solid var(--border); }
    .kpi-lbl { font-size: 12px; color: var(--text-3); text-transform: uppercase; letter-spacing: 0.05em; font-weight: 600; }
    .kpi-val { margin-top: 8px; font-family: 'Plus Jakarta Sans', sans-serif; font-size: 26px; font-weight: 700; letter-spacing: -0.03em; font-variant-numeric: tabular-nums; }
    .kpi-sub { margin-top: 4px; font-size: 12px; color: var(--text-2); }

    /* Form Grid */
    .form-grid { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 12px; align-items: end; }
    .field { display: flex; flex-direction: column; gap: 6px; }
    .field label { font-size: 12px; font-weight: 600; color: var(--text-2); }
    .input, .select {
      width: 100%; height: 40px; padding: 0 12px; border-radius: 10px;
      background: rgba(5, 8, 16, 0.85); border: 1px solid rgba(255,255,255,0.1);
      color: var(--text); font-size: 13.5px; outline: none; transition: border-color 0.2s ease;
    }
    .input:focus, .select:focus { border-color: var(--accent); }
    .preview-bar {
      margin-top: 14px; padding: 11px 14px; border-radius: 10px;
      background: rgba(59,130,246,0.08); border: 1px solid rgba(59,130,246,0.22);
      display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;
      font-size: 13px; color: #bfdbfe;
    }
    .preview-bar code { font-family: ui-monospace, SFMono-Regular, monospace; color: #fff; font-weight: 600; }
    .msg { margin-top: 10px; font-size: 13px; min-height: 18px; }
    .msg.err { color: var(--danger); }
    .msg.ok { color: var(--ok); }

    /* Tables */
    .table-wrap { overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; font-size: 13.5px; }
    th {
      text-align: left; font-size: 11.5px; text-transform: uppercase; letter-spacing: 0.06em;
      color: var(--text-3); padding: 10px 12px; border-bottom: 1px solid var(--border); white-space: nowrap;
    }
    td { padding: 14px 12px; border-bottom: 1px solid rgba(255,255,255,0.05); vertical-align: top; }
    tr:last-child td { border-bottom: 0; }
    .pill {
      display: inline-flex; align-items: center; gap: 5px; padding: 3px 9px; border-radius: 999px;
      font-size: 11.5px; font-weight: 600; white-space: nowrap;
    }
    .pill-ok { background: rgba(52,211,153,0.12); color: #6ee7b7; border: 1px solid rgba(52,211,153,0.28); }
    .pill-warn { background: rgba(251,191,36,0.12); color: #fcd34d; border: 1px solid rgba(251,191,36,0.28); }
    .pill-blue { background: rgba(59,130,246,0.14); color: #93c5fd; border: 1px solid rgba(59,130,246,0.28); }
    .prod-tags { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 4px; }
    .prod-tag {
      font-size: 11.5px; padding: 3px 8px; border-radius: 6px;
      background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.09); color: #dbe7fb;
    }
    .link-box { display: flex; align-items: center; gap: 6px; margin-top: 4px; }
    .link-box code {
      font-size: 12px; color: #93c5fd; background: rgba(59,130,246,0.08);
      border: 1px solid rgba(59,130,246,0.2); padding: 4px 8px; border-radius: 6px; white-space: nowrap;
    }
    .split { display: grid; grid-template-columns: 1fr 1.6fr; gap: 18px; margin-top: 22px; }
    .empty { padding: 30px; text-align: center; color: var(--text-3); font-size: 13.5px; }

    @media (max-width: 1024px) {
      .kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .form-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .split { grid-template-columns: 1fr; }
    }
    @media (max-width: 600px) {
      .kpis, .form-grid { grid-template-columns: 1fr; }
    }
  </style>
</head>
<body>
${authenticated ? `
  <div class="wrap">
    <header class="topbar">
      <div class="brand">
        <img src="/assets/slick-logo.svg" alt="SlickCheats"/>
        <div>
          <h1>SlickCheats Affiliate Admin</h1>
          <small>30-Day Cookie Attribution · Verified Human Clicks · Live Sales &amp; Product Tracking</small>
        </div>
      </div>
      <div class="top-actions">
        <button type="button" class="btn" id="btn-refresh">↻ Refresh</button>
        <a href="/" class="btn">Storefront ↗</a>
        <button type="button" class="btn btn-danger" id="btn-logout">Sign out</button>
      </div>
    </header>

    <section class="kpis" id="kpi-grid">
      <div class="kpi"><div class="kpi-lbl">Total Clicks</div><div class="kpi-val" id="k-clicks">0</div><div class="kpi-sub">All non-bot visits</div></div>
      <div class="kpi"><div class="kpi-lbl">Verified Clicks</div><div class="kpi-val" style="color:var(--ok);" id="k-verified">0</div><div class="kpi-sub" id="k-ver-rate">0% verified humans</div></div>
      <div class="kpi"><div class="kpi-lbl">Paid Sales</div><div class="kpi-val" style="color:var(--accent-hi);" id="k-sales">0</div><div class="kpi-sub" id="k-conv-rate">0% conversion rate</div></div>
      <div class="kpi"><div class="kpi-lbl">Affiliate Revenue</div><div class="kpi-val" id="k-rev">€0.00</div><div class="kpi-sub">Confirmed paid orders</div></div>
      <div class="kpi"><div class="kpi-lbl">Commission Owed</div><div class="kpi-val" style="color:var(--warn);" id="k-comm">€0.00</div><div class="kpi-sub">Based on paid sales</div></div>
    </section>

    <section class="card" style="margin-bottom:22px;">
      <div class="card-head">
        <h2>Create Affiliate Link</h2>
        <span>Choose "Entire Store" or redirect straight to a specific product page</span>
      </div>
      <form id="create-form">
        <div class="form-grid">
          <div class="field">
            <label for="f-code">Affiliate Code *</label>
            <input class="input" id="f-code" placeholder="e.g. shady" required maxlength="32" autocomplete="off"/>
          </div>
          <div class="field">
            <label for="f-label">Partner Name / Discord</label>
            <input class="input" id="f-label" placeholder="e.g. Shady (YouTube)" maxlength="80"/>
          </div>
          <div class="field">
            <label for="f-target">Landing Page / Product</label>
            <select class="select" id="f-target">
              <option value="/">Entire Store (Homepage /)</option>
              <option value="/store/">Full Catalog (/store/)</option>
            </select>
          </div>
          <div class="field">
            <label for="f-pct">Commission %</label>
            <input class="input" id="f-pct" type="number" min="0" max="80" step="0.5" value="15"/>
          </div>
          <div class="field">
            <label for="f-email">Owner Email (blocks self-ref)</label>
            <input class="input" id="f-email" type="email" placeholder="optional@email.com"/>
          </div>
        </div>
        <div class="preview-bar">
          <div>Direct Link: <code id="link-preview">${safeOrigin}/r/yourcode</code> &nbsp;·&nbsp; Query Link: <code id="query-preview">${safeOrigin}/?ref=yourcode</code></div>
          <button type="submit" class="btn btn-primary" id="btn-create">+ Create Affiliate Link</button>
        </div>
        <div class="msg" id="create-msg"></div>
      </form>
    </section>

    <section class="card">
      <div class="card-head">
        <h2>Affiliate Links &amp; Performance</h2>
        <span id="links-count">Loading…</span>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Affiliate &amp; Share Link</th>
              <th>Target</th>
              <th>Clicks</th>
              <th>Verified Clicks</th>
              <th>Paid Sales</th>
              <th>Products Sold</th>
              <th>Revenue / Comm.</th>
              <th>Status &amp; Actions</th>
            </tr>
          </thead>
          <tbody id="links-tbody">
            <tr><td colspan="8" class="empty">Loading affiliate links…</td></tr>
          </tbody>
        </table>
      </div>
    </section>

    <div class="split">
      <section class="card">
        <div class="card-head">
          <h2>Products Sold via Affiliates</h2>
          <span>Aggregated by product &amp; tier</span>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr><th>Product &amp; Tier</th><th>Units</th><th>Revenue</th></tr>
            </thead>
            <tbody id="products-tbody">
              <tr><td colspan="3" class="empty">No affiliate product sales yet.</td></tr>
            </tbody>
          </table>
        </div>
      </section>

      <section class="card">
        <div class="card-head">
          <h2>Recent Paid Affiliate Sales</h2>
          <span>Only 100% paid orders (Stripe · Crypto · Balance)</span>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr><th>Order</th><th>Affiliate</th><th>Products</th><th>Method</th><th>Total / Comm.</th><th>Date</th></tr>
            </thead>
            <tbody id="sales-tbody">
              <tr><td colspan="6" class="empty">No paid affiliate sales yet.</td></tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>
  </div>
  <script>
    (() => {
      const ORIGIN = ${JSON.stringify(origin || 'https://www.slickcheats.com')};
      const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
      const eur = (n) => '€' + (Number(n) || 0).toFixed(2);
      const getCsrf = () => {
        const m = document.cookie.match(/(?:^|;\\s*)core_csrf=([^;]+)/);
        return m ? decodeURIComponent(m[1]) : '';
      };

      const codeInput = document.getElementById('f-code');
      const targetSelect = document.getElementById('f-target');
      const linkPrev = document.getElementById('link-preview');
      const queryPrev = document.getElementById('query-preview');
      const createMsg = document.getElementById('create-msg');

      function updatePreview() {
        const c = (codeInput.value || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '') || 'yourcode';
        const route = targetSelect.value || '/';
        linkPrev.textContent = ORIGIN + '/r/' + c;
        queryPrev.textContent = ORIGIN + route + '?ref=' + c;
      }
      codeInput.addEventListener('input', updatePreview);
      targetSelect.addEventListener('change', updatePreview);

      async function loadData() {
        const r = await fetch('/api/affiliateadmin/dashboard', { credentials: 'same-origin' });
        if (r.status === 401) { window.location.reload(); return; }
        const d = await r.json();
        if (!d.ok) return;
        const { totals, links, productBreakdown, recentSales, catalogOptions } = d.data;

        // Populate product selector once/refresh
        const curSel = targetSelect.value;
        targetSelect.innerHTML =
          '<option value="/">Entire Store (Homepage /)</option>' +
          '<option value="/store/">Full Catalog (/store/)</option>' +
          (catalogOptions || []).map((p) => '<option value="' + esc(p.route) + '">Product → ' + esc(p.title) + '</option>').join('');
        if ([...targetSelect.options].some((o) => o.value === curSel)) targetSelect.value = curSel;
        updatePreview();

        document.getElementById('k-clicks').textContent = String(totals.totalClicks);
        document.getElementById('k-verified').textContent = String(totals.verifiedClicks);
        document.getElementById('k-ver-rate').textContent = totals.verifiedRate + '% verified humans';
        document.getElementById('k-sales').textContent = String(totals.salesCount);
        document.getElementById('k-conv-rate').textContent = totals.conversionRate + '% conv. (vs verified)';
        document.getElementById('k-rev').textContent = eur(totals.revenueEur);
        document.getElementById('k-comm').textContent = eur(totals.commissionEur);
        document.getElementById('links-count').textContent = links.length + (links.length === 1 ? ' affiliate link' : ' affiliate links');

        const lt = document.getElementById('links-tbody');
        if (!links.length) {
          lt.innerHTML = '<tr><td colspan="8" class="empty">No affiliate links yet — create your first link above.</td></tr>';
        } else {
          lt.innerHTML = links.map((l) => {
            const directUrl = ORIGIN + '/r/' + l.code;
            const prodsHtml = l.productsSold.length
              ? '<div class="prod-tags">' + l.productsSold.map((p) => '<span class="prod-tag">' + esc(p.label) + ' × ' + p.qty + '</span>').join('') + '</div>'
              : '<span style="color:var(--text-3);font-size:12px;">—</span>';
            return '<tr>' +
              '<td><strong>' + esc(l.label) + '</strong> <span style="color:var(--text-3);font-size:12px;">(' + esc(l.code) + ' · ' + l.commissionPct + '%)</span>' +
                '<div class="link-box"><code>' + esc(directUrl) + '</code><button type="button" class="btn btn-sm" data-copy="' + esc(directUrl) + '">Copy</button></div>' +
              '</td>' +
              '<td><span class="pill pill-blue">' + esc(l.targetLabel) + '</span></td>' +
              '<td><strong>' + l.totalClicks + '</strong></td>' +
              '<td><strong style="color:var(--ok);">' + l.verifiedClicks + '</strong></td>' +
              '<td><strong>' + l.salesCount + '</strong><div style="font-size:11.5px;color:var(--text-3);">' + l.conversionRate + '% CR</div></td>' +
              '<td>' + prodsHtml + '</td>' +
              '<td><strong>' + eur(l.revenueEur) + '</strong><div style="font-size:12px;color:var(--warn);">Comm: ' + eur(l.commissionEur) + '</div></td>' +
              '<td>' +
                '<div style="display:flex;flex-direction:column;gap:6px;align-items:flex-start;">' +
                  '<span class="pill ' + (l.active ? 'pill-ok' : 'pill-warn') + '">' + (l.active ? 'Active' : 'Paused') + '</span>' +
                  '<div style="display:flex;gap:6px;">' +
                    '<button type="button" class="btn btn-sm" data-toggle="' + esc(l.code) + '" data-next="' + (l.active ? '0' : '1') + '">' + (l.active ? 'Pause' : 'Enable') + '</button>' +
                    '<button type="button" class="btn btn-sm btn-danger" data-del="' + esc(l.code) + '">Delete</button>' +
                  '</div>' +
                '</div>' +
              '</td>' +
            '</tr>';
          }).join('');
        }

        const pt = document.getElementById('products-tbody');
        pt.innerHTML = productBreakdown.length
          ? productBreakdown.map((p) => '<tr><td><strong>' + esc(p.label) + '</strong></td><td>' + p.qty + '</td><td><strong>' + eur(p.revenueEur) + '</strong></td></tr>').join('')
          : '<tr><td colspan="3" class="empty">No affiliate product sales yet.</td></tr>';

        const st = document.getElementById('sales-tbody');
        st.innerHTML = recentSales.length
          ? recentSales.map((s) => {
              const pList = (s.items || []).map((i) => esc(i.title) + ' (' + esc(i.variantLabel || 'Std') + ') ×' + (i.qty || 1)).join(', ') || '—';
              const dt = s.createdAt ? new Date(s.createdAt).toLocaleString() : '—';
              return '<tr>' +
                '<td><code>' + esc(s.orderId) + '</code></td>' +
                '<td><span class="pill pill-blue">' + esc(s.affiliateCode) + '</span></td>' +
                '<td style="font-size:12.5px;">' + pList + '</td>' +
                '<td style="text-transform:uppercase;font-size:11.5px;color:var(--text-2);">' + esc(s.paymentMethod) + '</td>' +
                '<td><strong>' + eur(s.orderTotalEur) + '</strong><div style="font-size:11.5px;color:var(--warn);">+' + eur(s.commissionEur) + '</div></td>' +
                '<td style="font-size:12px;color:var(--text-3);white-space:nowrap;">' + esc(dt) + '</td>' +
              '</tr>';
            }).join('')
          : '<tr><td colspan="6" class="empty">No paid affiliate sales yet.</td></tr>';
      }

      document.getElementById('create-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        createMsg.textContent = '';
        createMsg.className = 'msg';
        const btn = document.getElementById('btn-create');
        btn.disabled = true;
        try {
          const r = await fetch('/api/affiliateadmin/links', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': getCsrf() },
            credentials: 'same-origin',
            body: JSON.stringify({
              code: codeInput.value,
              label: document.getElementById('f-label').value,
              targetRoute: targetSelect.value,
              commissionPct: Number(document.getElementById('f-pct').value),
              ownerEmail: document.getElementById('f-email').value,
            }),
          });
          const d = await r.json();
          if (!r.ok || !d.ok) {
            createMsg.textContent = d.error || 'Could not create affiliate link.';
            createMsg.className = 'msg err';
          } else {
            createMsg.textContent = 'Created affiliate link: ' + ORIGIN + '/r/' + d.link.code;
            createMsg.className = 'msg ok';
            codeInput.value = '';
            document.getElementById('f-label').value = '';
            document.getElementById('f-email').value = '';
            updatePreview();
            await loadData();
          }
        } finally {
          btn.disabled = false;
        }
      });

      document.getElementById('links-tbody').addEventListener('click', async (e) => {
        const copyBtn = e.target.closest('[data-copy]');
        if (copyBtn) {
          navigator.clipboard?.writeText(copyBtn.getAttribute('data-copy')).catch(() => {});
          copyBtn.textContent = 'Copied!';
          setTimeout(() => { copyBtn.textContent = 'Copy'; }, 1400);
          return;
        }
        const togBtn = e.target.closest('[data-toggle]');
        if (togBtn) {
          const code = togBtn.getAttribute('data-toggle');
          const active = togBtn.getAttribute('data-next') === '1';
          await fetch('/api/affiliateadmin/links/' + encodeURIComponent(code), {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': getCsrf() },
            credentials: 'same-origin',
            body: JSON.stringify({ active }),
          });
          await loadData();
          return;
        }
        const delBtn = e.target.closest('[data-del]');
        if (delBtn) {
          const code = delBtn.getAttribute('data-del');
          if (!confirm('Delete affiliate link "' + code + '" and its tracking history?')) return;
          await fetch('/api/affiliateadmin/links/' + encodeURIComponent(code), {
            method: 'DELETE',
            headers: { 'X-CSRF-Token': getCsrf() },
            credentials: 'same-origin',
          });
          await loadData();
        }
      });

      document.getElementById('btn-refresh').addEventListener('click', loadData);
      document.getElementById('btn-logout').addEventListener('click', async () => {
        await fetch('/api/affiliateadmin/logout', { method: 'POST', headers: { 'X-CSRF-Token': getCsrf() }, credentials: 'same-origin' });
        window.location.reload();
      });

      loadData();
    })();
  </script>
` : `
  <div class="login-shell">
    <div class="card login-card">
      <img src="/assets/slick-logo.svg" alt="SlickCheats" width="40" height="40"/>
      <h1>Affiliate Admin</h1>
      <p>Enter your admin password to manage SlickCheats affiliate links, verified clicks, and sales analytics.</p>
      <form id="login-form">
        <div class="field" style="margin-bottom:14px;">
          <label for="aff-pass">Password</label>
          <input class="input" id="aff-pass" type="password" placeholder="Enter password" required autofocus/>
        </div>
        <button type="submit" class="btn btn-primary" style="width:100%;height:42px;" id="login-btn">Sign in →</button>
        <div class="msg err" id="login-err"></div>
      </form>
    </div>
  </div>
  <script>
    (() => {
      const getCsrf = () => {
        const m = document.cookie.match(/(?:^|;\\s*)core_csrf=([^;]+)/);
        return m ? decodeURIComponent(m[1]) : '';
      };
      document.getElementById('login-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const err = document.getElementById('login-err');
        const btn = document.getElementById('login-btn');
        err.textContent = '';
        btn.disabled = true;
        try {
          const r = await fetch('/api/affiliateadmin/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': getCsrf() },
            credentials: 'same-origin',
            body: JSON.stringify({ password: document.getElementById('aff-pass').value }),
          });
          const d = await r.json();
          if (!r.ok || !d.ok) {
            err.textContent = (d && d.error) || 'Invalid password.';
          } else {
            window.location.reload();
          }
        } catch {
          err.textContent = 'Connection error.';
        } finally {
          btn.disabled = false;
        }
      });
    })();
  </script>
`}
</body>
</html>`;
}

module.exports = { renderAffiliateAdminHtml };
