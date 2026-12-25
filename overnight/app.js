import * as C from './core.js';
const $ = s => document.querySelector(s), KEY = 'overnight:v1';
const esc = v => String(v ?? '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
const DATA = { api: 'https://api.github.com/repos/tmacbibi/little-days-accounting/contents/', raw: 'https://raw.githubusercontent.com/tmacbibi/little-days-accounting/overnight-live/' };
const DEF = { trades: [], s: { disc: .28, minFee: 20, maxLot: 0, tp: .01, hold: 2 } };
let S = load(), live = null, trk = null, liveErr = '', R = null, hol = new Set(), holList = [], tab = 'today', loading = false;
function load() { try { const d = JSON.parse(localStorage.getItem(KEY)); if (d && Array.isArray(d.trades)) return { trades: d.trades, s: { ...DEF.s, ...d.s } }; } catch {} return structuredClone(DEF); }
function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { toast('這台裝置無法儲存，請先匯出備份'); } }
const pct = (x, d = 2) => (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(100 * x).toFixed(d) + '%';
const cls = x => x > 0 ? 'up' : x < 0 ? 'down' : '';
const money = x => (x < 0 ? '−' : '') + Math.abs(Math.round(x)).toLocaleString('en-US');
const px = p => p == null ? '–' : p >= 1000 ? p.toLocaleString('en-US') : p >= 500 ? p.toFixed(0) : p >= 100 ? p.toFixed(1) : p.toFixed(2);
const WD = '日一二三四五六', md = d => { const t = new Date(d + 'T00:00:00Z'); return `${t.getUTCMonth() + 1}/${t.getUTCDate()}（${WD[t.getUTCDay()]}）`; };
const plus = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const isOpen = d => { const w = new Date(d + 'T00:00:00Z').getUTCDay(); return w > 0 && w < 6 && !hol.has(d); };
const nextOpen = d => { do d = plus(d, 1); while (!isOpen(d)); return d; };
const gapDays = d => (Date.parse(nextOpen(d)) - Date.parse(d)) / 864e5;
function toast(t) { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('on'), 2600); }
const openT = () => S.trades.filter(t => !(t.sell > 0));
const d1 = t => nextOpen(t.date), d2 = t => nextOpen(d1(t)), last = t => S.s.hold === 2 ? d2(t) : d1(t);   // 第一、第二個賣出日與最後期限
const due = day => openT().filter(t => last(t) <= day);

/* ---------- 頂部：現在該做什麼 ---------- */
function sky() {
  const ph = C.phase(new Date(), hol), o = openT(), nx = ph.open && ph.m < 810 ? ph.day : nextOpen(ph.day);
  const holdTxt = o.length ? `手上有 ${o.length} 檔` : '', must = ph.open ? due(ph.day) : [], names = must.map(t => t.name || t.code).join('、');
  const longGap = ph.open && gapDays(ph.day) >= 4, fresh = live && live.date === ph.day;
  const M = {
    night: [o.length ? '08:30 掛目標價賣單' : '今天 13:05 出名單', o.length ? `${holdTxt}，掛單價在「賣價」頁` : '還沒到買進時間'],
    sell: [o.length ? '現在掛目標價賣單' : '現在不用動作', o.length ? `${holdTxt}，掛單價在「賣價」頁` : '沒有要賣的股票'],
    opened: [o.length ? '看目標價成交了沒' : '現在不用動作', o.length ? '成交了就到「賣價」記錄賣出' : '13:05 開始出名單'],
    wait: [must.length ? `${names} 今天是最後一天` : '13:05 開始出名單', must.length ? (S.s.hold === 2 ? '13:20 還沒成交就賣掉' : '還沒成交就賣掉') : '13:20 決定今天進不進場'],
    buy: must.length ? [`先賣掉 ${names}`, '期限到了，不管賺賠都賣'] : longGap ? ['連假前，今天空手', '隔夜要跨太多天，風險放大'] : fresh && live.final ? live.enter ? ['今天進場，買第一名', '13:25 前掛好單，參加收盤競價'] : ['今天空手', '大盤沒有下跌，不進場'] : ['等 13:20 定案', '大盤下跌才進場'],
    auction: ['收盤競價中', '13:30 一次成交，不要再改價追高'],
    after: [fresh && live.enter ? '收盤了，有買就記下來' : '今天結束了', `${md(nextOpen(ph.day))}早上 08:30 再看`],
    closed: ['今天休市', `下一個交易日是 ${md(nx)}`]
  }[ph.k];
  $('#now-title').textContent = M[0]; $('#now-sub').textContent = M[1];
  // 13:20→隔日 09:00 的進度
  let f = 0; const m = ph.m; if (ph.k === 'closed') f = .5; else if (m >= 800) f = Math.min(.5, (m - 800) / 1180); else if (m < 540) f = (m + 640) / 1180; else f = 0;
  const a = [58, 66], b = [120, 6], c = [240, 6], d = [302, 66], u = 1 - f, q = i => u ** 3 * a[i] + 3 * u * u * f * b[i] + 3 * u * f * f * c[i] + f ** 3 * d[i];
  $('#arc-dot').setAttribute('transform', `translate(${q(0).toFixed(1)} ${q(1).toFixed(1)})`); $('#arc-done').setAttribute('stroke-dasharray', `${(f * 100).toFixed(1)} 100`);
}

/* ---------- 名單 ---------- */
const firstMsg = () => { const ph = C.phase(new Date(), hol); return `第一份名單會在 ${md(ph.open && ph.m < 785 ? ph.day : nextOpen(ph.day))}13:05 之後出現。`; };
async function getLive() {
  loading = true; if (tab === 'today') today();
  const got = await remote('live.json', j => Array.isArray(j.rows) && j.date);
  if (got) { live = got; liveErr = ''; try { localStorage.setItem(KEY + ':live', JSON.stringify(got)); } catch {} }
  else { liveErr = trk ? firstMsg() : '目前讀不到名單。確認網路後按「重新整理」。'; if (!live) try { live = JSON.parse(localStorage.getItem(KEY + ':live')); } catch {} }
  loading = false; if (tab === 'today') today(); sky();
}
// 名單由每日排程推到 GitHub；先走 API（約 1 分鐘內更新），被限流再走 raw（約 5 分鐘快取）
async function remote(name, good) {
  const test = new URLSearchParams(location.search).get('data') || document.documentElement.dataset.demo;
  const tries = test ? [[test + name, {}]] : [[DATA.api + name + '?ref=overnight-live', { Accept: 'application/vnd.github.raw+json' }], [DATA.raw + name, {}]];
  for (const [u, h] of tries) { try { const r = await fetch(u, { headers: h, cache: 'no-store' }); if (!r.ok) continue; const j = await r.json(); if (good(j)) return j; } catch {} }
  return null;
}
function today() {
  const el = $('#tab-today'), ph = C.phase(new Date(), hol);
  if (!live) { el.innerHTML = `<h2>還沒有名單</h2><p class="mut" style="margin:8px 0 16px">${loading ? '讀取中…' : esc(liveErr || '名單在交易日 13:05 到 13:26 之間每一兩分鐘更新一次。')}</p><button class="btn sec" id="re">重新整理</button>${howBuy()}`; return; }
  const fresh = live.date === ph.day, age = fresh ? Math.round((ph.m * 60 - live.at.split(':').reduce((a, x) => a * 60 + +x, 0)) / 60) : null;
  const lot = r => r.p * 1000, ok = r => !r.x && !(S.s.maxLot > 0 && lot(r) > S.s.maxLot);
  const good = live.rows.filter(ok), pick = good[0], rest = good.slice(1, 6), out = live.rows.filter(r => !ok(r)).slice(0, 6);
  const demo = document.documentElement.dataset.demo, gap = live.gap ?? gapDays(live.date), stale = fresh && !['after', 'closed'].includes(ph.k) && age > 6, m = live.mkt;
  const verdict = gap >= 4 ? ['今天空手', `接下來連休 ${gap - 1} 天，隔夜風險太大。`] : live.enter ? [live.final ? '今天進場' : '目前會進場', `大盤平均 ${pct(m)}，下跌日才進場。`] : [live.final ? '今天空手' : '目前是空手', `大盤平均 ${pct(m)}，沒有下跌，不進場。`];
  const note = demo ? `<div class="note warn"><p><b>試用版，名單是 2025/10/3 的歷史資料。</b></p></div>` : !fresh ? `<div class="note warn"><p><b>這是 ${esc(md(live.date))}的舊名單，不要照著買。</b></p><p>下一份在 ${esc(md(ph.open && ph.m < 785 ? ph.day : nextOpen(ph.day)))}13:05 之後出來。</p></div>` : stale ? `<div class="note warn"><p><b>名單是 ${age} 分鐘前的。</b>下單前先對照券商報價。</p></div>` : '';
  const list = rows => `<table><thead><tr><th>股票</th><th>現價</th><th>一張</th><th>分數</th></tr></thead><tbody>${rows.map(r => `<tr><td>${esc(r.n)} <span class="n mut">${esc(r.c)}</span></td><td class="n ${cls(r.p - r.y)}">${px(r.p)}</td><td class="n">${money(r.p / 10)} 萬</td><td class="n">${esc(r.s)}</td></tr>`).join('')}</tbody></table>`;
  el.innerHTML = `${note}<div class="row"><h2 class="verdict">${fresh || demo ? '' : esc(md(live.date))}${verdict[0]}</h2><button class="link sm" id="re">${loading ? '讀取中…' : '重新整理'}</button></div><p style="margin-top:4px">${verdict[1]}</p>
  <p class="mut sm" style="margin:6px 0 14px"><span class="n">${esc(live.at)}</span> 報價，掃過 ${esc(live.pool)} 檔。${live.final ? '13:20 已定案，之後只更新價格。' : '13:20 定案前還會變。'}實驗中，先紙上記錄。</p>
  ${live.enter ? pick ? card(pick) + (rest.length ? `<details><summary>第一名買不到時的候補</summary>${list(rest)}</details>` : '') : '<div class="note"><p>沒有符合條件的股票，今天空手。</p></div>' : `<details><summary>看今天的分數排名（不進場）</summary>${list(good.slice(0, 6))}</details>`}
  ${out.length ? `<details><summary>分數高但被排除的 ${out.length} 檔</summary><ul>${out.map(r => `<li>${esc(r.n)} <span class="n">${esc(r.c)}</span>：${esc(r.x || '一張超過你的上限')}</li>`).join('')}</ul></details>` : ''}${howBuy()}`;
}
function card(r) {
  const ch = r.p / r.y - 1, f = p => C.targetPrice(p, 1000, S.s, S.s.tp), p0 = r.p0 ?? r.p, mx = C.maxBuy(p0, r.up), over = r.p > mx;
  return `<article class="pick"><div class="row"><div class="name">${esc(r.n)}<span class="n">${esc(r.c)}</span></div><div class="px n ${cls(ch)}">${px(r.p)}<small>${pct(ch)}</small></div></div>
  <div class="facts n"><div><b>${esc(r.s)}</b>分數（滿分 100）</div><div><b>${(100 * r.rng).toFixed(1)}%</b>今天振幅</div><div><b>${esc(r.amt)} 億</b>成交額</div><div><b>${money(r.p / 10)} 萬</b>一張要</div><div><b>${(100 * C.tick(r.p) / r.p).toFixed(2)}%</b>追一檔的代價</div></div>
  ${over ? `<div class="note warn"><p><b>現價已經超過上限，今天放棄這檔。</b></p></div>` : ''}<div class="ladder"><div class="main"><span>進場掛價（最高）</span><b class="n">${px(mx)}</b></div><div class="main"><span>隔日目標價（淨賺 ${tpT(S.s.tp)}）</span><b class="n">${px(f(r.p))}</b></div><div><span>如果買在最高掛價，目標價</span><b class="n">${px(f(mx))}</b></div></div>
  <p class="mut sm" style="margin-bottom:12px">上限是 ${live.final ? '13:20 定案價' : '現價'} ${px(p0)} 加 1%。目標價先用現價估，記下實際成交價後，「賣價」頁會重算。</p>
  <button class="btn sec" data-buy="${esc(r.c)}">我買了，記下來</button></article>`;
}
const howBuy = () => `<details><summary>13:25 怎麼下單</summary><p>收盤前五分鐘是收盤集合競價，所有單子在 13:30 用同一個價格成交，不用付買賣價差。</p><ul><li>這五分鐘只能下限價單。照「進場掛價（最高）」掛，成交價是 13:30 的收盤價，通常比你掛的低。</li><li>現價超過進場掛價就放棄。回測裡約 95% 的日子，13:20 到 13:25 的漲幅在 1% 以內。</li><li>回測用的是整張。零股從 2026/12/7 起也在 09:00 開盤，但和整張分開撮合，買賣價可能差一截。</li></ul></details>`;

/* ---------- 賣價 ---------- */
const tpT = q => (q * 100).toFixed(q === .015 ? 1 : 0) + '%';
function ladder(t) {
  const e = C.isETF(t.code), f = q => C.targetPrice(t.buy, t.shares, S.s, q, e), up = p => `<span class="n mut sm">要漲 ${((p / t.buy - 1) * 100).toFixed(2)}%</span>`, g = f(S.s.tp);
  return `<div class="ladder"><div class="main"><span>目標價（淨賺 ${tpT(S.s.tp)}）</span><span><b class="n">${px(g)}</b> ${up(g)}</span></div>${[0, .01, .015, .02].filter(q => q !== S.s.tp).map(q => `<div><span>${q ? `淨賺 ${tpT(q)} 要賣到` : '保本價（含手續費與稅）'}</span><span><b class="n">${px(f(q))}</b> ${up(f(q))}</span></div>`).join('')}</div>`;
}
function hold() {
  const el = $('#tab-hold'), o = openT(), ph = C.phase(new Date(), hol), day = ph.day, two = S.s.hold === 2;
  const plan = t => { const a = d1(t), z = last(t); return day > z ? `<b class="up">已經超過期限，盡快賣掉。</b>` : day === z && ph.k === 'after' ? '<b>今天收盤了。</b>賣掉了就按「記錄賣出」；還沒賣的話，已經超過期限。' : day === z ? (two ? '<b>今天是第二天。</b>掛目標價，13:20 還沒成交就賣掉。' : '<b>今天賣。</b>掛目標價，09:05 還沒成交就賣掉。') : day === a ? '<b>今天是第一天。</b>掛目標價，沒成交就留到明天。' : `${esc(md(a))}08:30 掛目標價${two ? `，沒成交的話 ${esc(md(z))}再掛一次，13:20 還沒到就賣` : '，09:05 還沒成交就賣掉'}。`; };
  el.innerHTML = `<h2>${o.length ? `要賣的 ${o.length} 檔` : '算賣價'}</h2>${o.length ? o.map(t => `<article class="pick"><div class="row"><div class="name">${esc(t.name || t.code)}<span class="n">${esc(t.code)}</span></div><div class="n mut">${px(t.buy)} × ${money(t.shares)} 股</div></div><p style="margin-top:6px">${plan(t)}</p>${ladder(t)}<div class="btns"><button class="btn sec" data-del="${esc(t.id)}">刪除</button><button class="btn" data-sell="${esc(t.id)}">記錄賣出</button></div></article>`).join('') : '<p class="mut" style="margin-top:6px">輸入買進價，立刻看到目標價和保本價。在名單按「我買了」的股票也會出現在這裡。</p>'}
  <div class="note"><p><b>怎麼掛</b></p><p>08:30 到 09:00 掛限價單，價格就是目標價。開盤價比它高，會用開盤價成交，賺得更多。</p><p>兩天賣法的勝率很高，但沒賣掉的那幾筆平均賠 5～9%，最慘賠過 19%。賠小一點的做法是 09:05 沒成交就賣，可以在設定裡改。</p></div>
  <h3 style="margin-top:24px">${o.length ? '試算其他股票' : '試算'}</h3><div class="two"><label>買進價<input id="calc-buy" class="n" inputmode="decimal" placeholder="例如 86.5"></label><label>股數<input id="calc-sh" class="n" inputmode="numeric" value="1000"></label></div><div id="calc-out"></div><button class="link sm" id="add-manual">手動記一筆買進</button>`;
}
function calc() { const b = +$('#calc-buy').value, n = +$('#calc-sh').value; $('#calc-out').innerHTML = b > 0 && n > 0 ? ladder({ code: '1', buy: b, shares: n }) : ''; }

/* ---------- 日誌 ---------- */
function log() {
  const st = C.stats(S.trades, S.s), el = $('#tab-log');
  const tools = `<div class="btns" style="margin-top:20px"><button class="btn sec" id="export">匯出備份</button><button class="btn sec" id="import">匯入備份</button></div>`;
  if (!st.n) { el.innerHTML = `<h2>還沒有完成的交易</h2><p class="mut" style="margin:8px 0 14px">記錄買進和賣出後，這裡會算出你真正的勝率、平均賺賠，以及扣掉成本後到底有沒有賺。</p><div class="note"><p>最想知道的一題：你印象中「通常賺 1～2%」，把沒賣掉、後來賠的也算進去之後，平均是多少？</p></div><button class="btn" id="add-done">補記過去的交易</button>${tools}`; return; }
  const verdict = st.n < 30 ? `只有 ${st.n} 筆，還看不出實力或運氣，至少記到 30 筆。` : st.half != null && st.mean - st.half > 0 ? '扣掉成本後是賺的，而且不太像運氣。' : st.half != null && st.mean + st.half < 0 ? '扣掉成本後是賠的，而且不太像運氣不好。先停下來檢查。' : '賺賠還在運氣的範圍內，不能確定這個做法有效。';
  el.innerHTML = `<p class="mut">扣掉成本，每筆平均</p><p class="big n ${cls(st.mean)}">${pct(st.mean)}</p><p style="margin-top:8px">${verdict}</p>
  <div class="kv n"><div><b>${(100 * st.win).toFixed(0)}%</b>勝率（${st.n} 筆）</div><div><b>${st.needWin == null ? '–' : (100 * st.needWin).toFixed(0) + '%'}</b>打平需要的勝率</div><div><b class="up">${pct(st.aw)}</b>賺的時候平均</div><div><b class="down">${pct(st.al)}</b>賠的時候平均</div><div><b class="${cls(st.total)}">${money(st.total)}</b>總損益（元）</div><div><b>${money(st.costs)}</b>付掉的手續費和稅</div></div>
  <div class="row"><h3>每一筆</h3><button class="link sm" id="add-done">補記</button></div><table><thead><tr><th>股票</th><th>買</th><th>賣</th><th>淨報酬</th></tr></thead><tbody>${[...st.list].sort((a, b) => a.date < b.date ? 1 : -1).slice(0, 200).map(t => `<tr><td>${esc(t.name || t.code)}<br><button class="link sm mut" data-edit="${esc(t.id)}">${esc(md(t.date))}</button></td><td class="n">${px(t.buy)}</td><td class="n">${px(t.sell)}</td><td class="n ${cls(t.net)}">${pct(t.pct)}<br><span class="sm">${money(t.net)}</span></td></tr>`).join('')}</tbody></table>${tools}`;
}

/* ---------- 回測 ---------- */
function why() {
  const el = $('#tab-why'); if (!R) { el.innerHTML = '<p class="mut">讀取中…</p>'; return; }
  const bar = (rows, f, lo, hi) => { const z = -lo / (hi - lo) * 100; return `<div class="bars">${rows.map(r => { const w = Math.abs(r.v) / (hi - lo) * 100; return `<div class="bar" style="--z:${z}%"><span>${esc(r.k)}</span><span class="tr"><i class="${r.v < 0 ? 'neg' : ''}" style="width:${w}%;left:${r.v < 0 ? z - w : z}%"></i></span><span class="n">${f(r.v)}</span></div>`; }).join('')}</div>`; };
  const f2 = v => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(2) + '%';
  el.innerHTML = `<h2>${esc(R.title)}</h2>${R.lead.map(p => `<p style="margin-top:10px">${esc(p)}</p>`).join('')}
  <h3 style="margin-top:28px">${esc(R.curve.title)}</h3><p class="mut sm">${esc(R.curve.sub)}</p><div class="fig"><svg class="chart" id="curve" role="img" aria-label="${esc(R.curve.title)}"></svg><p class="tip n" id="curve-tip">${esc(R.curve.tip)}</p></div>
  ${R.bars.map(b => `<h3>${esc(b.title)}</h3><p class="mut sm">${esc(b.sub)}</p><div class="fig">${bar(b.rows, f2, b.lo, b.hi)}${b.note ? `<p class="cap">${esc(b.note)}</p>` : ''}</div>`).join('')}
  <h3>上線後的紙上成績</h3>${paper()}
  <h3 style="margin-top:26px">規則</h3><ul style="padding-left:1.2em;margin:8px 0 20px">${R.ruleText.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
  <h3>數字</h3><table class="wide" style="margin-bottom:20px"><thead><tr>${R.table.head.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${R.table.rows.map(r => `<tr>${r.map((c, i) => `<td class="${i ? 'n' : ''}">${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>
  ${R.more.map(d => `<details><summary>${esc(d.q)}</summary>${d.a.map(p => `<p>${esc(p)}</p>`).join('')}</details>`).join('')}`;
  curve();
}
function paper() {
  const all = trk?.rows || [], t = all.filter(x => x.w), wait = all.length - t.length;
  if (!all.length) return '<p class="mut sm" style="margin-top:4px">還沒有紀錄。每次進場日的第一名會自動用官方收盤價買、照兩天賣法賣來記帳，不能事後修改。</p>';
  const avg = k => t.reduce((a, x) => a + x[k], 0) / t.length, w = t.filter(x => x.r > 0).length;
  return `${t.length ? `<div class="kv n"><div><b class="${cls(avg('r'))}">${pct(avg('r'))}</b>兩天賣法，每筆平均</div><div><b>${(100 * w / t.length).toFixed(0)}%</b>勝率（${t.length} 筆）</div><div><b class="${cls(avg('o'))}">${pct(avg('o'))}</b>如果隔天開盤就賣</div><div><b class="${cls(Math.min(...t.map(x => x.r)))}">${pct(Math.min(...t.map(x => x.r)))}</b>最差一筆</div></div>` : ''}${wait ? `<p class="sm">${wait} 筆還在等目標價。</p>` : ''}<table><thead><tr><th>股票</th><th>買</th><th>賣</th><th>淨報酬</th></tr></thead><tbody>${all.slice(-10).reverse().map(x => `<tr><td>${esc(x.n)}<br><span class="sm mut n">${esc(md(x.d))}</span></td><td class="n">${px(x.b)}</td><td class="n">${x.w ? px(x.s) : '等待中'}</td><td class="n ${cls(x.r)}">${x.w ? pct(x.r) : '–'}</td></tr>`).join('')}</tbody></table>`;
}
function curve() {
  const sv = $('#curve'); if (!sv || !sv.clientWidth) return; const W = sv.clientWidth, H = 210, D = R.curve.y, n = D.length, L = 34, Rr = 8, T = 14, B = 24;
  const lo = Math.min(0, ...D), hi = Math.max(...D), st = [1, 2, 5, 10, 20, 25, 50].find(s => (hi - lo) / s <= 5) || 100, y0 = Math.floor(lo / st) * st, y1 = Math.ceil(hi / st) * st;
  const X = i => L + (W - L - Rr) * i / (n - 1), Y = v => T + (H - T - B) * (1 - (v - y0) / (y1 - y0)), cut = R.curve.cut;
  let g = ''; for (let v = y0; v <= y1; v += st) g += `<line x1="${L}" x2="${W - Rr}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)" ${v === 0 ? 'stroke-width="1.5"' : ''}/><text x="${L - 6}" y="${Y(v) + 4}" text-anchor="end">${v}</text>`;
  let px0 = -99; R.curve.x.forEach((d, i) => { if ((i === 0 || d.slice(0, 4) !== R.curve.x[i - 1].slice(0, 4)) && X(i) - px0 > 36) { px0 = Math.min(X(i), W - 34); g += `<text x="${px0}" y="${H - 6}">${d.slice(0, 4)}</text>`; } });
  const path = (a, b) => D.slice(a, b).map((v, i) => `${i ? 'L' : 'M'}${X(a + i).toFixed(1)} ${Y(v).toFixed(1)}`).join('');
  sv.setAttribute('viewBox', `0 0 ${W} ${H}`);
  sv.innerHTML = `<rect x="${X(cut)}" y="${T}" width="${W - Rr - X(cut)}" height="${H - T - B}" fill="var(--soft)"/>${g}<path d="${path(0, cut + 1)}" fill="none" stroke="var(--ink2)" stroke-width="2"/><path d="${path(cut, n)}" fill="none" stroke="var(--act)" stroke-width="2.5"/><text x="${X(cut) + 6}" y="${T + 14}">${esc(R.curve.cutLabel)}</text><line id="xh" y1="${T}" y2="${H - B}" stroke="var(--ink)" visibility="hidden"/>`;
  const mv = e => { const r = sv.getBoundingClientRect(), i = Math.max(0, Math.min(n - 1, Math.round((e.clientX - r.left - L) / (W - L - Rr) * (n - 1)))); const h = $('#xh'); h.setAttribute('x1', X(i)); h.setAttribute('x2', X(i)); h.setAttribute('visibility', 'visible'); $('#curve-tip').textContent = `${R.curve.x[i]}　累計 ${D[i] > 0 ? '+' : ''}${D[i].toFixed(1)} ${R.curve.unit}`; };
  sv.onpointermove = mv; sv.onpointerdown = mv;
}

/* ---------- 表單 ---------- */
const dlg = $('#dlg');
function form(html, on) { dlg.innerHTML = `<form method="dialog" novalidate>${html}<p class="err" id="f-err"></p><div class="btns"><button type="button" class="btn sec" id="f-cancel">取消</button><button class="btn">${on.ok || '儲存'}</button></div></form>`; dlg.querySelector('form').onsubmit = e => { e.preventDefault(); const er = on.save(id => dlg.querySelector('#' + id)?.value.trim()); if (er) $('#f-err').textContent = er; else { save(); dlg.close(); render(); } }; $('#f-cancel').onclick = () => dlg.close(); dlg.showModal(); }
const validPx = (p, code) => { const t = C.tick(p, C.isETF(code)); return p > 0 && Math.abs(p / t - Math.round(p / t)) < 1e-6; };
function buyForm(r, done) {
  const day = C.phase(new Date(), hol).day, date = r ? live.date : isOpen(day) ? day : '';
  form(`<h2>${done ? '補記一筆交易' : r ? `買進 ${esc(r.n)}` : '記一筆買進'}</h2>${r ? '' : `<div class="two"><label>股票代號<input id="f-code" class="n" inputmode="text" autocomplete="off"></label><label>名稱（可不填）<input id="f-name" autocomplete="off"></label></div>`}
  <div class="two"><label>成交價<input id="f-buy" class="n" inputmode="decimal" value="${r ? r.p : ''}"></label><label>股數<input id="f-sh" class="n" inputmode="numeric" value="1000"></label></div>${done ? '<label>賣出價<input id="f-sell" class="n" inputmode="decimal"></label>' : ''}<label>買進日期<input id="f-date" type="date" value="${date}"></label>`,
  { save: v => { const code = r ? r.c : (v('f-code') || '').toUpperCase(), buy = +v('f-buy'), sh = +v('f-sh'), d = v('f-date'), sell = done ? +v('f-sell') : 0;
    if (!/^[0-9]{4,6}[A-Z]?$/.test(code)) return '股票代號是 4 到 6 碼數字'; if (!validPx(buy, code)) return '成交價不在升降單位上，再核對一次'; if (!(sh > 0 && Number.isInteger(sh))) return '股數要是大於 0 的整數'; if (!d) return '選一下買進日期'; if (done && !validPx(sell, code)) return '賣出價不在升降單位上，再核對一次';
    S.trades.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), code, name: r ? r.n : v('f-name'), buy, shares: sh, date: d, sell: sell || null, score: r?.s ?? null, rule: r ? live.rule : null }); toast(done ? '已補記' : '已記下，到「賣價」看明天怎麼賣'); } });
}
function sellForm(t) { form(`<h2>賣出 ${esc(t.name || t.code)}</h2><p class="mut">買進 <span class="n">${px(t.buy)}</span>，保本價 <span class="n">${px(C.targetPrice(t.buy, t.shares, S.s, 0, C.isETF(t.code)))}</span></p><label>賣出成交價<input id="f-sell" class="n" inputmode="decimal" value="${t.sell || ''}"></label>`, { ok: '記錄賣出', save: v => { const p = +v('f-sell'); if (!validPx(p, t.code)) return '賣出價不在升降單位上，再核對一次'; t.sell = p; const r = C.pnl(t.buy, p, t.shares, S.s, C.isETF(t.code)); toast(`淨${r.net >= 0 ? '賺' : '賠'} ${money(Math.abs(r.net))} 元（${pct(r.pct)}）`); } }); }
function settings() { const s = S.s; form(`<h2>設定</h2><div class="two"><label>手續費折數<input id="f-disc" class="n" inputmode="decimal" value="${+(s.disc * 10).toFixed(2)}"></label><label>單筆最低手續費<input id="f-min" class="n" inputmode="numeric" value="${s.minFee}"></label></div><p class="mut sm" style="margin-top:6px">2.8 折就填 2.8，沒有折扣填 10。</p><div class="two"><label>目標淨賺<select id="f-tp">${[.01, .015, .02].map(q => `<option value="${q}" ${q === s.tp ? 'selected' : ''}>${tpT(q)}</option>`).join('')}</select></label><label>沒到目標價<select id="f-hold"><option value="2" ${s.hold === 2 ? 'selected' : ''}>第二天 13:20 賣</option><option value="1" ${s.hold === 1 ? 'selected' : ''}>隔天 09:05 賣</option></select></label></div><div><label>一張最多多少錢（元）<input id="f-lot" class="n" inputmode="numeric" placeholder="不限" value="${s.maxLot || ''}"></label></div><p class="mut sm" style="margin-top:6px">超過上限的股票不會排進名單。</p>`, { save: v => { const d = +v('f-disc'), m = +v('f-min'), l = +(v('f-lot') || 0); if (!(d > 0 && d <= 10)) return '折數填 0.1 到 10'; if (!(m >= 0)) return '最低手續費填 0 或正數'; if (!(l >= 0)) return '一張上限填正數，或留白'; S.s = { disc: d / 10, minFee: m, maxLot: l, tp: +v('f-tp'), hold: +v('f-hold') }; toast('已儲存設定'); } }); }
function backup(imp) {
  const text = JSON.stringify({ app: 'overnight', v: 1, at: new Date().toISOString(), ...S });
  dlg.innerHTML = `<div class="in"><h2>${imp ? '匯入備份' : '匯出備份'}</h2><p class="mut">${imp ? '貼上先前匯出的內容。會和現有紀錄合併，不會刪掉任何一筆。' : '複製這段文字，貼到備忘錄或傳給自己。'}</p><textarea id="bk" ${imp ? '' : 'readonly'}>${imp ? '' : esc(text)}</textarea><p class="err" id="f-err"></p><div class="btns"><button class="btn sec" id="f-cancel">關閉</button><button class="btn" id="bk-go">${imp ? '匯入' : '複製'}</button></div></div>`;
  $('#f-cancel').onclick = () => dlg.close(); $('#bk-go').onclick = async () => {
    if (!imp) { try { await navigator.clipboard.writeText(text); toast('已複製'); dlg.close(); } catch { $('#bk').select(); $('#f-err').textContent = '無法自動複製，請長按選取後複製'; } return; }
    try { const j = JSON.parse($('#bk').value); if (j.app !== 'overnight' || !Array.isArray(j.trades)) throw 0; const have = new Set(S.trades.map(t => t.id)); let n = 0; for (const t of j.trades) if (t && t.id && !have.has(t.id) && t.buy > 0 && t.shares > 0 && /^\d{4}-\d\d-\d\d$/.test(t.date)) { S.trades.push({ id: String(t.id), code: String(t.code), name: String(t.name || ''), buy: +t.buy, shares: +t.shares, date: t.date, sell: +t.sell || null, score: t.score ?? null, rule: t.rule ?? null }); n++; } save(); dlg.close(); render(); toast(`匯入 ${n} 筆`); } catch { $('#f-err').textContent = '這段文字不是本 App 的備份'; } };
  dlg.showModal();
}
document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset, by = id => S.trades.find(t => t.id === id);
  if (d.tab) { tab = d.tab; document.querySelectorAll('[data-tab]').forEach(x => x.setAttribute('aria-selected', x === b)); render(); scrollTo(0, 0); }
  else if (d.buy) buyForm(live.rows.find(r => r.c === d.buy)); else if (d.sell) sellForm(by(d.sell)); else if (d.edit) sellForm(by(d.edit));
  else if (d.del) { const t = by(d.del); if (b.dataset.sure) { S.trades = S.trades.filter(x => x !== t); save(); render(); toast('已刪除'); } else { b.dataset.sure = 1; b.textContent = '再按一次刪除'; } }
  else ({ re: getLive, 'open-settings': settings, 'add-manual': () => buyForm(null, false), 'add-done': () => buyForm(null, true), export: () => backup(false), import: () => backup(true) })[b.id]?.();
});
document.addEventListener('input', e => { if (/^calc-/.test(e.target.id)) calc(); });
function render() { for (const t of ['today', 'hold', 'log', 'why']) $('#tab-' + t).hidden = t !== tab; ({ today, hold, log, why })[tab](); sky(); }
addEventListener('resize', () => tab === 'why' && R && curve());
document.addEventListener('visibilitychange', () => { if (!document.hidden) { sky(); if (['buy', 'auction'].includes(C.phase(new Date(), hol).k)) getLive(); } });
setInterval(() => { sky(); if (!document.hidden && !dlg.open && ['buy', 'auction'].includes(C.phase(new Date(), hol).k)) getLive(); }, 60000);
const j = u => fetch(u).then(r => r.ok ? r.json() : null).catch(() => null);
render();
Promise.all([j('holidays.json'), j('data/research.json')]).then(([h, r]) => { if (h) hol = new Set(h.closed); R = r; render(); getLive(); remote('track.json', x => Array.isArray(x.rows)).then(x => { trk = x; if (x && !live) liveErr = firstMsg(); if (tab === 'why') why(); if (tab === 'today') today(); }); });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
