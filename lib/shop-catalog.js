'use strict';

const badges = { Undetected: 'st-undetected', Updating: 'st-maintenance', Testing: 'st-testing', Risky: 'st-down', Maintenance: 'st-maintenance' };

async function readShopCatalog(query) {
  const { rows } = await query(`
    SELECT p.id, p.route, p.name, p.description, p.thumbnail_url, p.software_status, p.status,
           c.name AS category, c.image_url AS category_image, t.id AS tier_id,
           t.external_id, t.label, t.price_eur
    FROM public.products p
    JOIN public.product_tiers t ON t.product_id = p.id AND t.price_eur > 0
    LEFT JOIN public.categories c ON c.id = p.category_id
    WHERE p.status <> 'Hidden' AND p.route ~ '^/store/[^/]+/[^/]+/$'
    ORDER BY COALESCE(c.display_order, 999), p.display_order, p.id, t.display_order, t.price_eur, t.id
  `);
  const catalog = Object.create(null);
  const games = new Map();
  for (const row of rows) {
    const slug = row.route.split('/')[2];
    const rawProdImg = String(row.thumbnail_url || '').trim();
    const isLegacyProdImg = /\/(disconnect-fortnite|fortnite-external)\.png(\?|$)|\/temporary-spoofer\.svg(\?|$)/i.test(rawProdImg);
    const defaultProdImg = slug === 'fortnite'
      ? '/assets/products/fortnite-external-box.webp?v=6'
      : (slug === 'valorant'
        ? '/assets/products/valorant-vgc-internal.svg?v=1'
        : (slug === 'spoofers' ? '/assets/products/temporary-spoofer-box.webp?v=2' : ''));
    const resolvedProdImg = (!rawProdImg || isLegacyProdImg) ? (defaultProdImg || rawProdImg) : rawProdImg;
    const swStatus = String(row.software_status || '').trim();
    const isBuyable = row.status === 'Active' && !['Updating', 'Maintenance', 'Offline'].includes(swStatus);
    const prod = catalog[row.route] ||= {
      title: row.name, image: resolvedProdImg, currency: 'EUR',
      available: isBuyable, softwareStatus: row.software_status,
      description: row.description, variants: Object.create(null),
    };
    const id = row.external_id || row.tier_id;
    prod.variants[id] ||= { id, label: row.label, price: Number(row.price_eur) };
    if (!games.has(slug)) {
      const name = row.category || slug;
      const defaultCatImg = slug === 'fortnite'
        ? '/assets/products/cat-fortnite-banner.webp?v=1'
        : (slug === 'valorant'
          ? '/assets/products/cat-valorant.svg?v=1'
          : (slug === 'spoofers'
            ? '/assets/products/cat-spoofers-banner.webp?v=1'
            : (slug === 'rob-run' ? '/assets/products/cat-robrun.svg?v=1' : '')));
      const rawCatImg = String(row.category_image || '').trim();
      const isLegacyCatImg = /\/cat-(fortnite|robrun)\.png(\?|$)/i.test(rawCatImg);
      const resolvedCatImg = (!rawCatImg || isLegacyCatImg)
        ? (defaultCatImg || row.thumbnail_url)
        : rawCatImg;
      games.set(slug, { n: name, u: `/store/${slug}/`, i: resolvedCatImg, s: name.toLowerCase() });
    }
  }
  const products = Object.entries(catalog).map(([route, prod]) => {
    const price = Math.min(...Object.values(prod.variants).map(tier => tier.price));
    return {
      n: prod.title, u: route, i: prod.image, p: `€${price.toFixed(2)}`, o: '', h: false,
      k: 'Game software', s: prod.title.toLowerCase(), t: badges[prod.softwareStatus] || 'st-maintenance',
      l: prod.softwareStatus,
    };
  });
  return { catalog, index: { games: [...games.values()], products } };
}

module.exports = { readShopCatalog };
