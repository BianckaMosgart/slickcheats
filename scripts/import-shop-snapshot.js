'use strict';

const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { createDatabase } = require('../lib/db');

const tables = ['invoices', 'shopping_carts', 'webhook_events', 'used_tx_hashes', 'security_audit_logs'];

async function main() {
  const snapshot = process.argv[2];
  if (!snapshot) throw new Error('Usage: node scripts/import-shop-snapshot.js <verified SQLite backup>');
  const source = new DatabaseSync(path.resolve(snapshot), { readOnly: true });
  const target = createDatabase({});
  try {
    await target.runTx(async () => {
      for (const table of tables) {
        const { rows } = await target.query(
          'SELECT column_name FROM information_schema.columns WHERE table_schema=$1 AND table_name=$2 ORDER BY ordinal_position',
          ['shop_runtime', table]
        );
        if (!rows.length) throw new Error('Apply shop_runtime.sql first');
        const columns = rows.map(row => row.column_name).filter(column => !(table === 'security_audit_logs' && column === 'id'));
        if (columns.some(column => !/^[a-z_]+$/.test(column))) throw new Error('Unexpected schema column');
        const identifiers = columns.join(', ');
        const placeholders = columns.map((_, n) => '$' + (n + 1)).join(', ');
        const id = { invoices: 'order_id', shopping_carts: 'session_id', webhook_events: 'event_id', used_tx_hashes: 'tx_hash' }[table];
        const changes = columns.filter(column => column !== id).map(column => `${column}=excluded.${column}`).join(', ');
        const conflict = id ? `ON CONFLICT (${id}) DO UPDATE SET ${changes}` : '';
        if (!id) {
          const prior = await target.query('SELECT 1 FROM shop_runtime.security_audit_logs LIMIT 1');
          if (prior.rowCount) throw new Error('Audit records already exist; import must run on a stopped, unused target');
        }
        let count = 0;
        for (const row of source.prepare(`SELECT ${identifiers} FROM ${table}`).iterate()) {
          await target.query(`INSERT INTO shop_runtime.${table} (${identifiers}) VALUES (${placeholders}) ${conflict}`, columns.map(column => row[column]));
          count++;
        }
        console.log(`${table}: ${count} rows`);
      }
    });
  } finally {
    source.close();
    await target.close();
  }
}

main().catch(error => {
  console.error(error.code || error.message);
  process.exitCode = 1;
});
