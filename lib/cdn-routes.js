'use strict';

const { Readable } = require('stream');
const { pipeline } = require('stream/promises');
const { renderCdnAdminHtml, renderCdnForbiddenHtml } = require('./cdn-ui');

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(data));
  return true;
}

// Binary-safe multipart/form-data parser (preserves exact raw bytes for .dll / .exe / .sys / .zip)
function parseMultipartBinary(buf, contentType) {
  const m = String(contentType || '').match(/boundary=(?:"([^"]+)"|([^;\s]+))/i);
  if (!m) throw new Error('Missing multipart boundary.');
  const boundaryBuf = Buffer.from('--' + (m[1] || m[2]), 'latin1');
  const sepBuf = Buffer.from('\r\n\r\n', 'latin1');
  const fields = Object.create(null);
  let file = null;

  let pos = buf.indexOf(boundaryBuf);
  while (pos !== -1) {
    let partStart = pos + boundaryBuf.length;
    if (buf[partStart] === 45 && buf[partStart + 1] === 45) break; // '--' end marker
    if (buf[partStart] === 13 && buf[partStart + 1] === 10) partStart += 2;
    const nextPos = buf.indexOf(boundaryBuf, partStart);
    if (nextPos === -1) break;

    let partEnd = nextPos;
    if (partEnd >= 2 && buf[partEnd - 2] === 13 && buf[partEnd - 1] === 10) {
      partEnd -= 2;
    }

    const headerEnd = buf.indexOf(sepBuf, partStart);
    if (headerEnd !== -1 && headerEnd < partEnd) {
      const headerStr = buf.subarray(partStart, headerEnd).toString('utf8');
      const bodySlice = buf.subarray(headerEnd + 4, partEnd);
      const nameMatch = headerStr.match(/name="([^"]+)"/i);
      const fileMatch = headerStr.match(/filename="([^"]*)"/i);
      const ctMatch = headerStr.match(/content-type:\s*([^\r\n]+)/i);
      if (fileMatch && fileMatch[1]) {
        file = {
          fieldName: nameMatch ? nameMatch[1] : 'file',
          originalName: fileMatch[1],
          contentType: ctMatch ? ctMatch[1].trim() : 'application/octet-stream',
          buffer: Buffer.from(bodySlice),
        };
      } else if (nameMatch) {
        fields[nameMatch[1]] = bodySlice.toString('utf8');
      }
    }
    pos = nextPos;
  }

  return { fields, file };
}

function parseBool(val, defaultVal = false) {
  if (val === undefined || val === null || val === '') return defaultVal;
  const s = String(val).trim().toLowerCase();
  if (['1', 'true', 'yes', 'on'].includes(s)) return true;
  if (['0', 'false', 'no', 'off'].includes(s)) return false;
  return defaultVal;
}

function extractApiKey(req) {
  const direct = String(req.headers['x-cdn-key'] || req.headers['x-api-key'] || '').trim();
  if (direct.startsWith('sc_cdn_')) return direct;
  const auth = String(req.headers.authorization || '').trim();
  if (/^bearer\s+sc_cdn_/i.test(auth)) return auth.replace(/^bearer\s+/i, '').trim();
  return '';
}

function createCdnHandler({ cdnStore, getAuthUser, readBody, getPublicOrigin, sec }) {
  async function authorizeApi(req, res, { scope = 'read', adminSessionOnly = false } = {}) {
    const rawKey = extractApiKey(req);
    if (rawKey) {
      if (adminSessionOnly) {
        sendJson(res, 403, { ok: false, error: 'Admin browser session required for API key management.' });
        return null;
      }
      const check = await cdnStore.verifyApiKey(rawKey, scope);
      if (!check) {
        sendJson(res, 401, { ok: false, error: 'Invalid or revoked CDN API key.' });
        return null;
      }
      if (check.forbidden) {
        sendJson(res, 403, { ok: false, error: `API key is missing required scope: ${scope}.` });
        return null;
      }
      return { mode: 'api_key', actor: `key:${check.key.name}`, key: check.key };
    }

    const user = await getAuthUser(req, res).catch(() => null);
    if (!user || !user._token) {
      sendJson(res, 401, { ok: false, error: 'Admin authentication or X-CDN-Key required.' });
      return null;
    }
    if (user.isBanned || user.role !== 'ADMIN') {
      sendJson(res, 403, { ok: false, error: 'ADMIN role required.' });
      return null;
    }
    return { mode: 'admin', actor: user.email || user.username || 'admin', user };
  }

  async function streamFile(req, res, fileRecord) {
    if (!fileRecord || !fileRecord.isActive) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end('CDN file not found.');
      return true;
    }

    const etag = fileRecord.sha256 ? `"${fileRecord.sha256}"` : `"v${fileRecord.version}-${fileRecord.sizeBytes}"`;
    if (req.headers['if-none-match'] && String(req.headers['if-none-match']).trim() === etag) {
      res.writeHead(304, {
        ETag: etag,
        'X-CDN-SHA256': fileRecord.sha256 || '',
        'X-CDN-Version': String(fileRecord.version || 1),
        'Cache-Control': 'no-cache, must-revalidate',
      });
      res.end();
      return true;
    }

    const safeName = cdnStore.sanitizeFilename(fileRecord.filename, 'download.bin');
    const headers = {
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': `attachment; filename="${safeName}"`,
      'Content-Length': String(fileRecord.sizeBytes || 0),
      'X-Content-Type-Options': 'nosniff',
      'X-CDN-SHA256': fileRecord.sha256 || '',
      'X-CDN-Version': String(fileRecord.version || 1),
      'X-CDN-Filename': safeName,
      'X-CDN-Category': fileRecord.category,
      'Access-Control-Allow-Origin': '*',
      ETag: etag,
      'Cache-Control': 'no-cache, must-revalidate',
    };

    if (req.method === 'HEAD') {
      res.writeHead(200, headers);
      res.end();
      return true;
    }

    const upstream = await cdnStore.getObject(fileRecord.storageKey);
    if (!upstream.ok || !upstream.body) {
      res.writeHead(upstream.status === 404 ? 404 : 502, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(upstream.status === 404 ? 'File binary missing from storage.' : 'Storage upstream error.');
      return true;
    }

    const upLen = upstream.headers.get('content-length');
    if (upLen && /^\d+$/.test(upLen)) headers['Content-Length'] = upLen;

    cdnStore.recordDownload(fileRecord.id);
    res.writeHead(200, headers);
    await pipeline(Readable.fromWeb(upstream.body), res);
    return true;
  }

  async function handle(req, res, pathname, query) {
    // 1. Admin-only CDN Dashboard UI (/cdn or /cdn/)
    if ((pathname === '/cdn' || pathname === '/cdn/') && req.method === 'GET') {
      const user = await getAuthUser(req, res).catch(() => null);
      if (!user || !user._token) {
        res.writeHead(302, { Location: '/login/?next=%2Fcdn', 'Cache-Control': 'no-store' });
        res.end();
        return true;
      }
      if (user.isBanned || user.role !== 'ADMIN') {
        res.writeHead(403, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end(renderCdnForbiddenHtml({ email: user.email || '' }));
        return true;
      }
      const origin = getPublicOrigin(req);
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(renderCdnAdminHtml({ origin, adminEmail: user.email || user.username || 'Admin' }));
      return true;
    }

    // 2. Direct Instant-Download Public CDN Endpoints (Raw Binary Stream)
    //    GET|HEAD /cdn/f/:category/:filename
    const routeMatch = pathname.match(/^\/cdn\/f\/([^/]+)\/([^/]+)$/);
    if (routeMatch && (req.method === 'GET' || req.method === 'HEAD')) {
      const rec = await cdnStore.getFileByRoute(routeMatch[1], routeMatch[2]);
      return streamFile(req, res, rec);
    }

    //    GET|HEAD /cdn/d/:id  or  /cdn/d/:id/:filename
    const idMatch = pathname.match(/^\/cdn\/d\/([0-9a-f-]{36})(?:\/[^/]+)?$/i);
    if (idMatch && (req.method === 'GET' || req.method === 'HEAD')) {
      const rec = await cdnStore.getFileById(idMatch[1]);
      return streamFile(req, res, rec);
    }

    // 3. CDN Management & AI REST API (/api/cdn/v1/*)
    if (!pathname.startsWith('/api/cdn/v1')) return false;

    const origin = getPublicOrigin(req);

    // CORS preflight for external tools/scripts
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-CDN-Key, X-Api-Key, X-CDN-Category, X-CDN-Filename, X-CDN-Name, X-CDN-Overwrite, X-CDN-Notes',
      });
      res.end();
      return true;
    }

    // Overview (Admin Dashboard bootstrap)
    if (pathname === '/api/cdn/v1/overview' && req.method === 'GET') {
      const auth = await authorizeApi(req, res, { scope: 'read' });
      if (!auth) return true;
      const [categories, files, apiKeys] = await Promise.all([
        cdnStore.listCategories(),
        cdnStore.listFiles({ origin }),
        auth.mode === 'admin' ? cdnStore.listApiKeys() : Promise.resolve([]),
      ]);
      const totalBytes = files.reduce((acc, f) => acc + (f.sizeBytes || 0), 0);
      const totalDownloads = files.reduce((acc, f) => acc + (f.downloads || 0), 0);
      return sendJson(res, 200, {
        ok: true,
        origin,
        maxUploadBytes: cdnStore.MAX_UPLOAD_BYTES,
        stats: {
          totalFiles: files.length,
          totalCategories: categories.length,
          totalBytes,
          totalDownloads,
          activeKeys: apiKeys.filter((k) => k.isActive).length,
        },
        categories,
        files,
        apiKeys,
      });
    }

    // Categories CRUD
    if (pathname === '/api/cdn/v1/categories' && req.method === 'GET') {
      const auth = await authorizeApi(req, res, { scope: 'read' });
      if (!auth) return true;
      const categories = await cdnStore.listCategories();
      return sendJson(res, 200, { ok: true, categories });
    }

    if (pathname === '/api/cdn/v1/categories' && req.method === 'POST') {
      const auth = await authorizeApi(req, res, { scope: 'write' });
      if (!auth) return true;
      const raw = await readBody(req, 64 * 1024);
      let body = {};
      try { body = JSON.parse(raw.toString('utf8') || '{}'); } catch { return sendJson(res, 400, { ok: false, error: 'Invalid JSON body.' }); }
      const category = await cdnStore.createCategory({
        name: body.name,
        slug: body.slug,
        description: body.description || '',
      });
      return sendJson(res, 201, { ok: true, category });
    }

    const catSlugMatch = pathname.match(/^\/api\/cdn\/v1\/categories\/([^/]+)$/);
    if (catSlugMatch) {
      const slug = catSlugMatch[1];
      if (req.method === 'PATCH') {
        const auth = await authorizeApi(req, res, { scope: 'write' });
        if (!auth) return true;
        const raw = await readBody(req, 64 * 1024);
        let body = {};
        try { body = JSON.parse(raw.toString('utf8') || '{}'); } catch { return sendJson(res, 400, { ok: false, error: 'Invalid JSON body.' }); }
        const category = await cdnStore.updateCategory(slug, { name: body.name, description: body.description });
        return sendJson(res, 200, { ok: true, category });
      }
      if (req.method === 'DELETE') {
        const auth = await authorizeApi(req, res, { scope: 'delete' });
        if (!auth) return true;
        const force = parseBool(query.force, false);
        const result = await cdnStore.deleteCategory(slug, { force });
        return sendJson(res, 200, { ok: true, ...result });
      }
    }

    // Files List
    if (pathname === '/api/cdn/v1/files' && req.method === 'GET') {
      const auth = await authorizeApi(req, res, { scope: 'read' });
      if (!auth) return true;
      const files = await cdnStore.listFiles({
        category: query.category || '',
        search: query.q || query.search || '',
        origin,
      });
      return sendJson(res, 200, { ok: true, count: files.length, files });
    }

    // Upload File (Multipart, Raw Binary, or JSON Base64 — up to 50 MB)
    if (pathname === '/api/cdn/v1/upload' && req.method === 'POST') {
      const auth = await authorizeApi(req, res, { scope: 'write' });
      if (!auth) return true;

      const contentType = String(req.headers['content-type'] || '').toLowerCase();
      // Add overhead headroom for multipart boundaries or base64 encoding
      const maxRead = contentType.includes('application/json')
        ? Math.ceil(cdnStore.MAX_UPLOAD_BYTES * 1.4)
        : cdnStore.MAX_UPLOAD_BYTES + 2 * 1024 * 1024;

      let rawBuf;
      try {
        rawBuf = await readBody(req, maxRead);
      } catch (err) {
        return sendJson(res, 413, { ok: false, error: `Upload too large (max ${Math.round(cdnStore.MAX_UPLOAD_BYTES / 1024 / 1024)} MB).` });
      }

      let category = query.category || req.headers['x-cdn-category'] || 'misc';
      let categoryName = query.category_name || req.headers['x-cdn-category-name'] || '';
      let filename = query.filename || req.headers['x-cdn-filename'] || '';
      let displayName = query.name || req.headers['x-cdn-name'] || '';
      let notes = query.notes || req.headers['x-cdn-notes'] || '';
      let overwrite = parseBool(query.overwrite ?? req.headers['x-cdn-overwrite'], true);
      let fileBuffer = null;
      let mimeType = 'application/octet-stream';

      if (contentType.includes('multipart/form-data')) {
        const parsed = parseMultipartBinary(rawBuf, req.headers['content-type']);
        if (!parsed.file || !parsed.file.buffer || parsed.file.buffer.length === 0) {
          return sendJson(res, 400, { ok: false, error: 'No file field received in multipart upload.' });
        }
        fileBuffer = parsed.file.buffer;
        mimeType = parsed.file.contentType || 'application/octet-stream';
        category = parsed.fields.category || category;
        categoryName = parsed.fields.category_name || parsed.fields.categoryName || categoryName;
        filename = parsed.fields.filename || parsed.file.originalName || filename;
        displayName = parsed.fields.name || parsed.fields.display_name || parsed.fields.displayName || displayName || filename;
        notes = parsed.fields.notes || notes;
        overwrite = parseBool(parsed.fields.overwrite, overwrite);
      } else if (contentType.includes('application/json')) {
        let body;
        try { body = JSON.parse(rawBuf.toString('utf8') || '{}'); } catch { return sendJson(res, 400, { ok: false, error: 'Invalid JSON payload.' }); }
        const b64 = String(body.content_base64 || body.base64 || '').replace(/^data:[^;]+;base64,/, '').trim();
        if (!b64) return sendJson(res, 400, { ok: false, error: 'content_base64 is required for JSON upload.' });
        fileBuffer = Buffer.from(b64, 'base64');
        category = body.category || category;
        categoryName = body.category_name || body.categoryName || categoryName;
        filename = body.filename || filename;
        displayName = body.name || body.display_name || body.displayName || displayName || filename;
        notes = body.notes || notes;
        overwrite = parseBool(body.overwrite, overwrite);
      } else {
        // Raw binary stream (application/octet-stream or any binary body)
        fileBuffer = rawBuf;
        if (!filename) {
          return sendJson(res, 400, { ok: false, error: 'Provide filename via X-CDN-Filename header or ?filename= query parameter.' });
        }
        displayName = displayName || filename;
      }

      if (!fileBuffer || fileBuffer.length === 0) {
        return sendJson(res, 400, { ok: false, error: 'Uploaded file is empty.' });
      }
      if (!filename) {
        return sendJson(res, 400, { ok: false, error: 'filename is required.' });
      }

      try {
        const result = await cdnStore.uploadFile({
          category,
          categoryName,
          filename,
          displayName,
          buffer: fileBuffer,
          mimeType,
          notes,
          uploadedBy: auth.actor,
          overwrite,
          autoCreateCategory: true,
          origin,
        });
        return sendJson(res, result.replaced ? 200 : 201, {
          ok: true,
          replaced: result.replaced,
          file: result.file,
        });
      } catch (err) {
        console.error('[CDN upload]', err && err.message ? err.message : err);
        return sendJson(res, err.statusCode || 400, { ok: false, error: sec.safeErrorMessage(err, 'Upload failed.') });
      }
    }

    // Single File GET / PATCH / DELETE
    const fileIdMatch = pathname.match(/^\/api\/cdn\/v1\/files\/([0-9a-f-]{36})$/i);
    if (fileIdMatch) {
      const fileId = fileIdMatch[1];
      if (req.method === 'GET') {
        const auth = await authorizeApi(req, res, { scope: 'read' });
        if (!auth) return true;
        const file = await cdnStore.getFileById(fileId, origin);
        if (!file) return sendJson(res, 404, { ok: false, error: 'CDN file not found.' });
        return sendJson(res, 200, { ok: true, file });
      }
      if (req.method === 'PATCH') {
        const auth = await authorizeApi(req, res, { scope: 'write' });
        if (!auth) return true;
        const raw = await readBody(req, 64 * 1024);
        let body = {};
        try { body = JSON.parse(raw.toString('utf8') || '{}'); } catch { return sendJson(res, 400, { ok: false, error: 'Invalid JSON body.' }); }
        try {
          const file = await cdnStore.updateFileMeta(fileId, {
            displayName: body.displayName ?? body.display_name ?? body.name,
            filename: body.filename,
            category: body.category,
            notes: body.notes,
            isActive: typeof body.isActive === 'boolean' ? body.isActive : (typeof body.is_active === 'boolean' ? body.is_active : undefined),
          }, origin);
          return sendJson(res, 200, { ok: true, file });
        } catch (err) {
          return sendJson(res, err.statusCode || 400, { ok: false, error: sec.safeErrorMessage(err, 'Update failed.') });
        }
      }
      if (req.method === 'DELETE') {
        const auth = await authorizeApi(req, res, { scope: 'delete' });
        if (!auth) return true;
        try {
          const result = await cdnStore.deleteFile(fileId);
          return sendJson(res, 200, { ok: true, ...result });
        } catch (err) {
          return sendJson(res, err.statusCode || 400, { ok: false, error: sec.safeErrorMessage(err, 'Delete failed.') });
        }
      }
    }

    // API Keys Management (Strictly Admin Browser Session Only)
    if (pathname === '/api/cdn/v1/keys' && req.method === 'GET') {
      const auth = await authorizeApi(req, res, { adminSessionOnly: true });
      if (!auth) return true;
      const keys = await cdnStore.listApiKeys();
      return sendJson(res, 200, { ok: true, keys });
    }

    if (pathname === '/api/cdn/v1/keys' && req.method === 'POST') {
      const auth = await authorizeApi(req, res, { adminSessionOnly: true });
      if (!auth) return true;
      const raw = await readBody(req, 32 * 1024);
      let body = {};
      try { body = JSON.parse(raw.toString('utf8') || '{}'); } catch { return sendJson(res, 400, { ok: false, error: 'Invalid JSON body.' }); }
      const created = await cdnStore.createApiKey({
        name: body.name,
        scopes: body.scopes,
        createdBy: auth.actor,
      });
      return sendJson(res, 201, { ok: true, apiKey: created.apiKey, key: created.record });
    }

    const keyIdMatch = pathname.match(/^\/api\/cdn\/v1\/keys\/([0-9a-f-]{36})$/i);
    if (keyIdMatch && req.method === 'DELETE') {
      const auth = await authorizeApi(req, res, { adminSessionOnly: true });
      if (!auth) return true;
      try {
        const result = await cdnStore.revokeApiKey(keyIdMatch[1]);
        return sendJson(res, 200, { ok: true, ...result });
      } catch (err) {
        return sendJson(res, 400, { ok: false, error: sec.safeErrorMessage(err, 'Failed to revoke key.') });
      }
    }

    return sendJson(res, 404, { ok: false, error: 'Unknown CDN API endpoint.' });
  }

  return { handle };
}

module.exports = { createCdnHandler, parseMultipartBinary };
