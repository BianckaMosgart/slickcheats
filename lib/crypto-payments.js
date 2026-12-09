'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const USDT_ERC20_CONTRACT = '0xdac17f958d2ee523a2206206994597c13d831ec7';

const MIN_CONFIRMATIONS = {
  BTC: 1,
  LTC: 1,
  ETH: 3,
  USDT: 3,
  SOL: 2, // requires 'finalized'
};

// Live spot price cache (60s TTL) via CoinGecko public API with Coinbase fallback
const priceCache = { ts: 0, eur: {} };

async function fetchLiveEurPrices() {
  if (Date.now() - priceCache.ts < 60_000) return priceCache.eur;
  const next = {};
  try {
    const r = await fetch(
      'https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,litecoin,ethereum,solana,tether&vs_currencies=eur',
      { signal: AbortSignal.timeout(6000) }
    );
    if (r.ok) {
      const d = await r.json();
      for (const [symbol, slug] of Object.entries({ BTC: 'bitcoin', LTC: 'litecoin', ETH: 'ethereum', SOL: 'solana', USDT: 'tether' })) {
        const rate = Number(d[slug]?.eur);
        if (rate > 0 && Number.isFinite(rate)) next[symbol] = rate;
      }
    }
  } catch {}

  try {
    const pairs = [
      ['BTC', 'BTC-EUR'],
      ['LTC', 'LTC-EUR'],
      ['ETH', 'ETH-EUR'],
      ['SOL', 'SOL-EUR'],
      ['USDT', 'USDT-EUR'],
    ];
    await Promise.all(
      pairs.filter(([sym]) => !next[sym]).map(async ([sym, pair]) => {
        const resp = await fetch(`https://api.coinbase.com/v2/prices/${pair}/spot`, { signal: AbortSignal.timeout(5000) });
        if (resp.ok) {
          const j = await resp.json();
          const v = parseFloat(j?.data?.amount);
          if (v > 0 && Number.isFinite(v)) next[sym] = v;
        }
      })
    );
  } catch {}

  if (Object.keys(next).length > 0) {
    priceCache.eur = next;
    priceCache.ts = Date.now();
    return next;
  }
  return Date.now() - priceCache.ts < 5 * 60_000 ? priceCache.eur : {};
}

const COIN_META = {
  LTC: { name: 'Litecoin', network: 'Litecoin', decimals: 6, uriPrefix: 'litecoin', explorerTx: 'https://litecoinspace.org/tx/', envKey: 'CRYPTO_ADDR_LTC', minConfirmations: MIN_CONFIRMATIONS.LTC },
  SOL: { name: 'Solana', network: 'Solana', decimals: 5, uriPrefix: 'solana', explorerTx: 'https://solscan.io/tx/', envKey: 'CRYPTO_ADDR_SOL', minConfirmations: MIN_CONFIRMATIONS.SOL },
  USDT: { name: 'USDT (ERC-20)', network: 'Ethereum (ERC-20)', decimals: 4, uriPrefix: 'ethereum', explorerTx: 'https://etherscan.io/tx/', envKey: 'CRYPTO_ADDR_USDT_ERC20', minConfirmations: MIN_CONFIRMATIONS.USDT },
  ETH: { name: 'Ethereum', network: 'Ethereum', decimals: 6, uriPrefix: 'ethereum', explorerTx: 'https://etherscan.io/tx/', envKey: 'CRYPTO_ADDR_ETH', minConfirmations: MIN_CONFIRMATIONS.ETH },
  BTC: { name: 'Bitcoin', network: 'Bitcoin', decimals: 6, uriPrefix: 'bitcoin', explorerTx: 'https://mempool.space/tx/', envKey: 'CRYPTO_ADDR_BTC', minConfirmations: MIN_CONFIRMATIONS.BTC },
};

function readDotEnvFallback() {
  const out = {};
  try {
    const raw = fs.readFileSync(path.join(__dirname, '..', '.env'), 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, '').trim();
    }
  } catch {}
  return out;
}

const DEFAULT_ADDRESSES = {
  CRYPTO_ADDR_LTC: 'LSd7RK11JuRLhtofi2EBqKY8MrnULoZ5jK',
  CRYPTO_ADDR_SOL: 'Cdicb7y2rgPjK4KroJA6RCda15mDgnWAETWZuc6VQc7c',
  CRYPTO_ADDR_USDT_ERC20: '0xd74eaB74711531F1e596bc99d154C844fa0d5157',
  CRYPTO_ADDR_ETH: '0xd74eaB74711531F1e596bc99d154C844fa0d5157',
  CRYPTO_ADDR_BTC: 'bc1q60t6mt99eae4xadcustjv87yw5j2w3tj3r78lk',
};

// Retired wallets that must never receive funds even if an old hosting env var was not updated yet.
const RETIRED_ADDRESSES = new Set([
  'latankcuinwnbbvxfe27wltve9cesgoch3',
  'gnf9a7obqrsqjout2dhr73urcakaqbmq2a3wazmxaz9',
  'gnf9a7obqrsqjout2dhr73urcakcaqbmq2a3wazmxaz9',
  '0x461ffd4c98905c5e4437c043e635eb2352a8bf75',
  '18jstuictmmmgrq4nzcwwabqfttktrzrxd',
]);

function getConfiguredAddresses() {
  const envFile =
    !process.env.CRYPTO_ADDR_LTC ||
    !process.env.CRYPTO_ADDR_SOL ||
    !process.env.CRYPTO_ADDR_USDT_ERC20 ||
    !process.env.CRYPTO_ADDR_ETH ||
    !process.env.CRYPTO_ADDR_BTC
      ? readDotEnvFallback()
      : {};
  const pick = (k) => {
    const raw = String(process.env[k] || envFile[k] || '').replace(/\s+/g, '');
    if (!raw || RETIRED_ADDRESSES.has(raw.toLowerCase())) {
      return DEFAULT_ADDRESSES[k] || '';
    }
    return raw;
  };
  return {
    LTC: pick('CRYPTO_ADDR_LTC'),
    SOL: pick('CRYPTO_ADDR_SOL'),
    USDT: pick('CRYPTO_ADDR_USDT_ERC20') || pick('CRYPTO_ADDR_ETH'),
    ETH: pick('CRYPTO_ADDR_ETH'),
    BTC: pick('CRYPTO_ADDR_BTC'),
  };
}

// Safe amount attribution for shared wallets:
// - exact: within 0.05% or 2 units of the coin's display precision (absorbs float/exchange last-digit rounding)
// - overpaid: up to +5% above invoiced amount (buyer added extra for fees -> valid, auto-fulfilled)
// - underpaid: within -3% below invoiced amount (exchange deducted fee -> flagged clearly to buyer, not auto-fulfilled)
function evaluatePaymentAmount(received, expected, coin = 'LTC') {
  const rec = Number(received);
  const exp = Number(expected);
  if (!Number.isFinite(rec) || !Number.isFinite(exp) || exp <= 0 || rec <= 0) {
    return { valid: false, state: 'invalid' };
  }
  const meta = COIN_META[coin] || COIN_META.LTC;
  const step = Math.pow(10, -meta.decimals);
  const diff = rec - exp;
  const exactTol = Math.max(exp * 0.0005, step * 2);

  if (Math.abs(diff) <= exactTol) {
    return { valid: true, state: 'exact', received: rec, expected: exp };
  }
  if (diff > 0 && diff / exp <= 0.05) {
    return {
      valid: true,
      state: 'overpaid',
      overpayment: Number(diff.toFixed(meta.decimals)),
      received: rec,
      expected: exp,
    };
  }
  if (diff < 0 && Math.abs(diff) / exp <= 0.03) {
    return {
      valid: false,
      state: 'underpaid',
      shortfall: Number(Math.abs(diff).toFixed(meta.decimals)),
      received: rec,
      expected: exp,
    };
  }
  return { valid: false, state: 'unrelated', received: rec, expected: exp };
}

// Compute guaranteed collision-free unique crypto amount across all active pending invoices for the same coin
function computeUniqueAmount(totalEur, eurRate, coin, activeAmountsSet = null) {
  const meta = COIN_META[coin] || COIN_META.LTC;
  const raw = totalEur / (eurRate || 1);
  const step = Math.pow(10, -meta.decimals);

  for (let attempt = 0; attempt < 400; attempt++) {
    const tag = crypto.randomInt(11, 998);
    const candidate = Number((raw + tag * step).toFixed(meta.decimals));
    if (!activeAmountsSet || !activeAmountsSet.has(candidate)) {
      return candidate;
    }
  }
  // Fallback deterministic increment if somehow saturated
  let offset = 1001;
  while (activeAmountsSet && activeAmountsSet.has(Number((raw + offset * step).toFixed(meta.decimals)))) {
    offset++;
  }
  return Number((raw + offset * step).toFixed(meta.decimals));
}

// Esplora checker for BTC & LTC (verifies min confirmations & skips already-used TX hashes)
async function checkEsploraChain(baseUrl, coin, address, expectedAmount, createdAtMs, isTxHashUsed) {
  const minConfs = MIN_CONFIRMATIONS[coin] || 1;
  const [txResp, tipResp] = await Promise.all([
    fetch(`${baseUrl}/address/${encodeURIComponent(address)}/txs`, { signal: AbortSignal.timeout(8000) }),
    fetch(`${baseUrl}/blocks/tip/height`, { signal: AbortSignal.timeout(5000) }).catch(() => null),
  ]);
  if (!txResp.ok) return { found: false };
  const txs = await txResp.json();
  if (!Array.isArray(txs)) return { found: false };
  const tipHeight = tipResp && tipResp.ok ? parseInt(await tipResp.text(), 10) : 0;

  const minEpochSec = Math.floor(createdAtMs / 1000) - 60;
  let underpaidFallback = null;

  for (const tx of txs.slice(0, 25)) {
    if (!tx.txid) continue;
    if (isTxHashUsed && await isTxHashUsed(tx.txid)) continue; // Single-use TX hash enforcement!

    const blockTime = tx.status?.block_time || Math.floor(Date.now() / 1000);
    if (tx.status?.confirmed && blockTime < minEpochSec) continue;

    let receivedSats = 0;
    for (const out of (tx.vout || [])) {
      if (out.scriptpubkey_address === address) receivedSats += Number(out.value || 0);
    }
    const receivedAmt = receivedSats / 1e8;
    const evalAmt = evaluatePaymentAmount(receivedAmt, expectedAmount, coin);
    if (evalAmt.state === 'unrelated' || evalAmt.state === 'invalid') continue;

    const confs = tx.status?.confirmed
      ? (tipHeight > 0 && tx.status.block_height ? Math.max(1, tipHeight - tx.status.block_height + 1) : 1)
      : 0;

    const match = {
      found: true,
      paymentState: evalAmt.state,
      shortfall: evalAmt.shortfall || 0,
      overpayment: evalAmt.overpayment || 0,
      confirmed: evalAmt.valid && confs >= minConfs,
      confirmations: confs,
      minConfirmations: minConfs,
      txHash: tx.txid,
      receivedAmount: receivedAmt,
    };
    if (evalAmt.valid) return match;
    if (!underpaidFallback) underpaidFallback = match;
  }
  return underpaidFallback || { found: false };
}

async function checkEthNative(address, expectedAmount, createdAtMs, isTxHashUsed) {
  const minConfs = MIN_CONFIRMATIONS.ETH;
  const r = await fetch(
    `https://eth.blockscout.com/api/v2/addresses/${encodeURIComponent(address)}/transactions?filter=to`,
    { signal: AbortSignal.timeout(8000) }
  );
  if (!r.ok) return { found: false };
  const data = await r.json();
  const items = Array.isArray(data?.items) ? data.items : [];
  const minMs = createdAtMs - 60_000;
  let underpaidFallback = null;

  for (const tx of items.slice(0, 20)) {
    if (!tx.hash) continue;
    if (isTxHashUsed && await isTxHashUsed(tx.hash)) continue;
    const ts = Date.parse(tx.timestamp);
    if (!Number.isFinite(ts) || ts < minMs) continue;
    if (String(tx.to?.hash || '').toLowerCase() !== address.toLowerCase()) continue;
    if (tx.status !== 'ok') continue;

    const ethVal = Number(BigInt(tx.value || '0')) / 1e18;
    const evalAmt = evaluatePaymentAmount(ethVal, expectedAmount, 'ETH');
    if (evalAmt.state === 'unrelated' || evalAmt.state === 'invalid') continue;

    const confs = Number(tx.confirmations || 0);
    const match = {
      found: true,
      paymentState: evalAmt.state,
      shortfall: evalAmt.shortfall || 0,
      overpayment: evalAmt.overpayment || 0,
      confirmed: evalAmt.valid && confs >= minConfs,
      confirmations: confs,
      minConfirmations: minConfs,
      txHash: tx.hash,
      receivedAmount: ethVal,
    };
    if (evalAmt.valid) return match;
    if (!underpaidFallback) underpaidFallback = match;
  }
  return underpaidFallback || { found: false };
}

async function checkUsdtErc20(address, expectedAmount, createdAtMs, isTxHashUsed) {
  const minConfs = MIN_CONFIRMATIONS.USDT;
  const r = await fetch(
    `https://eth.blockscout.com/api/v2/addresses/${encodeURIComponent(address)}/token-transfers?type=ERC-20&filter=to&token=${USDT_ERC20_CONTRACT}`,
    { signal: AbortSignal.timeout(8000) }
  );
  if (!r.ok) return { found: false };
  const data = await r.json();
  const items = Array.isArray(data?.items) ? data.items : [];
  const minMs = createdAtMs - 60_000;
  let underpaidFallback = null;

  for (const tr of items.slice(0, 20)) {
    const hash = tr.tx_hash || tr.transaction_hash;
    if (!hash) continue;
    if (isTxHashUsed && await isTxHashUsed(hash)) continue;
    const ts = Date.parse(tr.timestamp);
    if (!Number.isFinite(ts) || ts < minMs) continue;
    if (String(tr.to?.hash || '').toLowerCase() !== address.toLowerCase()) continue;

    const dec = Number(tr.total?.decimals || 6);
    const val = Number(tr.total?.value || 0) / Math.pow(10, dec);
    const evalAmt = evaluatePaymentAmount(val, expectedAmount, 'USDT');
    if (evalAmt.state === 'unrelated' || evalAmt.state === 'invalid') continue;

    // Fetch TX details to verify actual confirmation count (>= 3)
    let confs = 0;
    try {
      const txR = await fetch(`https://eth.blockscout.com/api/v2/transactions/${encodeURIComponent(hash)}`, { signal: AbortSignal.timeout(5000) });
      if (txR.ok) {
        const txD = await txR.json();
        confs = Number(txD?.confirmations || 0);
      }
    } catch {}

    const match = {
      found: true,
      paymentState: evalAmt.state,
      shortfall: evalAmt.shortfall || 0,
      overpayment: evalAmt.overpayment || 0,
      confirmed: evalAmt.valid && confs >= minConfs,
      confirmations: confs,
      minConfirmations: minConfs,
      txHash: hash,
      receivedAmount: val,
    };
    if (evalAmt.valid) return match;
    if (!underpaidFallback) underpaidFallback = match;
  }
  return underpaidFallback || { found: false };
}

async function solanaRpcCall(method, params) {
  const endpoints = [
    process.env.SOLANA_RPC_URL ? String(process.env.SOLANA_RPC_URL).trim() : '',
    'https://api.mainnet-beta.solana.com',
    'https://solana-rpc.publicnode.com',
  ].filter(Boolean);
  const tried = new Set();
  for (const rpcUrl of endpoints) {
    if (tried.has(rpcUrl)) continue;
    tried.add(rpcUrl);
    try {
      const resp = await fetch(rpcUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
        signal: AbortSignal.timeout(8000),
      });
      if (!resp.ok) continue;
      const json = await resp.json();
      if (json && !json.error && json.result !== undefined) {
        return json.result;
      }
    } catch {}
  }
  return null;
}

async function checkSolana(address, expectedAmount, createdAtMs, isTxHashUsed) {
  const minConfs = MIN_CONFIRMATIONS.SOL;
  const sigs = await solanaRpcCall('getSignaturesForAddress', [address, { limit: 15 }]);
  if (!Array.isArray(sigs)) return { found: false };
  const minSec = Math.floor(createdAtMs / 1000) - 60;
  let underpaidFallback = null;

  for (const s of sigs) {
    if (s.err || !s.signature) continue;
    if (isTxHashUsed && await isTxHashUsed(s.signature)) continue;
    if (!Number.isFinite(s.blockTime) || s.blockTime < minSec) continue;

    const res = await solanaRpcCall('getTransaction', [s.signature, { encoding: 'jsonParsed', maxSupportedTransactionVersion: 0 }]);
    if (!res?.meta || res.meta.err) continue;

    const keys = (res.transaction?.message?.accountKeys || []).map((k) => (typeof k === 'string' ? k : k.pubkey));
    const idx = keys.indexOf(address);
    if (idx === -1) continue;
    const deltaLamports = (res.meta?.postBalances?.[idx] || 0) - (res.meta?.preBalances?.[idx] || 0);
    const solVal = deltaLamports / 1e9;

    const evalAmt = evaluatePaymentAmount(solVal, expectedAmount, 'SOL');
    if (evalAmt.state === 'unrelated' || evalAmt.state === 'invalid') continue;

    // Require 'finalized' on Solana to avoid rollback
    const isFinalized = s.confirmationStatus === 'finalized';
    const confs = isFinalized ? 2 : (s.confirmationStatus === 'confirmed' ? 1 : 0);

    const match = {
      found: true,
      paymentState: evalAmt.state,
      shortfall: evalAmt.shortfall || 0,
      overpayment: evalAmt.overpayment || 0,
      confirmed: evalAmt.valid && isFinalized,
      confirmations: confs,
      minConfirmations: minConfs,
      txHash: s.signature,
      receivedAmount: solVal,
    };
    if (evalAmt.valid) return match;
    if (!underpaidFallback) underpaidFallback = match;
  }
  return underpaidFallback || { found: false };
}

async function checkBlockchainPayment(invoice, { isTxHashUsed = null } = {}) {
  try {
    const { coin, address, expectedAmount, createdAt } = invoice;
    if (!address || !expectedAmount) return { found: false };
    if (coin === 'LTC') return await checkEsploraChain('https://litecoinspace.org/api', 'LTC', address, expectedAmount, createdAt, isTxHashUsed);
    if (coin === 'BTC') return await checkEsploraChain('https://mempool.space/api', 'BTC', address, expectedAmount, createdAt, isTxHashUsed);
    if (coin === 'ETH') return await checkEthNative(address, expectedAmount, createdAt, isTxHashUsed);
    if (coin === 'USDT') return await checkUsdtErc20(address, expectedAmount, createdAt, isTxHashUsed);
    if (coin === 'SOL') return await checkSolana(address, expectedAmount, createdAt, isTxHashUsed);
    return { found: false };
  } catch {
    return { found: false };
  }
}

module.exports = {
  COIN_META,
  MIN_CONFIRMATIONS,
  evaluatePaymentAmount,
  fetchLiveEurPrices,
  getConfiguredAddresses,
  computeUniqueAmount,
  checkBlockchainPayment,
};
