'use strict';

const { AsyncLocalStorage } = require('node:async_hooks');
const { Pool } = require('pg');

function createDatabase({ SUPABASE_URL, SUPABASE_SERVICE_KEY, connectionString = process.env.SUPABASE_DATABASE_URL, pool: injectedPool }) {
  if (!connectionString && !injectedPool) {
    throw new Error('SUPABASE_DATABASE_URL is required. Apply supabase/shop_runtime.sql before starting the shop.');
  }
  const pool = injectedPool || new Pool({ connectionString, max: 4, connectionTimeoutMillis: 5000 });
  pool.on?.('error', (err) => console.error('[Shop database pool]', err.code || err.name));
  const transaction = new AsyncLocalStorage();

  function query(sql, params = []) {
    return (transaction.getStore() || pool).query(sql, params);
  }

  async function runTx(work) {
    if (transaction.getStore()) return work();
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await transaction.run(client, work);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  }

  const hasSupabaseService = Boolean(SUPABASE_URL && SUPABASE_SERVICE_KEY && !SUPABASE_SERVICE_KEY.startsWith('sb_publishable_'));

  async function sbServiceReq(endpoint, { method = 'POST', body, prefer, parseResponse = false } = {}) {
    if (!hasSupabaseService) return { ok: false, skipped: true };
    try {
      const headers = {
        apikey: SUPABASE_SERVICE_KEY,
        Authorization: `Bearer ${SUPABASE_SERVICE_KEY}`,
        'Content-Type': 'application/json',
      };
      if (prefer) headers.Prefer = prefer;
      const r = await fetch(`${SUPABASE_URL}/rest/v1${endpoint}`, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(5000),
      });
      return { ok: r.ok, status: r.status, data: parseResponse ? await r.json() : null };
    } catch {
      return { ok: false };
    }
  }

  return { query, runTx, sbServiceReq, close: () => pool.end() };
}

module.exports = { createDatabase };
