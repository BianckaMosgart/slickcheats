'use strict';

function createShopStorage({ url, serviceKey }) {
  const bucket = 'slickcheats-shop';
  async function request(endpoint, options = {}) {
    if (!url || !serviceKey) throw new Error('Supabase Storage is not configured');
    const headers = { apikey: serviceKey, ...options.headers };
    if (!serviceKey.startsWith('sb_secret_')) headers.Authorization = `Bearer ${serviceKey}`;
    return fetch(`${url}/storage/v1/${endpoint}`, { ...options, headers, signal: AbortSignal.timeout(30000) });
  }

  function objectPath(folder, filename) {
    if (!['loaders', 'media'].includes(folder) || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,255}$/.test(filename)) {
      throw new Error('Invalid storage path');
    }
    return `${bucket}/${folder}/${encodeURIComponent(filename)}`;
  }

  return {
    async listLoaders() {
      const files = [];
      for (let offset = 0; ; offset += 100) {
        const response = await request(`object/list/${bucket}`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ prefix: 'loaders', limit: 100, offset, sortBy: { column: 'name', order: 'asc' } }),
        });
        if (!response.ok) throw new Error('Cannot list private downloads');
        const page = await response.json();
        files.push(...page.filter(file => file.id).map(file => file.name));
        if (page.length < 100) return files;
      }
    },
    async put(folder, filename, data, mime) {
      const response = await request(`object/${objectPath(folder, filename)}`, {
        method: 'POST', headers: { 'Content-Type': mime }, body: data,
      });
      if (!response.ok) throw new Error('Supabase Storage upload failed');
    },
    get(folder, filename) {
      return request(`object/${objectPath(folder, filename)}`);
    },
  };
}

module.exports = { createShopStorage };
