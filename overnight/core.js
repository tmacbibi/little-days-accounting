// 隔日沖計算核心（純函式，無畫面、無儲存）。價格一律先換成「分」的整數檔位再算，避免浮點誤差。
export const isETF = c => /^00/.test(c);
export function tick(p, etf = false) {
  if (etf) return p < 50 ? 0.01 : 0.05;
  return p < 10 ? 0.01 : p < 50 ? 0.05 : p < 100 ? 0.1 : p < 500 ? 0.5 : p < 1000 ? 1 : 5;
}
const r2 = x => Math.round((x + Number.EPSILON) * 100) / 100;
export function ceilTick(p, etf = false) { const t = tick(p, etf); return r2(Math.ceil(r6(p / t)) * t); }
export function floorTick(p, etf = false) { const t = tick(p, etf); return r2(Math.floor(r6(p / t)) * t); }
const r6 = x => Math.round(x * 1e6) / 1e6;
// 手續費：單邊 0.1425% × 折數，不足最低收費以最低計；證交稅：股票 0.3%、ETF 0.1%，元以下捨去。
export function fee(amount, s) { return Math.max(Math.floor(amount * 0.001425 * s.disc), s.minFee); }
export function tax(amount, etf) { return Math.floor(amount * (etf ? 0.001 : 0.003)); }
export function pnl(buy, sell, shares, s, etf = false) {
  const b = r2(buy * shares), v = r2(sell * shares);
  const costs = fee(b, s) + fee(v, s) + tax(v, etf);
  const net = Math.round(v - b - costs);
  return { net, costs, pct: net / b, gross: sell / buy - 1 };
}
// 賣價要到多少，淨賺才有 pct（pct=0 即保本價）
export function targetPrice(buy, shares, s, pct = 0, etf = false) {
  let p = ceilTick(buy * (1 + pct), etf);
  for (let i = 0; i < 400; i++) { if (pnl(buy, p, shares, s, etf).pct >= pct - 1e-9) return p; p = ceilTick(p + tick(p, etf) * 0.5, etf); }
  return p;
}
// 進場最高掛價：定案價 +1%，向下取到檔位，且不超過漲停價
export const maxBuy = (p0, up, etf = false) => Math.min(floorTick(p0 * 1.01, etf), up || Infinity);
export function limits(ref, etf = false) { return { up: floorTick(ref * 1.1, etf), down: ceilTick(ref * 0.9, etf) }; }
export function stats(trades, s) {
  const c = trades.filter(t => t.sell > 0).map(t => ({ ...t, ...pnl(t.buy, t.sell, t.shares, s, isETF(t.code)) }));
  const w = c.filter(t => t.net > 0), l = c.filter(t => t.net <= 0);
  const avg = a => a.length ? a.reduce((x, t) => x + t.pct, 0) / a.length : 0;
  const mean = avg(c), sd = c.length > 1 ? Math.sqrt(c.reduce((x, t) => x + (t.pct - mean) ** 2, 0) / (c.length - 1)) : 0;
  const half = c.length > 1 ? 1.96 * sd / Math.sqrt(c.length) : null;
  const aw = avg(w), al = avg(l);
  return { list: c, n: c.length, win: c.length ? w.length / c.length : 0, aw, al, mean, half,
    total: c.reduce((x, t) => x + t.net, 0), costs: c.reduce((x, t) => x + t.costs, 0),
    needWin: aw - al > 0 ? -al / (aw - al) : null, worst: c.length ? Math.min(...c.map(t => t.pct)) : 0 };
}
// 台北時間的階段。holidays: 休市日集合(YYYY-MM-DD)
export function phase(d = new Date(), holidays = new Set()) {
  const t = new Date(d.getTime() + 8 * 3600e3), day = t.toISOString().slice(0, 10), m = t.getUTCHours() * 60 + t.getUTCMinutes(), wd = t.getUTCDay();
  const open = wd > 0 && wd < 6 && !holidays.has(day);
  let k = 'closed';
  if (open) k = m < 510 ? 'night' : m < 540 ? 'sell' : m < 550 ? 'opened' : m < 785 ? 'wait' : m < 805 ? 'buy' : m < 810 ? 'auction' : 'after';
  return { k, day, m, open };
}
