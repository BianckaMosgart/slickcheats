'use strict';

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderCdnForbiddenHtml({ email = '' } = {}) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8"/>
  <meta name="viewport" content="width=device-width,initial-scale=1"/>
  <meta name="robots" content="noindex,nofollow"/>
  <title>403 Admin Only — SlickCheats CDN</title>
  <style>
    body{margin:0;min-height:100vh;display:grid;place-items:center;background:#05070c;color:#f3f6fc;font-family:Inter,system-ui,sans-serif;padding:24px;}
    .box{max-width:420px;width:100%;padding:32px;border-radius:18px;background:rgba(15,22,38,.78);border:1px solid rgba(255,255,255,.09);text-align:center;}
    h1{margin:0 0 8px;font-size:22px;}
    p{margin:0 0 20px;color:#9aa7bd;font-size:14px;line-height:1.5;}
    a{display:inline-flex;align-items:center;justify-content:center;height:40px;padding:0 18px;border-radius:10px;background:#2563eb;color:#fff;text-decoration:none;font-weight:600;font-size:14px;}
  </style>
</head>
<body>
  <div class="box">
    <h1>Admin Access Required</h1>
    <p>${email ? `Signed in as <strong>${esc(email)}</strong>, which does not have ADMIN role.` : 'Only administrators can access /cdn.'}</p>
    <a href="/">Back to Storefront</a>
  </div>
</body>
</html>`;
}

function renderCdnAdminHtml({ origin, adminEmail }) {
  const safeOrigin = esc(String(origin || 'https://www.slickcheats.com').replace(/\/+$/, ''));
  const safeAdmin = esc(adminEmail || 'Admin');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8"/>
  <meta name="viewport" content="width=device-width,initial-scale=1"/>
  <meta name="robots" content="noindex,nofollow"/>
  <title>CDN Vault — SlickCheats Admin</title>
  <link rel="shortcut icon" href="/assets/slick-logo.svg?v=xmas1" type="image/svg+xml"/>
  <link rel="preconnect" href="https://fonts.googleapis.com"/>
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin/>
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@500;600&family=Plus+Jakarta+Sans:wght@600;700;800&display=swap" rel="stylesheet"/>
  <style>
    :root {
      --bg: #05070c;
      --bg-2: #0a101f;
      --card: rgba(14, 21, 38, 0.78);
      --card-2: rgba(10, 16, 30, 0.92);
      --border: rgba(255, 255, 255, 0.08);
      --border-hi: rgba(59, 130, 246, 0.42);
      --text: #f3f6fc;
      --text-2: #9aa7bd;
      --text-3: #64748b;
      --accent: #3b82f6;
      --accent-hi: #60a5fa;
      --ok: #34d399;
      --warn: #fbbf24;
      --danger: #f87171;
      --mono: 'JetBrains Mono', ui-monospace, SFMono-Regular, monospace;
      --ease: cubic-bezier(0.16, 1, 0.3, 1);
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      background:
        radial-gradient(960px 520px at 12% -10%, rgba(59,130,246,0.16), transparent 60%),
        radial-gradient(740px 440px at 88% 0%, rgba(56,189,248,0.10), transparent 55%),
        var(--bg);
      color: var(--text);
      font-family: 'Inter', system-ui, -apple-system, sans-serif;
      -webkit-font-smoothing: antialiased;
    }
    .wrap { max-width: 1360px; margin: 0 auto; padding: 24px 22px 84px; }

    /* Topbar */
    .topbar {
      display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap;
      padding: 14px 20px; border-radius: 16px; margin-bottom: 22px;
      background: rgba(10, 15, 28, 0.82); border: 1px solid var(--border); backdrop-filter: blur(18px);
    }
    .brand { display: flex; align-items: center; gap: 12px; }
    .brand img { width: 34px; height: 34px; display: block; }
    .brand h1 { margin: 0; font-family: 'Plus Jakarta Sans', sans-serif; font-size: 18px; font-weight: 800; letter-spacing: -0.02em; display: flex; align-items: center; gap: 8px; }
    .brand-tag { font-size: 11px; font-weight: 700; padding: 3px 8px; border-radius: 999px; background: rgba(59,130,246,0.18); border: 1px solid rgba(96,165,250,0.35); color: #93c5fd; text-transform: uppercase; letter-spacing: 0.06em; }
    .brand small { display: block; font-size: 12px; color: var(--text-3); margin-top: 2px; }
    .top-actions { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }

    /* Buttons */
    .btn {
      display: inline-flex; align-items: center; justify-content: center; gap: 7px;
      height: 38px; padding: 0 15px; border-radius: 10px; font-size: 13px; font-weight: 600;
      cursor: pointer; border: 1px solid var(--border); background: rgba(255,255,255,0.045); color: var(--text);
      text-decoration: none; transition: all 0.18s var(--ease); white-space: nowrap;
    }
    .btn:hover { background: rgba(255,255,255,0.095); border-color: rgba(255,255,255,0.18); }
    .btn:active { transform: scale(0.98); }
    .btn:disabled { opacity: 0.5; cursor: not-allowed; }
    .btn-primary {
      background: linear-gradient(180deg, #4f8ff8 0%, #2563eb 100%);
      border-color: rgba(147,197,253,0.45); color: #fff;
      box-shadow: 0 8px 24px -10px rgba(59,130,246,0.7);
    }
    .btn-primary:hover { filter: brightness(1.08); }
    .btn-ok { color: #6ee7b7; border-color: rgba(52,211,153,0.3); background: rgba(52,211,153,0.1); }
    .btn-ok:hover { background: rgba(52,211,153,0.18); }
    .btn-danger { color: #fca5a5; border-color: rgba(248,113,113,0.28); background: rgba(248,113,113,0.08); }
    .btn-danger:hover { background: rgba(248,113,113,0.18); border-color: rgba(248,113,113,0.45); }
    .btn-sm { height: 30px; padding: 0 10px; font-size: 12px; border-radius: 8px; }

    /* Tabs */
    .tabs { display: flex; gap: 8px; margin-bottom: 20px; flex-wrap: wrap; }
    .tab-btn {
      height: 40px; padding: 0 18px; border-radius: 12px; font-size: 13.5px; font-weight: 600;
      cursor: pointer; border: 1px solid var(--border); background: rgba(14,21,38,0.55); color: var(--text-2);
      transition: all 0.18s var(--ease);
    }
    .tab-btn:hover { color: var(--text); border-color: rgba(255,255,255,0.16); }
    .tab-btn.is-active {
      background: linear-gradient(180deg, rgba(59,130,246,0.26) 0%, rgba(37,99,235,0.18) 100%);
      border-color: rgba(96,165,250,0.48); color: #fff;
    }
    .tab-panel { display: none; }
    .tab-panel.is-active { display: block; }

    /* KPIs */
    .kpis { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 14px; margin-bottom: 20px; }
    .kpi { padding: 18px 20px; border-radius: 16px; background: var(--card); border: 1px solid var(--border); }
    .kpi-lbl { font-size: 11.5px; color: var(--text-3); text-transform: uppercase; letter-spacing: 0.06em; font-weight: 700; }
    .kpi-val { margin-top: 8px; font-family: 'Plus Jakarta Sans', sans-serif; font-size: 26px; font-weight: 800; letter-spacing: -0.03em; font-variant-numeric: tabular-nums; }
    .kpi-sub { margin-top: 4px; font-size: 12px; color: var(--text-2); }

    /* Cards & Forms */
    .card {
      background: var(--card); border: 1px solid var(--border); border-radius: 18px;
      padding: 22px 24px; backdrop-filter: blur(18px); margin-bottom: 20px;
    }
    .card-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 16px; flex-wrap: wrap; }
    .card-head h2 { margin: 0; font-family: 'Plus Jakarta Sans', sans-serif; font-size: 17px; font-weight: 700; letter-spacing: -0.02em; }
    .card-head span { font-size: 12.5px; color: var(--text-3); }

    .dropzone {
      position: relative;
      border: 1.5px dashed rgba(96, 165, 250, 0.38);
      border-radius: 14px;
      padding: 26px 20px;
      text-align: center;
      background: rgba(37, 99, 235, 0.05);
      cursor: pointer;
      transition: all 0.2s var(--ease);
      margin-bottom: 16px;
    }
    .dropzone:hover, .dropzone.is-drag {
      border-color: var(--accent-hi);
      background: rgba(59, 130, 246, 0.12);
    }
    .dropzone input[type="file"] { display: none; }
    .dropzone-title { font-weight: 700; font-size: 15px; color: #fff; }
    .dropzone-sub { font-size: 12.5px; color: var(--text-2); margin-top: 5px; }
    .dropzone-picked { margin-top: 10px; display: inline-flex; align-items: center; gap: 8px; padding: 6px 12px; border-radius: 999px; background: rgba(52,211,153,0.14); border: 1px solid rgba(52,211,153,0.34); color: #6ee7b7; font-size: 12.5px; font-family: var(--mono); }

    .form-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; align-items: end; }
    .field { display: flex; flex-direction: column; gap: 6px; }
    .field label { font-size: 12px; font-weight: 600; color: var(--text-2); }
    .input, .select {
      width: 100%; height: 40px; padding: 0 12px; border-radius: 10px;
      background: rgba(5, 8, 16, 0.88); border: 1px solid rgba(255,255,255,0.11);
      color: var(--text); font-size: 13.5px; outline: none; transition: border-color 0.18s ease;
    }
    .input:focus, .select:focus { border-color: var(--accent); }
    .input.mono { font-family: var(--mono); font-size: 12.5px; }

    .url-preview {
      margin-top: 14px; padding: 12px 15px; border-radius: 12px;
      background: rgba(59,130,246,0.09); border: 1px solid rgba(59,130,246,0.26);
      display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;
      font-size: 13px; color: #bfdbfe;
    }
    .url-preview code { font-family: var(--mono); color: #fff; font-weight: 600; word-break: break-all; }

    .progress-wrap { margin-top: 12px; height: 8px; border-radius: 999px; background: rgba(255,255,255,0.08); overflow: hidden; display: none; }
    .progress-bar { height: 100%; width: 0%; background: linear-gradient(90deg, #3b82f6, #38bdf8); transition: width 0.15s ease; }

    /* Filters & Table */
    .toolbar { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin-bottom: 14px; }
    .cat-pills { display: flex; gap: 7px; flex-wrap: wrap; }
    .pill {
      height: 32px; padding: 0 12px; border-radius: 999px; font-size: 12.5px; font-weight: 600;
      cursor: pointer; border: 1px solid var(--border); background: rgba(255,255,255,0.04); color: var(--text-2);
      transition: all 0.16s ease;
    }
    .pill:hover { color: #fff; border-color: rgba(255,255,255,0.18); }
    .pill.is-active { background: rgba(59,130,246,0.22); border-color: rgba(96,165,250,0.5); color: #fff; }

    .table-wrap { overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th { text-align: left; font-size: 11.5px; text-transform: uppercase; letter-spacing: 0.05em; color: var(--text-3); padding: 10px 12px; border-bottom: 1px solid var(--border); white-space: nowrap; }
    td { padding: 13px 12px; border-bottom: 1px solid rgba(255,255,255,0.055); vertical-align: middle; }
    tr:hover td { background: rgba(255,255,255,0.02); }

    .file-name { font-weight: 700; color: #fff; font-size: 13.5px; }
    .file-sub { font-family: var(--mono); font-size: 11.5px; color: var(--text-2); margin-top: 3px; word-break: break-all; }
    .ext-badge { display: inline-block; padding: 2px 7px; border-radius: 6px; font-family: var(--mono); font-size: 11px; font-weight: 700; background: rgba(59,130,246,0.18); color: #93c5fd; border: 1px solid rgba(96,165,250,0.3); text-transform: uppercase; margin-right: 6px; }
    .cat-tag { display: inline-block; padding: 3px 9px; border-radius: 999px; font-size: 11.5px; font-weight: 600; background: rgba(255,255,255,0.06); border: 1px solid var(--border); color: #dbeafe; }
    .status-dot { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 600; }
    .status-dot i { width: 7px; height: 7px; border-radius: 50%; display: inline-block; }
    .status-dot.on { color: #6ee7b7; }
    .status-dot.on i { background: #34d399; box-shadow: 0 0 8px #34d399; }
    .status-dot.off { color: #fca5a5; }
    .status-dot.off i { background: #f87171; }
    .actions { display: flex; gap: 6px; flex-wrap: wrap; }

    /* Docs & Code blocks */
    .docs-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
    .code-box {
      background: #04070f; border: 1px solid rgba(255,255,255,0.09); border-radius: 12px; overflow: hidden;
    }
    .code-head {
      display: flex; align-items: center; justify-content: space-between; padding: 9px 14px;
      background: rgba(255,255,255,0.03); border-bottom: 1px solid rgba(255,255,255,0.07);
      font-size: 12px; font-weight: 600; color: #bfdbfe;
    }
    .code-box pre {
      margin: 0; padding: 14px; overflow-x: auto; font-family: var(--mono); font-size: 12px; line-height: 1.55; color: #e2e8f0;
    }
    .new-key-banner {
      display: none; padding: 16px 18px; border-radius: 14px; margin-bottom: 18px;
      background: rgba(52, 211, 153, 0.10); border: 1px solid rgba(52, 211, 153, 0.40);
    }
    .new-key-banner h3 { margin: 0 0 6px; font-size: 14.5px; color: #6ee7b7; }
    .new-key-row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-top: 8px; }
    .new-key-row code {
      flex: 1; min-width: 220px; padding: 10px 12px; border-radius: 9px; background: rgba(0,0,0,0.5);
      border: 1px solid rgba(255,255,255,0.12); font-family: var(--mono); font-size: 13px; color: #fff; word-break: break-all;
    }

    /* Modal */
    .modal-bg {
      position: fixed; inset: 0; background: rgba(2, 6, 16, 0.78); backdrop-filter: blur(8px);
      display: none; align-items: center; justify-content: center; padding: 20px; z-index: 999;
    }
    .modal-bg.open { display: flex; }
    .modal {
      width: 100%; max-width: 560px; background: #0b1222; border: 1px solid rgba(96,165,250,0.3);
      border-radius: 18px; padding: 24px; box-shadow: 0 28px 80px rgba(0,0,0,0.75);
    }
    .modal h3 { margin: 0 0 14px; font-family: 'Plus Jakarta Sans', sans-serif; font-size: 18px; }
    .modal-foot { display: flex; justify-content: flex-end; gap: 10px; margin-top: 18px; }

    /* Toast */
    .toast {
      position: fixed; right: 20px; bottom: 20px; z-index: 1200;
      padding: 11px 16px; border-radius: 11px; font-size: 13px; font-weight: 600;
      background: #0f172a; border: 1px solid rgba(96,165,250,0.45); color: #fff;
      box-shadow: 0 16px 40px rgba(0,0,0,0.55); opacity: 0; transform: translateY(10px);
      pointer-events: none; transition: all 0.2s ease;
    }
    .toast.show { opacity: 1; transform: translateY(0); }
    .toast.err { border-color: rgba(248,113,113,0.55); color: #fecaca; }

    @media (max-width: 980px) {
      .kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .form-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .docs-grid { grid-template-columns: 1fr; }
    }
    @media (max-width: 600px) {
      .form-grid { grid-template-columns: 1fr; }
    }
  </style>
</head>
<body>
  <div class="wrap">
    <header class="topbar">
      <div class="brand">
        <img src="/assets/slick-logo.svg?v=xmas1" alt="SlickCheats"/>
        <div>
          <h1>SlickCheats CDN <span class="brand-tag">Admin Vault</span></h1>
          <small>Signed in as ${safeAdmin} · Direct binary streaming for loaders, drivers &amp; DLLs</small>
        </div>
      </div>
      <div class="top-actions">
        <button class="btn" id="btn-refresh" type="button">Refresh</button>
        <a class="btn" href="/admin">Admin Panel</a>
        <a class="btn" href="/">Storefront</a>
      </div>
    </header>

    <div class="kpis">
      <div class="kpi"><div class="kpi-lbl">Hosted Files</div><div class="kpi-val" id="kpi-files">—</div><div class="kpi-sub">Instant raw binary links</div></div>
      <div class="kpi"><div class="kpi-lbl">Storage Used</div><div class="kpi-val" id="kpi-bytes">—</div><div class="kpi-sub">Persistent Supabase Storage (50 MB/file)</div></div>
      <div class="kpi"><div class="kpi-lbl">Categories</div><div class="kpi-val" id="kpi-cats">—</div><div class="kpi-sub">Custom URL folders</div></div>
      <div class="kpi"><div class="kpi-lbl">Total Downloads</div><div class="kpi-val" id="kpi-dls">—</div><div class="kpi-sub">Direct HTTP GET pulls</div></div>
    </div>

    <div class="tabs">
      <button class="tab-btn is-active" data-tab="files" type="button">Files &amp; Upload</button>
      <button class="tab-btn" data-tab="categories" type="button">Categories</button>
      <button class="tab-btn" data-tab="api" type="button">API Keys &amp; AI Docs</button>
    </div>

    <!-- TAB 1: FILES & UPLOAD -->
    <section class="tab-panel is-active" id="tab-files">
      <div class="card">
        <div class="card-head">
          <h2>Upload Binary / Asset</h2>
          <span>Any file type (.dll, .exe, .sys, .zip, .rar, .bin, .json) · up to 50 MB</span>
        </div>

        <form id="upload-form">
          <div class="dropzone" id="dropzone">
            <input type="file" id="up-file"/>
            <div class="dropzone-title">Drop file here or click to browse</div>
            <div class="dropzone-sub">Uploaded files immediately get a direct download URL with zero landing page — ready for C++ / C# / Python / browser auto-download.</div>
            <div class="dropzone-picked" id="up-picked" style="display:none;"></div>
          </div>

          <div class="form-grid">
            <div class="field">
              <label for="up-cat">Category</label>
              <select class="select" id="up-cat"></select>
            </div>
            <div class="field">
              <label for="up-new-cat">Or New Category (optional)</label>
              <input class="input" id="up-new-cat" placeholder="e.g. fortnite-driver"/>
            </div>
            <div class="field">
              <label for="up-name">Display Name</label>
              <input class="input" id="up-name" placeholder="e.g. Fortnite External Driver v2"/>
            </div>
            <div class="field">
              <label for="up-filename">CDN Filename (in URL)</label>
              <input class="input mono" id="up-filename" placeholder="e.g. driver.sys or module.dll"/>
            </div>
          </div>

          <div style="display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;margin-top:12px;">
            <div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap;flex:1;">
              <input class="input" id="up-notes" placeholder="Optional notes / version changelog..." style="max-width:420px;"/>
              <label style="display:inline-flex;align-items:center;gap:7px;font-size:13px;color:var(--text-2);cursor:pointer;">
                <input type="checkbox" id="up-overwrite" checked/>
                Overwrite existing filename (keeps same permanent URL &amp; bumps version)
              </label>
            </div>
            <button class="btn btn-primary" type="submit" id="btn-upload">Upload to CDN</button>
          </div>

          <div class="url-preview">
            <span>Direct CDN URL: <code id="up-url-preview">${safeOrigin}/cdn/f/loaders/your-file.exe</code></span>
            <span style="font-size:12px;color:#93c5fd;">Raw binary stream · instant download</span>
          </div>

          <div class="progress-wrap" id="up-progress-wrap"><div class="progress-bar" id="up-progress-bar"></div></div>
        </form>
      </div>

      <div class="card">
        <div class="card-head">
          <h2>CDN Files</h2>
          <span id="files-count-label">Loading...</span>
        </div>

        <div class="toolbar">
          <div class="cat-pills" id="cat-filter-pills"></div>
          <input class="input" id="file-search" placeholder="Search filename, display name, notes..." style="max-width:290px;height:36px;"/>
        </div>

        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>File &amp; Direct Link</th>
                <th>Category</th>
                <th>Size &amp; Ver</th>
                <th>SHA-256</th>
                <th>Downloads</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody id="files-tbody">
              <tr><td colspan="7" style="text-align:center;color:var(--text-3);padding:32px;">Loading CDN files...</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    </section>

    <!-- TAB 2: CATEGORIES -->
    <section class="tab-panel" id="tab-categories">
      <div class="card">
        <div class="card-head">
          <h2>Create Category</h2>
          <span>Categories organize files and form the folder segment in /cdn/f/&lt;category&gt;/&lt;filename&gt;</span>
        </div>
        <form id="cat-form" class="form-grid">
          <div class="field">
            <label for="cat-name">Category Name</label>
            <input class="input" id="cat-name" required placeholder="e.g. Fortnite Loader"/>
          </div>
          <div class="field">
            <label for="cat-slug">URL Slug (auto if empty)</label>
            <input class="input mono" id="cat-slug" placeholder="e.g. fortnite-loader"/>
          </div>
          <div class="field">
            <label for="cat-desc">Description</label>
            <input class="input" id="cat-desc" placeholder="Optional description"/>
          </div>
          <div class="field">
            <button class="btn btn-primary" type="submit">Create Category</button>
          </div>
        </form>
      </div>

      <div class="card">
        <div class="card-head">
          <h2>All Categories</h2>
          <span>Manage CDN folders</span>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Slug</th>
                <th>Description</th>
                <th>Files</th>
                <th>Storage</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody id="cats-tbody"></tbody>
          </table>
        </div>
      </div>
    </section>

    <!-- TAB 3: API KEYS & AI DOCS -->
    <section class="tab-panel" id="tab-api">
      <div class="card">
        <div class="card-head">
          <h2>CDN API Keys</h2>
          <span>Give an API key to another AI, build script, or CI pipeline to upload &amp; manage CDN files automatically</span>
        </div>

        <div class="new-key-banner" id="new-key-banner">
          <h3>API Key Created — Copy It Now (Shown Once Only)</h3>
          <div style="font-size:12.5px;color:#d1fae5;">Store this key securely. For security, only its SHA-256 hash is saved in the database.</div>
          <div class="new-key-row">
            <code id="new-key-value"></code>
            <button class="btn btn-ok" type="button" id="btn-copy-new-key">Copy API Key</button>
            <button class="btn" type="button" id="btn-copy-ai-prompt-with-key">Copy AI Prompt + Key</button>
          </div>
        </div>

        <form id="key-form" style="display:flex;gap:12px;flex-wrap:wrap;align-items:end;margin-bottom:18px;">
          <div class="field" style="flex:1;min-width:220px;">
            <label for="key-name">Key Label</label>
            <input class="input" id="key-name" required placeholder="e.g. C++ Loader AI / GitHub Action"/>
          </div>
          <div class="field">
            <label>Permissions</label>
            <div style="display:flex;gap:12px;height:40px;align-items:center;padding:0 12px;border-radius:10px;background:rgba(5,8,16,0.85);border:1px solid rgba(255,255,255,0.1);font-size:13px;">
              <label style="display:flex;align-items:center;gap:5px;cursor:pointer;"><input type="checkbox" name="scope" value="read" checked/> read</label>
              <label style="display:flex;align-items:center;gap:5px;cursor:pointer;"><input type="checkbox" name="scope" value="write" checked/> write</label>
              <label style="display:flex;align-items:center;gap:5px;cursor:pointer;"><input type="checkbox" name="scope" value="delete" checked/> delete</label>
            </div>
          </div>
          <button class="btn btn-primary" type="submit">Generate API Key</button>
        </form>

        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Label</th>
                <th>Key Prefix</th>
                <th>Scopes</th>
                <th>Last Used</th>
                <th>Created</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody id="keys-tbody"></tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-head">
          <div>
            <h2>API Documentation &amp; AI Integration Guide</h2>
            <span style="display:block;margin-top:4px;">Base URL: <code style="font-family:var(--mono);color:#93c5fd;">${safeOrigin}</code> · Auth Header: <code style="font-family:var(--mono);color:#93c5fd;">X-CDN-Key: sc_cdn_...</code> (or <code style="font-family:var(--mono);color:#93c5fd;">Authorization: Bearer sc_cdn_...</code>)</span>
          </div>
          <button class="btn btn-primary" type="button" id="btn-copy-ai-prompt">Copy Ready-Made AI Prompt</button>
        </div>

        <div class="table-wrap" style="margin-bottom:18px;">
          <table>
            <thead>
              <tr><th>Method &amp; Endpoint</th><th>Auth / Scope</th><th>Purpose</th></tr>
            </thead>
            <tbody>
              <tr><td><code style="font-family:var(--mono);color:#6ee7b7;">GET /cdn/f/:category/:filename</code></td><td>Public (Direct)</td><td>Instant raw binary download (<code style="font-family:var(--mono);">application/octet-stream</code> + <code style="font-family:var(--mono);">X-CDN-SHA256</code>)</td></tr>
              <tr><td><code style="font-family:var(--mono);color:#6ee7b7;">HEAD /cdn/f/:category/:filename</code></td><td>Public (Direct)</td><td>Check <code style="font-family:var(--mono);">Content-Length</code>, <code style="font-family:var(--mono);">ETag</code>, <code style="font-family:var(--mono);">X-CDN-SHA256</code>, <code style="font-family:var(--mono);">X-CDN-Version</code> without downloading</td></tr>
              <tr><td><code style="font-family:var(--mono);color:#93c5fd;">POST /api/cdn/v1/upload</code></td><td><code style="font-family:var(--mono);">write</code></td><td>Upload or overwrite any file via raw binary, <code style="font-family:var(--mono);">multipart/form-data</code>, or JSON base64 (auto-creates category)</td></tr>
              <tr><td><code style="font-family:var(--mono);color:#93c5fd;">GET /api/cdn/v1/files</code></td><td><code style="font-family:var(--mono);">read</code></td><td>List all hosted files (<code style="font-family:var(--mono);">?category=...&amp;q=...</code>) with direct URLs &amp; SHA-256</td></tr>
              <tr><td><code style="font-family:var(--mono);color:#93c5fd;">PATCH /api/cdn/v1/files/:id</code></td><td><code style="font-family:var(--mono);">write</code></td><td>Rename display name / filename, move category, update notes, or pause (<code style="font-family:var(--mono);">isActive: false</code>)</td></tr>
              <tr><td><code style="font-family:var(--mono);color:#fca5a5;">DELETE /api/cdn/v1/files/:id</code></td><td><code style="font-family:var(--mono);">delete</code></td><td>Delete file from database and Supabase Storage</td></tr>
              <tr><td><code style="font-family:var(--mono);color:#93c5fd;">GET / POST /api/cdn/v1/categories</code></td><td><code style="font-family:var(--mono);">read / write</code></td><td>List or create categories (<code style="font-family:var(--mono);">{ name, slug?, description? }</code>)</td></tr>
            </tbody>
          </table>
        </div>

        <div class="docs-grid">
          <div class="code-box">
            <div class="code-head">
              <span>1. cURL — Instant Raw Binary Upload (.dll / .exe / .sys)</span>
              <button class="btn btn-sm" type="button" data-copy-el="doc-curl-raw">Copy</button>
            </div>
            <pre id="doc-curl-raw">curl -X POST "${safeOrigin}/api/cdn/v1/upload" \\
  -H "X-CDN-Key: YOUR_CDN_API_KEY" \\
  -H "Content-Type: application/octet-stream" \\
  -H "X-CDN-Category: drivers" \\
  -H "X-CDN-Filename: driver.sys" \\
  -H "X-CDN-Name: Main Driver v1.2" \\
  -H "X-CDN-Overwrite: true" \\
  --data-binary "@./driver.sys"</pre>
          </div>

          <div class="code-box">
            <div class="code-head">
              <span>2. cURL — Multipart Form Upload</span>
              <button class="btn btn-sm" type="button" data-copy-el="doc-curl-multi">Copy</button>
            </div>
            <pre id="doc-curl-multi">curl -X POST "${safeOrigin}/api/cdn/v1/upload" \\
  -H "X-CDN-Key: YOUR_CDN_API_KEY" \\
  -F "category=dlls" \\
  -F "name=Core Module" \\
  -F "filename=core.dll" \\
  -F "overwrite=true" \\
  -F "file=@./core.dll"</pre>
          </div>

          <div class="code-box">
            <div class="code-head">
              <span>3. Python — Upload File &amp; Get Direct Download URL</span>
              <button class="btn btn-sm" type="button" data-copy-el="doc-python">Copy</button>
            </div>
            <pre id="doc-python">import requests

with open("loader.exe", "rb") as f:
    res = requests.post(
        "${safeOrigin}/api/cdn/v1/upload",
        headers={
            "X-CDN-Key": "YOUR_CDN_API_KEY",
            "Content-Type": "application/octet-stream",
            "X-CDN-Category": "loaders",
            "X-CDN-Filename": "loader.exe",
            "X-CDN-Name": "SlickCheats Loader",
            "X-CDN-Overwrite": "true",
        },
        data=f.read(),
    ).json()

print("Direct URL:", res["file"]["url"])
print("SHA-256:", res["file"]["sha256"])</pre>
          </div>

          <div class="code-box">
            <div class="code-head">
              <span>4. C++ (WinINet / urlmon) — Direct Download in Program</span>
              <button class="btn btn-sm" type="button" data-copy-el="doc-cpp">Copy</button>
            </div>
            <pre id="doc-cpp">#include &lt;windows.h&gt;
#include &lt;urlmon.h&gt;
#pragma comment(lib, "urlmon.lib")

// Downloads raw binary directly (no HTML wrapper page)
HRESULT hr = URLDownloadToFileA(
    nullptr,
    "${safeOrigin}/cdn/f/loaders/loader.exe",
    "C:\\\\ProgramData\\\\SlickCheats\\\\loader.exe",
    0,
    nullptr
);</pre>
          </div>
        </div>
      </div>
    </section>
  </div>

  <!-- Edit File Modal -->
  <div class="modal-bg" id="edit-modal">
    <div class="modal">
      <h3>Edit CDN File</h3>
      <input type="hidden" id="edit-id"/>
      <div style="display:grid;gap:12px;">
        <div class="field">
          <label for="edit-name">Display Name</label>
          <input class="input" id="edit-name"/>
        </div>
        <div class="field">
          <label for="edit-cat">Category</label>
          <select class="select" id="edit-cat"></select>
        </div>
        <div class="field">
          <label for="edit-filename">CDN Filename</label>
          <input class="input mono" id="edit-filename"/>
        </div>
        <div class="field">
          <label for="edit-notes">Notes</label>
          <input class="input" id="edit-notes"/>
        </div>
        <label style="display:flex;align-items:center;gap:8px;font-size:13px;color:var(--text-2);cursor:pointer;">
          <input type="checkbox" id="edit-active"/>
          Public direct download link active
        </label>
      </div>
      <div class="modal-foot">
        <button class="btn" type="button" id="edit-cancel">Cancel</button>
        <button class="btn btn-primary" type="button" id="edit-save">Save Changes</button>
      </div>
    </div>
  </div>

  <!-- Snippet Modal -->
  <div class="modal-bg" id="snippet-modal">
    <div class="modal" style="max-width:660px;">
      <h3 id="snippet-title">Direct Integration Snippets</h3>
      <div class="code-box" style="margin-bottom:12px;">
        <div class="code-head"><span>Direct Download URL</span><button class="btn btn-sm" type="button" data-copy-el="snip-url">Copy</button></div>
        <pre id="snip-url"></pre>
      </div>
      <div class="code-box" style="margin-bottom:12px;">
        <div class="code-head"><span>cURL / PowerShell Direct Pull</span><button class="btn btn-sm" type="button" data-copy-el="snip-curl">Copy</button></div>
        <pre id="snip-curl"></pre>
      </div>
      <div class="code-box">
        <div class="code-head"><span>C++ Direct Download (URLDownloadToFileA)</span><button class="btn btn-sm" type="button" data-copy-el="snip-cpp">Copy</button></div>
        <pre id="snip-cpp"></pre>
      </div>
      <div class="modal-foot">
        <button class="btn btn-primary" type="button" id="snippet-close">Close</button>
      </div>
    </div>
  </div>

  <!-- Hidden file input for quick in-place Replace Binary -->
  <input type="file" id="replace-file-input" style="display:none;"/>

  <div class="toast" id="toast"></div>

  <script>
  (function() {
    const ORIGIN = ${JSON.stringify(String(origin || '').replace(/\/+$/, ''))} || window.location.origin;
    let state = { categories: [], files: [], apiKeys: [], activeCategory: 'all', lastCreatedKey: '' };
    let replaceTarget = null;

    const $ = (id) => document.getElementById(id);

    function toast(msg, isErr) {
      const el = $('toast');
      el.textContent = msg;
      el.className = 'toast show' + (isErr ? ' err' : '');
      clearTimeout(toast._t);
      toast._t = setTimeout(() => { el.className = 'toast'; }, 3200);
    }

    function fmtBytes(n) {
      n = Number(n) || 0;
      if (n < 1024) return n + ' B';
      if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
      return (n / (1024 * 1024)).toFixed(2) + ' MB';
    }

    function fmtDate(iso) {
      if (!iso) return '—';
      const d = new Date(iso);
      if (isNaN(d.getTime())) return '—';
      return d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    }

    function escHtml(s) {
      return String(s == null ? '' : s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
    }

    function slugify(s) {
      return String(s || '').toLowerCase().trim().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'misc';
    }

    function cleanFile(s) {
      return String(s || '').trim().replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^\\.+/, '') || 'your-file.exe';
    }

    async function copyText(text, label) {
      try {
        await navigator.clipboard.writeText(text);
        toast((label || 'Copied') + ' to clipboard');
      } catch {
        const ta = document.createElement('textarea');
        ta.value = text; document.body.appendChild(ta); ta.select();
        document.execCommand('copy'); document.body.removeChild(ta);
        toast((label || 'Copied') + ' to clipboard');
      }
    }

    function buildAiPrompt(apiKey) {
      const keyStr = apiKey || 'YOUR_CDN_API_KEY';
      return [
        'You have access to the SlickCheats CDN API to upload, organize, and manage downloadable binary files (.dll, .exe, .sys, .zip, etc.).',
        '',
        'Base URL: ' + ORIGIN,
        'Auth Header: X-CDN-Key: ' + keyStr,
        '',
        'Endpoints:',
        '1) Upload or overwrite a file (auto-creates category if missing):',
        '   POST ' + ORIGIN + '/api/cdn/v1/upload',
        '   Option A (Raw binary - best for .exe/.dll/.sys up to 50 MB):',
        '     Headers: X-CDN-Key, Content-Type: application/octet-stream, X-CDN-Category: <slug>, X-CDN-Filename: <file.ext>, X-CDN-Name: <Display Name>, X-CDN-Overwrite: true',
        '     Body: raw binary bytes',
        '   Option B (Multipart form-data):',
        '     Fields: category, filename, name, overwrite=true, file=@path',
        '   Option C (JSON base64):',
        '     Body: {"category":"drivers","filename":"driver.sys","name":"Driver","overwrite":true,"content_base64":"..."}',
        '   Returns: {"ok":true,"file":{"id":"...","url":"' + ORIGIN + '/cdn/f/<category>/<filename>","sha256":"...","version":1,"sizeBytes":12345}}',
        '',
        '2) List files: GET ' + ORIGIN + '/api/cdn/v1/files?category=<optional>&q=<optional>',
        '3) Edit file metadata: PATCH ' + ORIGIN + '/api/cdn/v1/files/<id>  {"displayName":"...","category":"...","filename":"...","isActive":true}',
        '4) Delete file: DELETE ' + ORIGIN + '/api/cdn/v1/files/<id>',
        '5) List / Create categories: GET or POST ' + ORIGIN + '/api/cdn/v1/categories  {"name":"Drivers","slug":"drivers","description":"..."}',
        '',
        'Direct Public Download URL (raw bytes, instant download, no HTML wrapper):',
        '   GET ' + ORIGIN + '/cdn/f/<category>/<filename>',
        '   HEAD ' + ORIGIN + '/cdn/f/<category>/<filename>  (returns Content-Length, ETag, X-CDN-SHA256, X-CDN-Version)'
      ].join('\\n');
    }

    function updatePreviewUrl() {
      const newCat = $('up-new-cat').value.trim();
      const cat = slugify(newCat || $('up-cat').value || 'misc');
      const fn = cleanFile($('up-filename').value || (($('up-file').files[0] && $('up-file').files[0].name) || 'your-file.exe'));
      $('up-url-preview').textContent = ORIGIN + '/cdn/f/' + encodeURIComponent(cat) + '/' + encodeURIComponent(fn);
    }

    async function loadAll() {
      try {
        const res = await fetch('/api/cdn/v1/overview', { credentials: 'same-origin' });
        const data = await res.json();
        if (!res.ok || !data.ok) throw new Error(data.error || 'Failed to load CDN data.');
        state.categories = data.categories || [];
        state.files = data.files || [];
        state.apiKeys = data.apiKeys || [];

        $('kpi-files').textContent = String(data.stats.totalFiles);
        $('kpi-bytes').textContent = fmtBytes(data.stats.totalBytes);
        $('kpi-cats').textContent = String(data.stats.totalCategories);
        $('kpi-dls').textContent = String(data.stats.totalDownloads);

        renderCategorySelects();
        renderCategoryPills();
        renderFilesTable();
        renderCategoriesTable();
        renderKeysTable();
        updatePreviewUrl();
      } catch (err) {
        toast(err.message || 'Load failed', true);
      }
    }

    function renderCategorySelects() {
      const opts = state.categories.map((c) => '<option value="' + escHtml(c.slug) + '">' + escHtml(c.name) + ' (/' + escHtml(c.slug) + ')</option>').join('');
      const prevUp = $('up-cat').value;
      $('up-cat').innerHTML = opts || '<option value="misc">Misc (/misc)</option>';
      if (prevUp && state.categories.some((c) => c.slug === prevUp)) $('up-cat').value = prevUp;
      $('edit-cat').innerHTML = opts || '<option value="misc">Misc (/misc)</option>';
    }

    function renderCategoryPills() {
      const wrap = $('cat-filter-pills');
      let html = '<button type="button" class="pill' + (state.activeCategory === 'all' ? ' is-active' : '') + '" data-cat="all">All (' + state.files.length + ')</button>';
      for (const c of state.categories) {
        html += '<button type="button" class="pill' + (state.activeCategory === c.slug ? ' is-active' : '') + '" data-cat="' + escHtml(c.slug) + '">' + escHtml(c.name) + ' (' + c.fileCount + ')</button>';
      }
      wrap.innerHTML = html;
      wrap.querySelectorAll('.pill').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.activeCategory = btn.dataset.cat;
          renderCategoryPills();
          renderFilesTable();
        });
      });
    }

    function renderFilesTable() {
      const q = $('file-search').value.trim().toLowerCase();
      const filtered = state.files.filter((f) => {
        if (state.activeCategory !== 'all' && f.category !== state.activeCategory) return false;
        if (!q) return true;
        return (f.displayName + ' ' + f.filename + ' ' + f.category + ' ' + f.notes).toLowerCase().includes(q);
      });
      $('files-count-label').textContent = filtered.length + ' of ' + state.files.length + ' files';

      const tbody = $('files-tbody');
      if (!filtered.length) {
        tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;color:var(--text-3);padding:34px;">No CDN files yet. Drop a .dll, .exe, .sys, or archive above to generate an instant direct link.</td></tr>';
        return;
      }

      tbody.innerHTML = filtered.map((f) => {
        const ext = (f.filename.includes('.') ? f.filename.split('.').pop() : 'BIN').slice(0, 6);
        const shortHash = f.sha256 ? f.sha256.slice(0, 12) + '…' : '—';
        return '<tr>' +
          '<td>' +
            '<div class="file-name"><span class="ext-badge">.' + escHtml(ext) + '</span>' + escHtml(f.displayName) + '</div>' +
            '<div class="file-sub">' + escHtml(f.url) + '</div>' +
            (f.notes ? '<div style="font-size:11.5px;color:var(--text-3);margin-top:3px;">' + escHtml(f.notes) + '</div>' : '') +
          '</td>' +
          '<td><span class="cat-tag">' + escHtml(f.categoryName || f.category) + '</span></td>' +
          '<td><strong>' + fmtBytes(f.sizeBytes) + '</strong><div style="font-size:11.5px;color:var(--text-3);">v' + f.version + ' · ' + fmtDate(f.updatedAt) + '</div></td>' +
          '<td><button type="button" class="btn btn-sm" data-copy-hash="' + escHtml(f.sha256) + '" title="Copy full SHA-256" style="font-family:var(--mono);">' + escHtml(shortHash) + '</button></td>' +
          '<td style="font-variant-numeric:tabular-nums;font-weight:700;">' + f.downloads + '</td>' +
          '<td><span class="status-dot ' + (f.isActive ? 'on' : 'off') + '"><i></i>' + (f.isActive ? 'Live' : 'Paused') + '</span></td>' +
          '<td><div class="actions">' +
            '<button type="button" class="btn btn-sm btn-ok" data-copy-url="' + escHtml(f.url) + '">Copy Link</button>' +
            '<a class="btn btn-sm" href="' + escHtml(f.directPath) + '" download>Download</a>' +
            '<button type="button" class="btn btn-sm" data-snippet="' + escHtml(f.id) + '">Code</button>' +
            '<button type="button" class="btn btn-sm" data-replace="' + escHtml(f.id) + '">Update Binary</button>' +
            '<button type="button" class="btn btn-sm" data-edit="' + escHtml(f.id) + '">Edit</button>' +
            '<button type="button" class="btn btn-sm btn-danger" data-del="' + escHtml(f.id) + '">Delete</button>' +
          '</div></td>' +
        '</tr>';
      }).join('');

      tbody.querySelectorAll('[data-copy-url]').forEach((b) => b.addEventListener('click', () => copyText(b.dataset.copyUrl, 'Direct CDN URL copied')));
      tbody.querySelectorAll('[data-copy-hash]').forEach((b) => b.addEventListener('click', () => copyText(b.dataset.copyHash, 'SHA-256 copied')));
      tbody.querySelectorAll('[data-snippet]').forEach((b) => b.addEventListener('click', () => openSnippetModal(b.dataset.snippet)));
      tbody.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => openEditModal(b.dataset.edit)));
      tbody.querySelectorAll('[data-replace]').forEach((b) => b.addEventListener('click', () => {
        replaceTarget = state.files.find((x) => x.id === b.dataset.replace) || null;
        if (!replaceTarget) return;
        $('replace-file-input').value = '';
        $('replace-file-input').click();
      }));
      tbody.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', () => deleteFile(b.dataset.del)));
    }

    function renderCategoriesTable() {
      const tbody = $('cats-tbody');
      if (!state.categories.length) {
        tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;color:var(--text-3);padding:24px;">No categories yet.</td></tr>';
        return;
      }
      tbody.innerHTML = state.categories.map((c) => (
        '<tr>' +
          '<td><strong>' + escHtml(c.name) + '</strong></td>' +
          '<td><code style="font-family:var(--mono);color:#93c5fd;">' + escHtml(c.slug) + '</code></td>' +
          '<td style="color:var(--text-2);">' + escHtml(c.description || '—') + '</td>' +
          '<td>' + c.fileCount + '</td>' +
          '<td>' + fmtBytes(c.totalBytes) + '</td>' +
          '<td><button type="button" class="btn btn-sm btn-danger" data-del-cat="' + escHtml(c.slug) + '">Delete</button></td>' +
        '</tr>'
      )).join('');
      tbody.querySelectorAll('[data-del-cat]').forEach((b) => b.addEventListener('click', async () => {
        const slug = b.dataset.delCat;
        const cat = state.categories.find((x) => x.slug === slug);
        const msg = cat && cat.fileCount > 0
          ? 'Category "' + slug + '" has ' + cat.fileCount + ' file(s). Delete the category AND all files inside it?'
          : 'Delete category "' + slug + '"?';
        if (!confirm(msg)) return;
        const res = await fetch('/api/cdn/v1/categories/' + encodeURIComponent(slug) + '?force=1', { method: 'DELETE', credentials: 'same-origin' });
        const data = await res.json();
        if (!res.ok || !data.ok) return toast(data.error || 'Delete failed', true);
        toast('Deleted category ' + slug);
        if (state.activeCategory === slug) state.activeCategory = 'all';
        loadAll();
      }));
    }

    function renderKeysTable() {
      const tbody = $('keys-tbody');
      if (!state.apiKeys.length) {
        tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;color:var(--text-3);padding:24px;">No API keys yet. Generate one above to let an AI or build script upload to your CDN.</td></tr>';
        return;
      }
      tbody.innerHTML = state.apiKeys.map((k) => (
        '<tr>' +
          '<td><strong>' + escHtml(k.name) + '</strong></td>' +
          '<td><code style="font-family:var(--mono);color:#93c5fd;">' + escHtml(k.prefix) + '</code></td>' +
          '<td>' + (k.scopes || []).map((s) => '<span class="cat-tag" style="margin-right:4px;">' + escHtml(s) + '</span>').join('') + '</td>' +
          '<td style="color:var(--text-2);">' + fmtDate(k.lastUsedAt) + '</td>' +
          '<td style="color:var(--text-2);">' + fmtDate(k.createdAt) + '</td>' +
          '<td><button type="button" class="btn btn-sm btn-danger" data-revoke-key="' + escHtml(k.id) + '">Revoke</button></td>' +
        '</tr>'
      )).join('');
      tbody.querySelectorAll('[data-revoke-key]').forEach((b) => b.addEventListener('click', async () => {
        if (!confirm('Revoke this API key immediately? Any AI or script using it will lose access.')) return;
        const res = await fetch('/api/cdn/v1/keys/' + encodeURIComponent(b.dataset.revokeKey), { method: 'DELETE', credentials: 'same-origin' });
        const data = await res.json();
        if (!res.ok || !data.ok) return toast(data.error || 'Revoke failed', true);
        toast('API key revoked');
        loadAll();
      }));
    }

    function openEditModal(id) {
      const f = state.files.find((x) => x.id === id);
      if (!f) return;
      $('edit-id').value = f.id;
      $('edit-name').value = f.displayName;
      $('edit-cat').value = f.category;
      $('edit-filename').value = f.filename;
      $('edit-notes').value = f.notes || '';
      $('edit-active').checked = Boolean(f.isActive);
      $('edit-modal').classList.add('open');
    }

    function openSnippetModal(id) {
      const f = state.files.find((x) => x.id === id);
      if (!f) return;
      $('snippet-title').textContent = 'Direct Integration — ' + f.displayName + ' (v' + f.version + ')';
      $('snip-url').textContent = f.url;
      $('snip-curl').textContent = 'curl -L "' + f.url + '" -o "' + f.filename + '"\\n# SHA-256: ' + f.sha256;
      $('snip-cpp').textContent =
        '#include <windows.h>\\n#include <urlmon.h>\\n#pragma comment(lib, "urlmon.lib")\\n\\n' +
        'HRESULT hr = URLDownloadToFileA(\\n    nullptr,\\n    "' + f.url + '",\\n    "' + f.filename + '",\\n    0,\\n    nullptr\\n);';
      $('snippet-modal').classList.add('open');
    }

    async function deleteFile(id) {
      const f = state.files.find((x) => x.id === id);
      if (!confirm('Permanently delete "' + (f ? f.filename : id) + '" from CDN and storage?')) return;
      const res = await fetch('/api/cdn/v1/files/' + encodeURIComponent(id), { method: 'DELETE', credentials: 'same-origin' });
      const data = await res.json();
      if (!res.ok || !data.ok) return toast(data.error || 'Delete failed', true);
      toast('Deleted ' + (f ? f.filename : 'file'));
      loadAll();
    }

    // Upload with XHR for real upload progress bar
    function uploadWithProgress({ file, category, categoryName, displayName, filename, notes, overwrite }) {
      return new Promise((resolve, reject) => {
        const fd = new FormData();
        fd.append('category', category);
        if (categoryName) fd.append('category_name', categoryName);
        fd.append('name', displayName);
        fd.append('filename', filename);
        fd.append('notes', notes || '');
        fd.append('overwrite', overwrite ? 'true' : 'false');
        fd.append('file', file, filename);

        const xhr = new XMLHttpRequest();
        xhr.open('POST', '/api/cdn/v1/upload', true);
        xhr.withCredentials = true;
        $('up-progress-wrap').style.display = 'block';
        $('up-progress-bar').style.width = '5%';

        xhr.upload.onprogress = (ev) => {
          if (ev.lengthComputable) {
            const pct = Math.min(98, Math.round((ev.loaded / ev.total) * 100));
            $('up-progress-bar').style.width = pct + '%';
          }
        };
        xhr.onload = () => {
          $('up-progress-bar').style.width = '100%';
          setTimeout(() => { $('up-progress-wrap').style.display = 'none'; $('up-progress-bar').style.width = '0%'; }, 400);
          let data = {};
          try { data = JSON.parse(xhr.responseText || '{}'); } catch {}
          if (xhr.status >= 200 && xhr.status < 300 && data.ok) resolve(data);
          else reject(new Error(data.error || 'Upload failed (' + xhr.status + ')'));
        };
        xhr.onerror = () => {
          $('up-progress-wrap').style.display = 'none';
          reject(new Error('Network error during upload.'));
        };
        xhr.send(fd);
      });
    }

    // Dropzone & file picking
    const dz = $('dropzone');
    const fileInput = $('up-file');
    function setPickedFile(f) {
      if (!f) return;
      $('up-picked').style.display = 'inline-flex';
      $('up-picked').textContent = f.name + ' (' + fmtBytes(f.size) + ')';
      if (!$('up-filename').value.trim()) $('up-filename').value = cleanFile(f.name);
      if (!$('up-name').value.trim()) $('up-name').value = f.name.replace(/\\.[^.]+$/, '');
      updatePreviewUrl();
    }
    dz.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', () => { if (fileInput.files[0]) setPickedFile(fileInput.files[0]); });
    dz.addEventListener('dragover', (e) => { e.preventDefault(); dz.classList.add('is-drag'); });
    dz.addEventListener('dragleave', () => dz.classList.remove('is-drag'));
    dz.addEventListener('drop', (e) => {
      e.preventDefault(); dz.classList.remove('is-drag');
      if (e.dataTransfer.files && e.dataTransfer.files[0]) {
        const dt = new DataTransfer();
        dt.items.add(e.dataTransfer.files[0]);
        fileInput.files = dt.files;
        setPickedFile(e.dataTransfer.files[0]);
      }
    });

    $('up-cat').addEventListener('change', updatePreviewUrl);
    $('up-new-cat').addEventListener('input', updatePreviewUrl);
    $('up-filename').addEventListener('input', updatePreviewUrl);
    $('file-search').addEventListener('input', renderFilesTable);

    $('upload-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = fileInput.files[0];
      if (!f) return toast('Pick or drop a file first.', true);
      const newCatRaw = $('up-new-cat').value.trim();
      const cat = slugify(newCatRaw || $('up-cat').value || 'misc');
      const filename = cleanFile($('up-filename').value.trim() || f.name);
      const displayName = $('up-name').value.trim() || filename;
      const notes = $('up-notes').value.trim();
      const overwrite = $('up-overwrite').checked;
      const btn = $('btn-upload');
      btn.disabled = true;
      btn.textContent = 'Uploading...';
      try {
        const res = await uploadWithProgress({
          file: f,
          category: cat,
          categoryName: newCatRaw || '',
          displayName,
          filename,
          notes,
          overwrite,
        });
        toast((res.replaced ? 'Updated ' : 'Uploaded ') + res.file.filename + ' — direct link live!');
        copyText(res.file.url, 'Direct CDN URL copied');
        fileInput.value = '';
        $('up-picked').style.display = 'none';
        $('up-name').value = '';
        $('up-filename').value = '';
        $('up-new-cat').value = '';
        $('up-notes').value = '';
        await loadAll();
      } catch (err) {
        toast(err.message || 'Upload failed', true);
      } finally {
        btn.disabled = false;
        btn.textContent = 'Upload to CDN';
      }
    });

    // Quick Replace Binary (keeps same permanent URL)
    $('replace-file-input').addEventListener('change', async () => {
      const f = $('replace-file-input').files[0];
      if (!f || !replaceTarget) return;
      try {
        const res = await uploadWithProgress({
          file: f,
          category: replaceTarget.category,
          displayName: replaceTarget.displayName,
          filename: replaceTarget.filename,
          notes: replaceTarget.notes,
          overwrite: true,
        });
        toast('Updated ' + res.file.filename + ' to v' + res.file.version + ' (same URL!)');
        await loadAll();
      } catch (err) {
        toast(err.message || 'Replace failed', true);
      } finally {
        replaceTarget = null;
      }
    });

    // Create category
    $('cat-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = $('cat-name').value.trim();
      const slug = $('cat-slug').value.trim();
      const description = $('cat-desc').value.trim();
      const res = await fetch('/api/cdn/v1/categories', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, slug, description }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) return toast(data.error || 'Failed to create category', true);
      toast('Category "' + data.category.name + '" saved');
      $('cat-name').value = ''; $('cat-slug').value = ''; $('cat-desc').value = '';
      loadAll();
    });

    // Create API Key
    $('key-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = $('key-name').value.trim();
      const scopes = Array.from(document.querySelectorAll('#key-form input[name="scope"]:checked')).map((el) => el.value);
      const res = await fetch('/api/cdn/v1/keys', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, scopes }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) return toast(data.error || 'Failed to generate key', true);
      state.lastCreatedKey = data.apiKey;
      $('new-key-value').textContent = data.apiKey;
      $('new-key-banner').style.display = 'block';
      $('key-name').value = '';
      toast('API key generated — copy it now!');
      loadAll();
    });

    $('btn-copy-new-key').addEventListener('click', () => copyText(state.lastCreatedKey, 'API Key copied'));
    $('btn-copy-ai-prompt-with-key').addEventListener('click', () => copyText(buildAiPrompt(state.lastCreatedKey), 'AI Prompt + Key copied'));
    $('btn-copy-ai-prompt').addEventListener('click', () => copyText(buildAiPrompt(state.lastCreatedKey), 'AI Integration Prompt copied'));

    document.querySelectorAll('[data-copy-el]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const el = $(btn.dataset.copyEl);
        if (el) copyText(el.textContent, 'Snippet copied');
      });
    });

    // Edit modal save/cancel
    $('edit-cancel').addEventListener('click', () => $('edit-modal').classList.remove('open'));
    $('edit-save').addEventListener('click', async () => {
      const id = $('edit-id').value;
      const res = await fetch('/api/cdn/v1/files/' + encodeURIComponent(id), {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          displayName: $('edit-name').value.trim(),
          category: $('edit-cat').value,
          filename: $('edit-filename').value.trim(),
          notes: $('edit-notes').value.trim(),
          isActive: $('edit-active').checked,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) return toast(data.error || 'Save failed', true);
      $('edit-modal').classList.remove('open');
      toast('Saved changes');
      loadAll();
    });
    $('snippet-close').addEventListener('click', () => $('snippet-modal').classList.remove('open'));
    $('edit-modal').addEventListener('click', (e) => { if (e.target === $('edit-modal')) $('edit-modal').classList.remove('open'); });
    $('snippet-modal').addEventListener('click', (e) => { if (e.target === $('snippet-modal')) $('snippet-modal').classList.remove('open'); });

    // Tabs
    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('is-active'));
        document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('is-active'));
        btn.classList.add('is-active');
        $('tab-' + btn.dataset.tab).classList.add('is-active');
      });
    });

    $('btn-refresh').addEventListener('click', loadAll);
    loadAll();
  })();
  </script>
</body>
</html>`;
}

module.exports = { renderCdnAdminHtml, renderCdnForbiddenHtml };
