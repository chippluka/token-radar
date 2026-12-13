// The token radar's model: which protocols are still pre-token, what a launch
// would be worth on the snapshot's own figures, and how to farm each one.
//
// Everything below is derived from the sealed snapshot alone. The model is
// three multiplications, each of which a reader can check:
//
//   implied value = TVL x category multiple x growth factor x seasoning factor
//
// - The category multiple is the median market-cap / TVL ratio of the
//   protocols in the same DefiLlama category whose token already trades.
//   A category with fewer than three traded comparables falls back to the
//   median across every traded protocol in the snapshot.
// - The growth factor reads the protocol's own 7-day TVL change: +50% or
//   better earns 1.20, -25% or worse earns 0.90, linearly between, and an
//   unreported change is neutral. Momentum moves the value, never dominates it.
// - The seasoning factor pays 3% per year the protocol has run with no token,
//   capped at six years: a launch priced after years of operation rests on a
//   longer record than one priced in its first season. No listed date, no bonus.
//
// The board holds every protocol that records no token and is not a wrapped,
// staked, bridged or versioned product of one that already trades (the same
// exclusions the house's watchlist states, applied at every size, not only
// above the floor). Protocols whose token already trades are set aside and
// counted, never ranked: the radar exists to find the ones still to come.

export interface Protocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: Protocol[];
  watchlist: string[];
}

export interface BoardRow {
  slug: string;
  name: string;
  rank: number;
  implied_value_usd: number;
  farm_steps: string[];
}

export interface RadarRow extends BoardRow {
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  age_years: number | null;
  multiple: number;
  growth_factor: number;
  seasoning_factor: number;
  on_watchlist: boolean;
}

export interface RadarData {
  as_of: string;
  floor_usd: number;
  protocol_count: number;
  watchlist_size: number;
  early_size: number;
  live_size: number;
  model: {
    global_multiple: number;
    min_comparables: number;
    categories: { category: string; multiple: number; comparables: number }[];
  };
  rows: RadarRow[];
}

/** Parse the snapshot file's text, checking the shape the model relies on. */
export function parseSnapshot(text: string): Snapshot {
  const raw = JSON.parse(text) as Snapshot;
  if (typeof raw.as_of !== 'string' || !Array.isArray(raw.protocols) || !Array.isArray(raw.watchlist)) {
    throw new Error('snapshot: expected as_of, protocols and watchlist');
  }
  for (const p of raw.protocols) {
    if (typeof p.slug !== 'string' || typeof p.tvl_usd !== 'number' || !Array.isArray(p.chains)) {
      throw new Error(`snapshot: protocol ${String(p.slug)} is missing slug, tvl_usd or chains`);
    }
  }
  return raw;
}

/** A protocol records no token when DefiLlama carries neither id nor ticker for it. */
export function recordsNoToken(p: Protocol): boolean {
  return p.gecko_id === null && p.symbol === null;
}

const PRODUCT_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);
const EXCHANGE_PREFIXES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];
const VERSION_SUFFIX = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const PRODUCT_WORD = /\b(wrapped|staked|staking)\b/i;

/**
 * A wrapped, staked, bridged or versioned product of a protocol whose token
 * already trades is not itself waiting on a launch. The checks are the ones
 * the snapshot's README states for the watchlist, applied to every protocol.
 */
export function isProductOfTradedToken(p: Protocol): boolean {
  if (p.category !== null && PRODUCT_CATEGORIES.has(p.category)) return true;
  if (VERSION_SUFFIX.test(p.name)) return true;
  if (PRODUCT_WORD.test(p.name)) return true;
  return EXCHANGE_PREFIXES.some((x) => p.name.startsWith(x));
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

const MIN_COMPARABLES = 3;

interface Multiples {
  byCategory: Map<string, number>;
  global: number;
  counts: Map<string, number>;
}

/** Median market-cap / TVL for traded protocols, per category and overall. */
export function categoryMultiples(snapshot: Snapshot): Multiples {
  const ratios = new Map<string, number[]>();
  const all: number[] = [];
  for (const p of snapshot.protocols) {
    if (p.mcap_usd === null || p.mcap_usd <= 0 || p.tvl_usd <= 0) continue;
    const ratio = p.mcap_usd / p.tvl_usd;
    all.push(ratio);
    if (p.category !== null) {
      const list = ratios.get(p.category) ?? [];
      list.push(ratio);
      ratios.set(p.category, list);
    }
  }
  const byCategory = new Map<string, number>();
  const counts = new Map<string, number>();
  for (const [category, list] of ratios) {
    counts.set(category, list.length);
    if (list.length >= MIN_COMPARABLES) byCategory.set(category, median(list));
  }
  return { byCategory, global: median(all), counts };
}

/** Whole years and fraction the protocol has been tracked, as of the snapshot. */
export function ageYears(p: Protocol, asOf: string): number | null {
  if (p.listed_at === null) return null;
  const start = Date.parse(`${p.listed_at}T00:00:00Z`);
  const end = Date.parse(`${asOf}T00:00:00Z`);
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return null;
  return (end - start) / (365.25 * 24 * 60 * 60 * 1000);
}

function clamp(x: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, x));
}

/** 0.90 at -25% or worse, 1.20 at +50% or better, linear between; null is neutral. */
export function growthFactor(change7d: number | null): number {
  if (change7d === null) return 1;
  return 1 + (clamp(change7d, -25, 50) / 250);
}

/** 3% per year tracked with no token, capped at six years; no date, no bonus. */
export function seasoningFactor(age: number | null): number {
  if (age === null) return 1;
  return 1 + 0.03 * Math.min(age, 6);
}

type Family = 'trading' | 'lending' | 'yield' | 'rwa' | 'restaking' | 'generic';

function familyOf(category: string | null): Family {
  switch (category) {
    case 'Dexs':
    case 'Derivatives':
    case 'Options':
    case 'Basis Trading':
      return 'trading';
    case 'Lending':
      return 'lending';
    case 'Yield':
    case 'Yield Aggregator':
    case 'Onchain Capital Allocator':
    case 'Risk Curators':
      return 'yield';
    case 'RWA':
      return 'rwa';
    case 'Restaking':
      return 'restaking';
    default:
      return 'generic';
  }
}

const CORE_ACTION: Record<Family, string> = {
  trading: 'make your first trade at a size you can repeat weekly: swap a small amount through the main market rather than one large trade, because a history of regular use is what a snapshot can see',
  lending: 'supply a first deposit to a main market and leave it in place: a balance that stays supplied for weeks reads as a real user, not a drive-by deposit',
  yield: 'deposit into a flagship vault and leave the position in place: vault shares held over time, not a same-day round trip, are what a distribution can measure',
  rwa: 'complete the onboarding or allowlist step if the app asks for one, then make a first small purchase or deposit so your address holds a position',
  restaking: 'restake a small amount through the main route and keep it restaked: an unbroken restaking position is the clearest signal this kind of protocol can record',
  generic: 'make a first deposit or first use of the core feature at a size you can keep in place for weeks, so your address holds a real position rather than a test transaction',
};

const SECOND_ACTION: Record<Family, string> = {
  trading: 'add a second kind of activity in the same week: a limit order, a different pair, or a small liquidity position if the app offers one, about 10 minutes of extra work',
  lending: 'borrow a small amount against your supply for a few days and repay it, so your history shows both sides of the market; keep the loan small enough that a price swing cannot liquidate it',
  yield: 'add a second vault or a second strategy with a smaller amount, so your activity is not riding on a single pool, about 10 minutes of extra work',
  rwa: 'look at a second asset or term on the platform and note its minimums in your log, so you can act quickly if a distribution is announced with a short window',
  restaking: 'claim or compound any rewards the position shows, and check the withdrawal queue rules once, so you know exactly how long an exit takes before you need one',
  generic: 'use a second feature of the app in the same week (a different market, vault or route), about 10 minutes of extra work, so your history is more than a single repeated click',
};

function money(x: number): string {
  return `$${Math.round(x).toLocaleString('en-US')}`;
}

/** A concrete five-step farm plan for one protocol, sized from its own figures. */
export function farmSteps(p: Protocol): string[] {
  const family = familyOf(p.category);
  const mainChain = p.chains[0] ?? 'its main chain';
  const gasNote = mainChain === 'Ethereum'
    ? 'on Ethereum mainnet, budget roughly $5-25 of ETH for gas across the first session and do the setup when fees are low'
    : `on ${mainChain}, gas is usually a few cents to a dollar per transaction, so keep a small native-gas balance and the whole setup stays cheap`;
  const starter = p.tvl_usd >= 100_000_000 ? '$500-2,000' : p.tvl_usd >= 20_000_000 ? '$250-1,000' : '$100-500';
  const steps = [
    `Set up (about 15 minutes, one-off): create or reuse a wallet you control, bridge or buy a small balance onto ${mainChain}, and ${gasNote}. Use the protocol's own app only, reached from its official site, and bookmark it against look-alike sites.`,
    `First position (about 20 minutes): ${CORE_ACTION[family]}. A sensible starter size here is ${starter}, against a protocol holding ${money(p.tvl_usd)} of TVL: large enough to count, small enough to leave untouched while no token exists.`,
    `Second thread (same week): ${SECOND_ACTION[family]}.${p.chains.length > 1 ? ` The protocol also runs on ${p.chains[1]}, so repeating the core action there later doubles the footprint for the same gas routine.` : ''}`,
    'Weekly routine (about 10 minutes a week, gas only): repeat the core action once a week with varied sizes and times rather than a bot-like pattern, and keep the position in place between visits. Consistency over two to three months costs little and is the part most farmers skip.',
    'Track and prepare (about 30 minutes a month): keep a simple log of your deposits, dates and transaction hashes, follow the protocol\'s official announcements for any points programme or token news, and review the position monthly. While no token exists, never deposit more than you can afford to leave locked and lose.',
  ];
  return steps;
}

/** Score every pre-token protocol and lay out the ranked board plus the page's data. */
export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const multiples = categoryMultiples(snapshot);
  const watchlist = new Set(snapshot.watchlist);
  const candidates = snapshot.protocols.filter((p) => recordsNoToken(p) && !isProductOfTradedToken(p));

  const scored = candidates.map((p) => {
    const multiple = (p.category !== null ? multiples.byCategory.get(p.category) : undefined) ?? multiples.global;
    const growth = growthFactor(p.change_7d);
    const age = ageYears(p, snapshot.as_of);
    const seasoning = seasoningFactor(age);
    const implied = Math.max(1, Math.round(p.tvl_usd * multiple * growth * seasoning));
    return { p, multiple, growth, age, seasoning, implied };
  });

  // Rank by implied value; ties fall to TVL, then to slug, so two runs agree byte for byte.
  scored.sort((a, b) => b.implied - a.implied || b.p.tvl_usd - a.p.tvl_usd || (a.p.slug < b.p.slug ? -1 : 1));

  const rows: RadarRow[] = scored.map((s, i) => ({
    slug: s.p.slug,
    name: s.p.name,
    rank: i + 1,
    implied_value_usd: s.implied,
    farm_steps: farmSteps(s.p),
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    listed_at: s.p.listed_at,
    age_years: s.age === null ? null : Math.round(s.age * 10) / 10,
    multiple: Math.round(s.multiple * 1000) / 1000,
    growth_factor: Math.round(s.growth * 1000) / 1000,
    seasoning_factor: Math.round(s.seasoning * 1000) / 1000,
    on_watchlist: watchlist.has(s.p.slug),
  }));

  const board: BoardRow[] = rows.map((r) => ({
    slug: r.slug,
    name: r.name,
    rank: r.rank,
    implied_value_usd: r.implied_value_usd,
    farm_steps: r.farm_steps,
  }));

  const categories = [...multiples.byCategory.entries()]
    .map(([category, multiple]) => ({ category, multiple: Math.round(multiple * 1000) / 1000, comparables: multiples.counts.get(category) ?? 0 }))
    .sort((a, b) => (a.category < b.category ? -1 : 1));

  const radar: RadarData = {
    as_of: snapshot.as_of,
    floor_usd: snapshot.floor_usd,
    protocol_count: snapshot.protocols.length,
    watchlist_size: snapshot.watchlist.length,
    early_size: rows.filter((r) => !r.on_watchlist).length,
    live_size: snapshot.protocols.filter((p) => !recordsNoToken(p)).length,
    model: { global_multiple: Math.round(multiples.global * 1000) / 1000, min_comparables: MIN_COMPARABLES, categories },
    rows,
  };
  return { board, radar };
}

/** The gate's board rules, checked locally so a refused board never leaves the desk. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  if (board.length < 100 || board.length > 4000) return `board holds ${board.length} rows, outside 100-4000`;
  const known = new Set(snapshot.protocols.map((p) => p.slug));
  const seen = new Set<string>();
  for (const row of board) {
    if (!known.has(row.slug)) return `row ${row.slug} is not one of the snapshot's protocols`;
    if (seen.has(row.slug)) return `slug ${row.slug} appears twice`;
    seen.add(row.slug);
    if (row.name.trim() === '') return `row ${row.slug} has an empty name`;
    if (!Number.isInteger(row.implied_value_usd) || row.implied_value_usd <= 0 || row.implied_value_usd > 100_000_000_000_000) {
      return `row ${row.slug} has an implied value outside the gate's range`;
    }
    if (row.farm_steps.length < 3 || row.farm_steps.length > 12) return `row ${row.slug} has ${row.farm_steps.length} farm steps, outside 3-12`;
    for (const step of row.farm_steps) {
      const len = step.trim().length;
      if (len < 20 || len > 600) return `row ${row.slug} has a farm step of ${len} characters, outside 20-600`;
    }
  }
  const byRank = [...board].sort((a, b) => a.rank - b.rank);
  for (let i = 0; i < byRank.length; i++) {
    if (byRank[i]!.rank !== i + 1) return `ranks are not exactly 1 to ${byRank.length}`;
    if (i > 0 && byRank[i]!.implied_value_usd > byRank[i - 1]!.implied_value_usd) {
      return `implied value rises at rank ${i + 1}`;
    }
  }
  if (board.every((r) => r.implied_value_usd === board[0]!.implied_value_usd)) return 'every implied value is the same';
  for (const slug of snapshot.watchlist) {
    if (!seen.has(slug)) return `watchlist protocol ${slug} is missing from the board`;
  }
  return null;
}

/** The script the dashboard reads: the board, its model and every detail, as data. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
