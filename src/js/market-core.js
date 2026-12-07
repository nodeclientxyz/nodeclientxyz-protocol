// Pure market rules. No DOM, so the gate script can exercise them directly.
export const num = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

export function selectTop(boosts, limit = 10) {
  if (!Array.isArray(boosts)) throw new Error('boost list malformed');
  const best = new Map();
  for (const b of boosts) {
    if (!b || b.chainId !== 'solana' || !b.tokenAddress) continue;
    const kept = best.get(b.tokenAddress);
    if (!kept || (num(b.totalAmount) ?? 0) > (num(kept.totalAmount) ?? 0)) best.set(b.tokenAddress, b);
  }
  return [...best.values()].sort((a, b) => (num(b.totalAmount) ?? 0) - (num(a.totalAmount) ?? 0)).slice(0, limit);
}

// Busiest pair wins. Pairs where the address is the base token come first, because
// priceUsd always describes the base side.
export function pickPair(pairs, address) {
  if (!Array.isArray(pairs) || !pairs.length) return null;
  const mine = pairs.filter((p) => p?.baseToken?.address === address);
  return [...(mine.length ? mine : pairs)].sort((a, b) => (num(b?.volume?.h24) ?? 0) - (num(a?.volume?.h24) ?? 0))[0];
}

export function toRow(address, pair) {
  return {
    address,
    symbol: pair?.baseToken?.symbol || address.slice(0, 4),
    name: pair?.baseToken?.name || '—',
    image: pair?.info?.imageUrl || null,
    url: pair?.url || null,
    price: num(pair?.priceUsd),
    change: num(pair?.priceChange?.h24),
    volume: num(pair?.volume?.h24),
    liquidity: num(pair?.liquidity?.usd),
  };
}

// Rows 2-10: trending minus our own token. The own slot always takes row 1.
export function trendingRows(rows, ownAddress) {
  return rows.filter((r) => !ownAddress || r.address !== ownAddress).slice(0, 9);
}

export function logoChain(...candidates) {
  return candidates.filter((c) => typeof c === 'string' && /^(https:\/\/|assets\/)/.test(c));
}

export const backoff = (failures, base = 2000, cap = 60000) => Math.min(cap, base * 2 ** Math.max(0, failures - 1));

export function price(v) {
  if (v === null) return '—';
  if (v >= 1) return '$' + v.toLocaleString('en-US', { maximumFractionDigits: v >= 1000 ? 0 : 3 });
  if (v === 0) return '$0';
  const places = Math.min(12, Math.ceil(-Math.log10(v)) + 3);
  return '$' + v.toFixed(places);
}
export function money(v) {
  if (v === null) return '—';
  return '$' + new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 }).format(v);
}
export function percent(v) {
  if (v === null) return '—';
  return (v > 0 ? '▲ ' : v < 0 ? '▼ ' : '') + Math.abs(v).toLocaleString('en-US', { maximumFractionDigits: Math.abs(v) >= 100 ? 0 : 2 }) + '%';
}
