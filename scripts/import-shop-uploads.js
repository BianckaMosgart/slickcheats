'use strict';

const { readdir, readFile } = require('node:fs/promises');
const { extname, resolve, join } = require('node:path');
const { createShopStorage } = require('../lib/shop-storage');

const mediaTypes = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif' };
const loaderTypes = new Set(['.zip', '.exe', '.rar', '.7z', '.pdf']);

async function main() {
  const [directory, projectUrl] = process.argv.slice(2);
  if (!directory || !projectUrl || projectUrl !== process.env.SUPABASE_URL) {
    throw new Error('Usage: node scripts/import-shop-uploads.js <uploads-directory> <same Supabase URL as the environment>');
  }
  const storage = createShopStorage({
    url: projectUrl.replace(/\/+$/, ''),
    serviceKey: process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY,
  });
  const root = resolve(directory);
  for (const folder of ['loaders', 'media']) {
    let count = 0;
    const entries = await readdir(join(root, folder), { withFileTypes: true }).catch(error => {
      if (error.code === 'ENOENT') return [];
      throw error;
    });
    for (const file of entries) {
      if (!file.isFile()) continue;
      const extension = extname(file.name).toLowerCase();
      const type = folder === 'media' ? mediaTypes[extension] : loaderTypes.has(extension) && 'application/octet-stream';
      if (!type) continue;
      const data = await readFile(join(root, folder, file.name));
      const existing = await storage.get(folder, file.name);
      if (existing.ok) {
        if (!data.equals(Buffer.from(await existing.arrayBuffer()))) throw new Error('A destination object has different content');
      } else if (existing.status === 404) {
        await storage.put(folder, file.name, data, type);
      } else {
        throw new Error('Unable to verify an existing storage object');
      }
      count++;
    }
    console.log(`${folder}: ${count} files verified`);
  }
}

main().catch(error => {
  console.error(error.code || error.message);
  process.exitCode = 1;
});
