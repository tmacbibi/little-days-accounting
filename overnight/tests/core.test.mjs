import assert from 'node:assert/strict';
import * as C from '../core.js';
const s={disc:.28,minFee:20};
assert.equal(C.tick(9.99),.01);assert.equal(C.tick(10),.05);assert.equal(C.tick(50),.1);assert.equal(C.tick(100),.5);assert.equal(C.tick(500),1);assert.equal(C.tick(1000),5);assert.equal(C.tick(49.9,true),.01);assert.equal(C.tick(180,true),.05);
assert.equal(C.ceilTick(101.2),101.5);assert.equal(C.ceilTick(99.95),100);assert.equal(C.floorTick(110),110);
// 100 元一張：買 100,000，手續費 39；賣 101,000 手續費 40、稅 303 → 淨 618
const p=C.pnl(100,101,1000,s);assert.deepEqual([p.net,p.costs],[618,382]);
assert.equal(C.pnl(100,100,1000,{disc:1,minFee:20}).costs,142+142+300);
// 最低手續費
assert.equal(C.pnl(20,20,1000,s).costs,20+20+60);
for(const [b,e] of [[100,false],[49.9,false],[99.9,false],[499.5,false],[998,false],[1805,false],[31.27,true]])for(const q of [0,.01,.015,.02]){
 const t=C.targetPrice(b,1000,s,q,e);assert.ok(C.pnl(b,t,1000,s,e).pct>=q-1e-9);
 const lower=C.floorTick(t-C.tick(t-1e-6,e)*.5,e);assert.ok(C.pnl(b,lower,1000,s,e).pct<q,`${b} ${q} ${t} ${lower}`);}
assert.deepEqual(C.limits(100),{up:110,down:90});assert.deepEqual(C.limits(33.35),{up:36.65,down:30.05});
const st=C.stats([{code:'2330',buy:100,sell:102,shares:1000},{code:'2330',buy:100,sell:97,shares:1000},{code:'2317',buy:100,shares:1000}],s);
assert.equal(st.n,2);assert.ok(st.win===.5&&st.mean<0&&st.needWin>.6);
const T=x=>new Date(x+'+08:00');
assert.equal(C.phase(T('2026-12-24T13:12:00')).k,'buy');assert.equal(C.phase(T('2026-12-24T08:40:00')).k,'sell');assert.equal(C.phase(T('2026-12-26T13:12:00')).k,'closed');assert.equal(C.phase(T('2026-12-25T09:30:00'),new Set(['2026-12-25'])).k,'closed');assert.equal(C.phase(T('2026-12-24T13:27:00')).k,'auction');assert.equal(C.phase(T('2026-12-24T23:59:00')).day,'2026-12-24');
assert.equal(C.maxBuy(95.6,102),96.5);assert.equal(C.maxBuy(459.5,489.5),464);assert.equal(C.maxBuy(109.5,110),110);assert.equal(C.maxBuy(1000,1100),1010);
console.log('core ok');
