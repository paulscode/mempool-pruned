import { btcb2HourlyCloses, btcb2Prices, btcb2UsdFromCoinCodex, btcb2UsdFromNonKYC, nonKYCCandlesUrl, candleWindows, validPrice } from '../../tasks/price-feeds/blake2b-price';

const rates = { rates: {
  btc: { value: 1, type: 'crypto' },
  usd: { value: 100000, type: 'fiat' },
  eur: { value: 90000, type: 'fiat' },
  jpy: { value: 15000000, type: 'fiat' },
} };

describe('BTCB2 prices', () => {
  test('dollars are NonKYC\'s XBT_USDT last trade while it trades, and nothing else is', () => {
    const market = { symbol: 'XBT/USDT', primaryName: 'Bitcoin Blake2B', primaryTicker: 'XBT', lastPrice: '203.31', bestBid: '203.05', bestAsk: '204.07', isActive: true, isPaused: false };
    expect(btcb2UsdFromNonKYC(market)).toBe(203.31);
    expect(btcb2UsdFromNonKYC({ ...market, symbol: 'XBT/BTC' })).toBeNull();
    expect(btcb2UsdFromNonKYC({ ...market, isActive: false })).toBeNull();
    expect(btcb2UsdFromNonKYC({ ...market, isPaused: true })).toBeNull();
    expect(btcb2UsdFromNonKYC({ ...market, lastPrice: '0' })).toBeNull(); // never traded
    expect(btcb2UsdFromNonKYC(undefined)).toBeNull();
    expect(validPrice('12.5')).toBe(12.5);
    expect(validPrice(-1)).toBeNull();
  });

  test('a NonKYC market counts only if it names this coin', () => {
    const market = { symbol: 'XBT/USDT', primaryName: 'Bitcoin Blake2B', primaryTicker: 'XBT', lastPrice: '170.25', isActive: true, isPaused: false };
    expect(btcb2UsdFromNonKYC({ ...market, primaryName: 'BITCOIN BLAKE2B' })).toBe(170.25); // case does not matter
    // Another coin under the same symbol, or a reply without a name, is no price.
    expect(btcb2UsdFromNonKYC({ ...market, primaryName: 'Some Other Coin' })).toBeNull();
    expect(btcb2UsdFromNonKYC({ ...market, primaryName: undefined })).toBeNull();
    expect(btcb2UsdFromNonKYC({ ...market, primaryName: 42 })).toBeNull();
    // The old symbol is not this coin's any more.
    expect(btcb2UsdFromNonKYC({ ...market, symbol: 'BTCB2/USDT' })).toBeNull();
  });

  test('CoinCodex stands in for this coin only', () => {
    expect(btcb2UsdFromCoinCodex({ symbol: 'BTCB21', slug: 'bitcoin-blake2b', last_price_usd: 204.2017 })).toBe(204.2017);
    // CoinCodex's own "BTCB2" is another coin.
    expect(btcb2UsdFromCoinCodex({ symbol: 'BTCB2', slug: 'bitcoin-avalanche-bridged-btc-b', last_price_usd: 58800 })).toBeNull();
    expect(btcb2UsdFromCoinCodex(null)).toBeNull();
  });

  test('other currencies go through Coingecko\'s ratio, which cancels BTC out', () => {
    const p = btcb2Prices(440, rates, ['USD', 'EUR', 'JPY', 'GBP']);
    expect(p.USD).toBe(440);
    expect(p.EUR).toBe(396);
    expect(p.JPY).toBe(66000);
    expect(p.GBP).toBe(-1); // not quoted: unknown, not a dollar figure
  });

  test('without a dollar price nothing is known; without Coingecko dollars still are', () => {
    expect(btcb2Prices(null, rates, ['USD', 'EUR'])).toEqual({ USD: -1, EUR: -1 });
    expect(btcb2Prices(440, undefined, ['USD', 'EUR'])).toEqual({ USD: 440, EUR: -1 });
  });

  test('candles become finished hours\' closes, oldest first, skipping dust and the open hour', () => {
    // NonKYC's bars are timed in milliseconds.
    const closes = btcb2HourlyCloses({ bars: [
      { time: 7200000, open: 162, close: 160.055423, volume: 7.03 },
      { time: 3600000, open: 161, close: 162, volume: 24.7 },
      { time: 1800000, open: 471.16, close: 471.16, volume: 0.001 }, // a listing's dust trade
      { time: 10800000, open: 1, close: 0, volume: 5 },
      { time: 14400000, open: 150, close: 151, volume: 5 }, // still open at `now`
      { time: 'x', open: 1, close: 1, volume: 5 },
    ], meta: { noData: false } }, 16000);
    expect(closes).toEqual([
      { time: 3600, close: 162 },
      { time: 7200, close: 160.06 },
    ]);
    expect(btcb2HourlyCloses({ meta: { noData: true } })).toEqual([]);
    expect(nonKYCCandlesUrl(1788220800, 1791820800)).toBe('https://api.nonkyc.io/api/v2/market/candles?symbol=XBT_USDT&resolution=60&from=1788220800&to=1791820800&countBack=1000');
    // From the listing to now in windows of 1000 hours, the last one short.
    const w = candleWindows(1788220800 + 2500 * 3600);
    expect(w).toEqual([
      { from: 1788220800, to: 1788220800 + 1000 * 3600 },
      { from: 1788220800 + 1000 * 3600, to: 1788220800 + 2000 * 3600 },
      { from: 1788220800 + 2000 * 3600, to: 1788220800 + 2500 * 3600 },
    ]);
  });
});
