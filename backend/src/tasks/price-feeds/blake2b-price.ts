import { query } from '../../utils/axios-query';

/**
 * The fiat price of the BLAKE2b chain's coin (BTCB2), the way Lightning Fork's
 * dashboard gets it.
 *
 * BTCB2 trades on NonKYC, and its dollar market there is XBT_USDT (NonKYC
 * renamed the coin's ticker from BTCB2 to XBT on 2026-12-01; the market and its
 * history are the same), so that pair's last trade is the dollar price; USDT is
 * treated as a dollar. The old BTCB2_ symbols are not asked for, since NonKYC
 * could give them to another coin, and a market reply counts only if it names
 * the coin as "Bitcoin Blake2B". It is not XBT_BTC times an outside BTC price,
 * the obvious construction: a thin BTC market can drift a few percent from the
 * wider market, and multiplying by an outside price counts that gap twice.
 * While NonKYC cannot be read, or has paused the market, CoinCodex's price for
 * the coin stands in (BTCB21 there, shown as XBT; its own "BTCB2" is another
 * coin, so the slug is checked).
 * Other currencies borrow a conversion from Coingecko's rate table, the ratio
 * of its BTC-in-currency quote to its BTC-in-dollars quote, which cancels BTC
 * out, so what bitcoin on the other chain is worth cannot reach the result.
 *
 * History comes from NonKYC's hourly candles for the pair, which reach back to
 * its listing on 2026-09-05. Until the Neoxa exchange was breached and closed
 * at the end of November 2026, BTCB2 was priced from Neoxa, whose history
 * reached back to 2026-09-01; hours already recorded from it are kept.
 */

export const NONKYC_MARKET_URL = 'https://api.nonkyc.io/api/v2/market/getbysymbol/XBT_USDT';
export const NONKYC_SYMBOL = 'XBT/USDT';
/** The coin's name in NonKYC's market reply, compared without regard to case. */
export const NONKYC_COIN_NAME = 'Bitcoin Blake2B';
export const COINCODEX_URL = 'https://coincodex.com/api/coincodex/get_coin/BTCB21';
export const COINCODEX_SLUG = 'bitcoin-blake2b';
export const COINGECKO_RATES_URL = 'https://api.coingecko.com/api/v3/exchange_rates';

/** BTCB2's first listing, 2026-09-01: where the history asked for starts. */
export const LISTING_TIME = 1788220800;

/** How many hours one request for candles covers. */
export const CANDLES_WINDOW_HOURS = 1000;

/**
 * NonKYC's hourly candles for XBT_USDT from `from` to `to` (seconds). Without
 * firstDataRequest, NonKYC answers for that window; with it, it answers the
 * newest countBack hours whatever the window, which would leave out the
 * earliest hours once there are more of them than that.
 */
export function nonKYCCandlesUrl(from: number, to: number): string {
  return `https://api.nonkyc.io/api/v2/market/candles?symbol=XBT_USDT&resolution=60&from=${from}&to=${to}&countBack=${CANDLES_WINDOW_HOURS}`;
}

/** The windows from the listing to `now` (seconds), oldest first. */
export function candleWindows(now: number): { from: number, to: number }[] {
  const out: { from: number, to: number }[] = [];
  for (let from = LISTING_TIME; from < now; from += CANDLES_WINDOW_HOURS * 3600) {
    out.push({ from, to: Math.min(now, from + CANDLES_WINDOW_HOURS * 3600) });
  }
  return out;
}

/**
 * The first block of the BLAKE2b chain that the SHA256 chain does not share,
 * which tells the two apart, and the first height where they differ, whose
 * time is when BTCB2 became a coin of its own.
 */
export const BLAKE2B_MARKER = {
  height: 961640,
  hash: '0000000000000050c1e5f69672f459293be14f46e5a494e7a8c8541396f18eeb',
};
export const FORK_HEIGHT = 961632;

/** A traded price, or null: a pair that has never traded reports zero. */
export function validPrice(value: unknown): number | null {
  const price = Number(value);
  if (value === null || value === undefined || !Number.isFinite(price) || price <= 0) {
    return null;
  }
  return price;
}

/**
 * BTCB2 in dollars from NonKYC's XBT_USDT market, or null if it is not trading
 * or the reply is not for this coin.
 */
export function btcb2UsdFromNonKYC(market: any): number | null {
  if (!market || typeof market !== 'object' || market.symbol !== NONKYC_SYMBOL) {
    return null;
  }
  if (typeof market.primaryName !== 'string' || market.primaryName.toLowerCase() !== NONKYC_COIN_NAME.toLowerCase()) {
    return null;
  }
  if (market.isActive !== true || market.isPaused === true) {
    return null;
  }
  return validPrice(market.lastPrice);
}

/** BTCB2 in dollars from CoinCodex, or null if the answer is not for this coin. */
export function btcb2UsdFromCoinCodex(coin: any): number | null {
  if (!coin || typeof coin !== 'object' || coin.slug !== COINCODEX_SLUG) {
    return null;
  }
  return validPrice(coin.last_price_usd);
}

/** What Coingecko's rate table says one bitcoin is worth in a currency, whatever case it uses. */
function btcIn(rates: any, currency: string): number | null {
  if (!rates?.rates || typeof rates.rates !== 'object') {
    return null;
  }
  const wanted = currency.toLowerCase();
  const key = Object.keys(rates.rates).find(k => k.toLowerCase() === wanted);
  return key === undefined ? null : validPrice(rates.rates[key]?.value);
}

/**
 * BTCB2 in each currency, rounded to cents, or -1 where it is not known: dollars
 * need only NonKYC or CoinCodex, and the rest also need Coingecko to quote both the currency
 * and dollars. A dollar figure under another currency's name is worse than none.
 */
export function btcb2Prices(btcb2Usd: number | null, rates: any, currencies: string[]): { [currency: string]: number } {
  const out: { [currency: string]: number } = {};
  const btcUsd = btcIn(rates, 'USD');
  for (const currency of currencies) {
    let price: number | null = null;
    if (btcb2Usd !== null) {
      if (currency === 'USD') {
        price = btcb2Usd;
      } else {
        const btcCurrency = btcIn(rates, currency);
        if (btcUsd !== null && btcCurrency !== null) {
          price = btcb2Usd * (btcCurrency / btcUsd);
        }
      }
    }
    out[currency] = price === null ? -1 : Math.round(price * 100) / 100;
  }
  return out;
}

/** Coingecko's rate table, or undefined. @asyncUnsafe */
export async function $fetchCoingeckoRates(): Promise<any> {
  return query(COINGECKO_RATES_URL).catch(() => undefined);
}

/** @asyncUnsafe */
export async function $fetchBtcb2Prices(currencies: string[]): Promise<{ [currency: string]: number }> {
  let usd = btcb2UsdFromNonKYC(await query(NONKYC_MARKET_URL).catch(() => undefined));
  if (usd === null) {
    usd = btcb2UsdFromCoinCodex(await query(COINCODEX_URL).catch(() => undefined));
  }
  // Dollars do not need the rate table, so its absence costs only the other currencies.
  const rates = await query(COINGECKO_RATES_URL).catch(() => undefined);
  return btcb2Prices(usd, rates, currencies);
}

/**
 * Less than this much BTCB2 traded in an hour is not a price. A pair's first
 * hours are dust trades at odd prices (on Neoxa, 0.00003 BTCB2 at $78,201 on
 * 2026-09-01; on NonKYC, 0.001 at $471 on 2026-09-05) before the market finds
 * its level; a real hour moves tens of BTCB2.
 */
export const MIN_CANDLE_VOLUME = 0.01;

/**
 * Hourly BTCB2 dollar prices from NonKYC's candles: each finished hour's close,
 * keyed by the hour's start in seconds (NonKYC gives milliseconds), which is
 * how the Kraken history is keyed too. Oldest first. The hour still in
 * progress is left to the live price.
 */
export function btcb2HourlyCloses(response: any, now: number = Date.now() / 1000): { time: number, close: number }[] {
  const candles = Array.isArray(response?.bars) ? response.bars : [];
  const out: { time: number, close: number }[] = [];
  for (const candle of candles) {
    const time = Number(candle?.time) / 1000;
    const close = validPrice(candle?.close);
    const volume = Number(candle?.volume);
    if (!Number.isInteger(time) || time <= 0 || time + 3600 > now || close === null ||
      !Number.isFinite(volume) || volume < MIN_CANDLE_VOLUME) {
      continue;
    }
    out.push({ time, close: Math.round(close * 100) / 100 });
  }
  return out.sort((a, b) => a.time - b.time);
}

/** @asyncUnsafe */
export async function $fetchBtcb2HourlyCloses(): Promise<{ time: number, close: number }[]> {
  const now = Math.floor(Date.now() / 1000);
  const byTime = new Map<number, number>();
  for (const w of candleWindows(now)) {
    // A window that fails leaves its hours for the next run.
    for (const c of btcb2HourlyCloses(await query(nonKYCCandlesUrl(w.from, w.to)).catch(() => undefined), now)) {
      byTime.set(c.time, c.close);
    }
  }
  return [...byTime.entries()].map(([time, close]) => ({ time, close })).sort((a, b) => a.time - b.time);
}
