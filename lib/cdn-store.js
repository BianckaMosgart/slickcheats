'use strict';

const crypto = require('crypto');
const path = require('path');

const CDN_BUCKET = 'slickcheats-cdn';
const MAX_UPLOAD_BYTES = 50 * 1024 * 1024; // 50 MB

function sanitizeSlug(raw, fallback = 'misc') {
  const s = String(raw || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return s || fallback;
}

function sanitizeFilename(raw, fallback = 'file.bin') {
  const base = path.basename(String(raw || '').trim());
  const cleaned = base
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^\.+/, '')
    .replace(/-+/g, '-')
    .slice(0, 128);
  if (!cleaned || cleaned === '.' || cleaned === '..') return fallback;
  return cleaned;
}

function sanitizeText(raw, maxLen = 140) {
  return String(raw == null ? '' : raw)
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLen);
}

function sha256Hex(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function createCdnStore({ dbCtx, supabaseUrl, serviceKey }) {
  const { query } = dbCtx;
  let schemaReadyPromise = null;
  let bucketChecked = false;

  async function storageRequest(endpoint, options = {}) {
    if (!supabaseUrl || !serviceKey) {
      throw new Error('Supabase Storage is not configured.');
    }
    const headers = { apikey: serviceKey, ...options.headers };
    if (!serviceKey.startsWith('sb_secret_')) {
      headers.Authorization = `Bearer ${serviceKey}`;
    }
    return fetch(`${supabaseUrl}/storage/v1/${endpoint}`, {
      ...options,
      headers,
      signal: AbortSignal.timeout(options.timeoutMs || 120000),
    });
  }

  async function ensureBucket() {
    if (bucketChecked) return;
    try {
      const check = await storageRequest(`bucket/${CDN_BUCKET}`);
      if (check.ok) {
        bucketChecked = true;
        return;
      }
      const create = await storageRequest('bucket', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: CDN_BUCKET,
          name: CDN_BUCKET,
          public: false,
          file_size_limit: MAX_UPLOAD_BYTES,
        }),
      });
      if (create.ok || create.status === 409) {
        bucketChecked = true;
      }
    } catch {
      // Allow retry on next storage operation
    }
  }

  function encodeStorageKey(storageKey) {
    return String(storageKey)
      .split('/')
      .filter(Boolean)
      .map((seg) => encodeURIComponent(seg))
      .join('/');
  }

  async function putObject(storageKey, buffer, contentType = 'application/octet-stream') {
    // Store binaries in Postgres so uploads work even when the Storage API
    // rejects the configured Supabase key (e.g. sb_secret_* without a legacy JWT).
    await query(
      `INSERT INTO shop_runtime.cdn_blobs (storage_key, data, size_bytes, content_type, updated_at)
       VALUES ($1, $2, $3, $4, now())
       ON CONFLICT (storage_key) DO UPDATE
         SET data = EXCLUDED.data,
             size_bytes = EXCLUDED.size_bytes,
             content_type = EXCLUDED.content_type,
             updated_at = now()`,
      [storageKey, buffer, buffer.length, contentType || 'application/octet-stream']
    );
  }

  async function getObject(storageKey) {
    const { rows } = await query(
      `SELECT data, content_type FROM shop_runtime.cdn_blobs WHERE storage_key = $1`,
      [storageKey]
    );
    if (rows[0] && rows[0].data) {
      const buf = Buffer.isBuffer(rows[0].data) ? rows[0].data : Buffer.from(rows[0].data);
      return new Response(buf, {
        status: 200,
        headers: {
          'content-type': rows[0].content_type || 'application/octet-stream',
          'content-length': String(buf.length),
        },
      });
    }
    // Legacy fallback for objects that were uploaded to Supabase Storage earlier.
    const encoded = encodeStorageKey(storageKey);
    return storageRequest(`object/${CDN_BUCKET}/${encoded}`, {
      method: 'GET',
      timeoutMs: 120000,
    });
  }

  async function deleteObject(storageKey) {
    await query(`DELETE FROM shop_runtime.cdn_blobs WHERE storage_key = $1`, [storageKey]);
    const encoded = encodeStorageKey(storageKey);
    const resp = await storageRequest(`object/${CDN_BUCKET}/${encoded}`, {
      method: 'DELETE',
      timeoutMs: 30000,
    }).catch(() => null);
    return !resp || resp.ok || resp.status === 404;
  }

  async function ensureSchema() {
    if (schemaReadyPromise) return schemaReadyPromise;
    schemaReadyPromise = (async () => {
      await query(`CREATE SCHEMA IF NOT EXISTS shop_runtime`);
      await query(`
        CREATE TABLE IF NOT EXISTS shop_runtime.cdn_categories (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          slug TEXT NOT NULL UNIQUE,
          name TEXT NOT NULL,
          description TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )
      `);
      await query(`
        CREATE TABLE IF NOT EXISTS shop_runtime.cdn_files (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          category_slug TEXT NOT NULL REFERENCES shop_runtime.cdn_categories(slug) ON UPDATE CASCADE ON DELETE RESTRICT,
          display_name TEXT NOT NULL,
          filename TEXT NOT NULL,
          storage_key TEXT NOT NULL UNIQUE,
          mime_type TEXT NOT NULL DEFAULT 'application/octet-stream',
          size_bytes BIGINT NOT NULL DEFAULT 0,
          sha256 TEXT NOT NULL DEFAULT '',
          version INTEGER NOT NULL DEFAULT 1,
          is_active BOOLEAN NOT NULL DEFAULT true,
          download_count BIGINT NOT NULL DEFAULT 0,
          uploaded_by TEXT NOT NULL DEFAULT '',
          notes TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          UNIQUE(category_slug, filename)
        )
      `);
      await query(`
        CREATE INDEX IF NOT EXISTS idx_cdn_files_cat_updated
          ON shop_runtime.cdn_files (category_slug, updated_at DESC)
      `);
      await query(`
        CREATE TABLE IF NOT EXISTS shop_runtime.cdn_blobs (
          storage_key TEXT PRIMARY KEY,
          data BYTEA NOT NULL,
          size_bytes BIGINT NOT NULL DEFAULT 0,
          content_type TEXT NOT NULL DEFAULT 'application/octet-stream',
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )
      `);
      await query(`
        CREATE TABLE IF NOT EXISTS shop_runtime.cdn_api_keys (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          name TEXT NOT NULL,
          key_prefix TEXT NOT NULL,
          key_hash TEXT NOT NULL UNIQUE,
          scopes TEXT[] NOT NULL DEFAULT ARRAY['read','write','delete']::TEXT[],
          created_by TEXT NOT NULL DEFAULT '',
          last_used_at TIMESTAMPTZ NULL,
          is_active BOOLEAN NOT NULL DEFAULT true,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )
      `);

      // Seed default categories if table is completely empty
      const { rows: cntRows } = await query(`SELECT COUNT(*)::int AS cnt FROM shop_runtime.cdn_categories`);
      if (!cntRows[0] || cntRows[0].cnt === 0) {
        const defaults = [
          ['loaders', 'Loaders', 'Client loaders & executables (.exe)'],
          ['drivers', 'Drivers', 'Kernel / runtime drivers & components (.sys, .dll)'],
          ['dlls', 'DLL Modules', 'Dynamic libraries & modules (.dll)'],
          ['updates', 'Updates', 'Auto-updater packages & archives (.zip, .rar, .bin)'],
          ['misc', 'Misc', 'General CDN files & configs'],
        ];
        for (const [slug, name, desc] of defaults) {
          await query(
            `INSERT INTO shop_runtime.cdn_categories (slug, name, description)
             VALUES ($1, $2, $3) ON CONFLICT (slug) DO NOTHING`,
            [slug, name, desc]
          );
        }
      }
      await ensureBucket();
    })().catch((err) => {
      schemaReadyPromise = null;
      throw err;
    });
    return schemaReadyPromise;
  }

  function rowToCategory(r) {
    return {
      id: r.id,
      slug: r.slug,
      name: r.name,
      description: r.description || '',
      fileCount: Number(r.file_count || 0),
      totalBytes: Number(r.total_bytes || 0),
      createdAt: r.created_at,
    };
  }

  function rowToFile(r, origin = '') {
    const cleanOrigin = String(origin || '').replace(/\/+$/, '');
    const directPath = `/cdn/f/${encodeURIComponent(r.category_slug)}/${encodeURIComponent(r.filename)}`;
    const idPath = `/cdn/d/${encodeURIComponent(r.id)}/${encodeURIComponent(r.filename)}`;
    return {
      id: r.id,
      category: r.category_slug,
      categoryName: r.category_name || r.category_slug,
      displayName: r.display_name,
      filename: r.filename,
      storageKey: r.storage_key,
      mimeType: r.mime_type || 'application/octet-stream',
      sizeBytes: Number(r.size_bytes || 0),
      sha256: r.sha256 || '',
      version: Number(r.version || 1),
      isActive: r.is_active !== false,
      downloads: Number(r.download_count || 0),
      uploadedBy: r.uploaded_by || '',
      notes: r.notes || '',
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      directPath,
      idPath,
      url: cleanOrigin ? `${cleanOrigin}${directPath}` : directPath,
      idUrl: cleanOrigin ? `${cleanOrigin}${idPath}` : idPath,
    };
  }

  async function listCategories() {
    await ensureSchema();
    const { rows } = await query(`
      SELECT c.id, c.slug, c.name, c.description, c.created_at,
             COUNT(f.id)::int AS file_count,
             COALESCE(SUM(f.size_bytes), 0)::bigint AS total_bytes
        FROM shop_runtime.cdn_categories c
        LEFT JOIN shop_runtime.cdn_files f ON f.category_slug = c.slug
       GROUP BY c.id
       ORDER BY c.name ASC
    `);
    return rows.map(rowToCategory);
  }

  async function createCategory({ name, slug, description = '' }) {
    await ensureSchema();
    const cleanName = sanitizeText(name, 64);
    if (!cleanName) throw new Error('Category name is required.');
    const cleanSlug = sanitizeSlug(slug || cleanName, '');
    if (!cleanSlug) throw new Error('Invalid category slug.');
    const cleanDesc = sanitizeText(description, 200);
    const { rows } = await query(
      `INSERT INTO shop_runtime.cdn_categories (slug, name, description)
       VALUES ($1, $2, $3)
       ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, description = COALESCE(NULLIF(EXCLUDED.description, ''), shop_runtime.cdn_categories.description)
       RETURNING id, slug, name, description, created_at`,
      [cleanSlug, cleanName, cleanDesc]
    );
    return rowToCategory(rows[0]);
  }

  async function updateCategory(slug, { name, description }) {
    await ensureSchema();
    const cleanSlug = sanitizeSlug(slug, '');
    const cleanName = sanitizeText(name, 64);
    const cleanDesc = description !== undefined ? sanitizeText(description, 200) : null;
    if (!cleanSlug || !cleanName) throw new Error('Category slug and name are required.');
    const { rows } = await query(
      `UPDATE shop_runtime.cdn_categories
          SET name = $2,
              description = COALESCE($3, description)
        WHERE slug = $1
        RETURNING id, slug, name, description, created_at`,
      [cleanSlug, cleanName, cleanDesc]
    );
    if (!rows[0]) throw new Error('Category not found.');
    return rowToCategory(rows[0]);
  }

  async function deleteCategory(slug, { force = false } = {}) {
    await ensureSchema();
    const cleanSlug = sanitizeSlug(slug, '');
    if (!cleanSlug) throw new Error('Invalid category slug.');
    const { rows: files } = await query(
      `SELECT id, storage_key FROM shop_runtime.cdn_files WHERE category_slug = $1`,
      [cleanSlug]
    );
    if (files.length > 0 && !force) {
      throw new Error(`Category still contains ${files.length} file(s). Delete files first or pass force=true.`);
    }
    for (const f of files) {
      await deleteObject(f.storage_key).catch(() => {});
      await query(`DELETE FROM shop_runtime.cdn_files WHERE id = $1`, [f.id]);
    }
    const { rowCount } = await query(`DELETE FROM shop_runtime.cdn_categories WHERE slug = $1`, [cleanSlug]);
    if (!rowCount) throw new Error('Category not found.');
    return { deletedSlug: cleanSlug, deletedFiles: files.length };
  }

  async function listFiles({ category = '', search = '', origin = '' } = {}) {
    await ensureSchema();
    const params = [];
    const where = [];
    if (category && category !== 'all') {
      params.push(sanitizeSlug(category, ''));
      where.push(`f.category_slug = $${params.length}`);
    }
    if (search) {
      params.push(`%${sanitizeText(search, 80)}%`);
      where.push(`(f.display_name ILIKE $${params.length} OR f.filename ILIKE $${params.length} OR f.category_slug ILIKE $${params.length} OR f.notes ILIKE $${params.length})`);
    }
    const sql = `
      SELECT f.*, c.name AS category_name
        FROM shop_runtime.cdn_files f
        LEFT JOIN shop_runtime.cdn_categories c ON c.slug = f.category_slug
       ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
       ORDER BY f.updated_at DESC
       LIMIT 500
    `;
    const { rows } = await query(sql, params);
    return rows.map((r) => rowToFile(r, origin));
  }

  async function getFileById(id, origin = '') {
    await ensureSchema();
    if (!/^[0-9a-f-]{36}$/i.test(String(id || ''))) return null;
    const { rows } = await query(
      `SELECT f.*, c.name AS category_name
         FROM shop_runtime.cdn_files f
         LEFT JOIN shop_runtime.cdn_categories c ON c.slug = f.category_slug
        WHERE f.id = $1`,
      [id]
    );
    return rows[0] ? rowToFile(rows[0], origin) : null;
  }

  async function getFileByRoute(categorySlug, filename, origin = '') {
    await ensureSchema();
    const cleanCat = sanitizeSlug(categorySlug, '');
    const cleanFile = sanitizeFilename(filename, '');
    if (!cleanCat || !cleanFile) return null;
    const { rows } = await query(
      `SELECT f.*, c.name AS category_name
         FROM shop_runtime.cdn_files f
         LEFT JOIN shop_runtime.cdn_categories c ON c.slug = f.category_slug
        WHERE f.category_slug = $1 AND lower(f.filename) = lower($2)
        LIMIT 1`,
      [cleanCat, cleanFile]
    );
    return rows[0] ? rowToFile(rows[0], origin) : null;
  }

  async function uploadFile({
    category,
    categoryName,
    filename,
    displayName,
    buffer,
    mimeType = 'application/octet-stream',
    notes = '',
    uploadedBy = 'admin',
    overwrite = true,
    autoCreateCategory = true,
    origin = '',
  }) {
    await ensureSchema();
    if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
      throw new Error('File buffer is empty.');
    }
    if (buffer.length > MAX_UPLOAD_BYTES) {
      throw new Error(`File exceeds maximum size of ${Math.round(MAX_UPLOAD_BYTES / 1024 / 1024)} MB.`);
    }

    const cleanCat = sanitizeSlug(category || 'misc', 'misc');
    const cleanFile = sanitizeFilename(filename, `upload-${Date.now()}.bin`);
    const cleanDisplay = sanitizeText(displayName || cleanFile, 120) || cleanFile;
    const cleanNotes = sanitizeText(notes, 400);
    const hash = sha256Hex(buffer);

    // Ensure category exists
    const { rows: catRows } = await query(
      `SELECT slug, name FROM shop_runtime.cdn_categories WHERE slug = $1`,
      [cleanCat]
    );
    if (!catRows[0]) {
      if (!autoCreateCategory) throw new Error(`Category "${cleanCat}" does not exist.`);
      const label = sanitizeText(categoryName || cleanCat.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()), 64);
      await query(
        `INSERT INTO shop_runtime.cdn_categories (slug, name, description)
         VALUES ($1, $2, '') ON CONFLICT (slug) DO NOTHING`,
        [cleanCat, label]
      );
    }

    const { rows: existingRows } = await query(
      `SELECT * FROM shop_runtime.cdn_files WHERE category_slug = $1 AND lower(filename) = lower($2) LIMIT 1`,
      [cleanCat, cleanFile]
    );
    const existing = existingRows[0] || null;
    if (existing && !overwrite) {
      const err = new Error(`File "${cleanCat}/${cleanFile}" already exists. Pass overwrite=true to replace it.`);
      err.statusCode = 409;
      throw err;
    }

    // Store binary under immutable storage key per file record (overwrite updates in place with x-upsert)
    const storageKey = existing
      ? existing.storage_key
      : `${cleanCat}/${crypto.randomBytes(6).toString('hex')}-${cleanFile}`;

    await putObject(storageKey, buffer, 'application/octet-stream');

    let savedRow;
    if (existing) {
      const { rows } = await query(
        `UPDATE shop_runtime.cdn_files
            SET display_name = $2,
                filename = $3,
                mime_type = $4,
                size_bytes = $5,
                sha256 = $6,
                version = version + 1,
                uploaded_by = $7,
                notes = CASE WHEN $8 <> '' THEN $8 ELSE notes END,
                updated_at = now()
          WHERE id = $1
          RETURNING *`,
        [existing.id, cleanDisplay, cleanFile, mimeType || 'application/octet-stream', buffer.length, hash, sanitizeText(uploadedBy, 120), cleanNotes]
      );
      savedRow = rows[0];
    } else {
      const { rows } = await query(
        `INSERT INTO shop_runtime.cdn_files
          (category_slug, display_name, filename, storage_key, mime_type, size_bytes, sha256, version, is_active, uploaded_by, notes)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 1, true, $8, $9)
         RETURNING *`,
        [cleanCat, cleanDisplay, cleanFile, storageKey, mimeType || 'application/octet-stream', buffer.length, hash, sanitizeText(uploadedBy, 120), cleanNotes]
      );
      savedRow = rows[0];
    }

    return {
      file: rowToFile(savedRow, origin),
      replaced: Boolean(existing),
    };
  }

  async function updateFileMeta(id, { displayName, filename, category, notes, isActive }, origin = '') {
    await ensureSchema();
    const current = await getFileById(id, origin);
    if (!current) {
      const err = new Error('CDN file not found.');
      err.statusCode = 404;
      throw err;
    }
    const nextCat = category !== undefined ? sanitizeSlug(category, current.category) : current.category;
    const nextFile = filename !== undefined ? sanitizeFilename(filename, current.filename) : current.filename;
    const nextDisplay = displayName !== undefined ? (sanitizeText(displayName, 120) || current.displayName) : current.displayName;
    const nextNotes = notes !== undefined ? sanitizeText(notes, 400) : current.notes;
    const nextActive = typeof isActive === 'boolean' ? isActive : current.isActive;

    // Ensure destination category exists
    await query(
      `INSERT INTO shop_runtime.cdn_categories (slug, name, description)
       VALUES ($1, $2, '') ON CONFLICT (slug) DO NOTHING`,
      [nextCat, nextCat.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())]
    );

    const { rows } = await query(
      `UPDATE shop_runtime.cdn_files
          SET category_slug = $2,
              display_name = $3,
              filename = $4,
              notes = $5,
              is_active = $6,
              updated_at = now()
        WHERE id = $1
        RETURNING *`,
      [id, nextCat, nextDisplay, nextFile, nextNotes, nextActive]
    );
    return rowToFile(rows[0], origin);
  }

  async function deleteFile(id) {
    await ensureSchema();
    const current = await getFileById(id);
    if (!current) {
      const err = new Error('CDN file not found.');
      err.statusCode = 404;
      throw err;
    }
    await deleteObject(current.storageKey).catch(() => {});
    await query(`DELETE FROM shop_runtime.cdn_files WHERE id = $1`, [id]);
    return { deletedId: id, filename: current.filename, category: current.category };
  }

  async function recordDownload(id) {
    await query(
      `UPDATE shop_runtime.cdn_files SET download_count = download_count + 1 WHERE id = $1`,
      [id]
    ).catch(() => {});
  }

  // -------------------- API KEYS --------------------
  async function listApiKeys() {
    await ensureSchema();
    const { rows } = await query(
      `SELECT id, name, key_prefix, scopes, created_by, last_used_at, is_active, created_at
         FROM shop_runtime.cdn_api_keys
        ORDER BY created_at DESC`
    );
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      prefix: r.key_prefix,
      scopes: Array.isArray(r.scopes) ? r.scopes : ['read', 'write', 'delete'],
      createdBy: r.created_by || '',
      lastUsedAt: r.last_used_at,
      isActive: r.is_active !== false,
      createdAt: r.created_at,
    }));
  }

  async function createApiKey({ name, scopes, createdBy = 'admin' }) {
    await ensureSchema();
    const cleanName = sanitizeText(name || 'AI Agent Key', 80) || 'AI Agent Key';
    const allowedScopes = ['read', 'write', 'delete'];
    const cleanScopes = Array.isArray(scopes) && scopes.length
      ? scopes.map((s) => String(s).toLowerCase()).filter((s) => allowedScopes.includes(s))
      : ['read', 'write', 'delete'];
    if (!cleanScopes.length) cleanScopes.push('read', 'write');

    const rawKey = `sc_cdn_${crypto.randomBytes(28).toString('hex')}`;
    const prefix = rawKey.slice(0, 15) + '…';
    const keyHash = sha256Hex(rawKey);

    const { rows } = await query(
      `INSERT INTO shop_runtime.cdn_api_keys (name, key_prefix, key_hash, scopes, created_by)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, name, key_prefix, scopes, created_by, last_used_at, is_active, created_at`,
      [cleanName, prefix, keyHash, cleanScopes, sanitizeText(createdBy, 120)]
    );
    const r = rows[0];
    return {
      apiKey: rawKey, // shown once only
      record: {
        id: r.id,
        name: r.name,
        prefix: r.key_prefix,
        scopes: r.scopes,
        createdBy: r.created_by || '',
        lastUsedAt: r.last_used_at,
        isActive: r.is_active !== false,
        createdAt: r.created_at,
      },
    };
  }

  async function revokeApiKey(id) {
    await ensureSchema();
    if (!/^[0-9a-f-]{36}$/i.test(String(id || ''))) {
      throw new Error('Invalid API key ID.');
    }
    const { rowCount } = await query(`DELETE FROM shop_runtime.cdn_api_keys WHERE id = $1`, [id]);
    if (!rowCount) throw new Error('API key not found.');
    return { revokedId: id };
  }

  async function verifyApiKey(rawKey, requiredScope = 'read') {
    if (!rawKey || typeof rawKey !== 'string' || !rawKey.startsWith('sc_cdn_')) return null;
    await ensureSchema();
    const hash = sha256Hex(rawKey.trim());
    const { rows } = await query(
      `SELECT id, name, key_prefix, key_hash, scopes, is_active
         FROM shop_runtime.cdn_api_keys
        WHERE key_hash = $1 AND is_active = true
        LIMIT 1`,
      [hash]
    );
    const rec = rows[0];
    if (!rec) return null;
    const a = Buffer.from(rec.key_hash, 'utf8');
    const b = Buffer.from(hash, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const scopes = Array.isArray(rec.scopes) ? rec.scopes : [];
    if (requiredScope && !scopes.includes(requiredScope)) {
      return { valid: true, forbidden: true, key: rec };
    }
    query(`UPDATE shop_runtime.cdn_api_keys SET last_used_at = now() WHERE id = $1`, [rec.id]).catch(() => {});
    return { valid: true, forbidden: false, key: rec };
  }

  return {
    MAX_UPLOAD_BYTES,
    CDN_BUCKET,
    sanitizeSlug,
    sanitizeFilename,
    ensureSchema,
    listCategories,
    createCategory,
    updateCategory,
    deleteCategory,
    listFiles,
    getFileById,
    getFileByRoute,
    uploadFile,
    updateFileMeta,
    deleteFile,
    getObject,
    recordDownload,
    listApiKeys,
    createApiKey,
    revokeApiKey,
    verifyApiKey,
  };
}

module.exports = { createCdnStore, MAX_UPLOAD_BYTES };
