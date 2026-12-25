"""隔日沖 App 資料程式（只用標準函式庫，跑在 GitHub Actions）
  collect.py eod  <資料夾> [天數]   收盤後：補齊官方日線 → 產生 prep.json（到最近一個收盤日的指標底稿）
  collect.py live <資料夾>          13:05–13:26：輪詢證交所基本市況報導 → live.json
來源：www.twse.com.tw（每日收盤行情、除權息）、openapi.twse.com.tw（處置/變更交易/除權息預告）、mis.twse.com.tw（盤中報價）
"""
import json,sys,time,datetime,urllib.request,pathlib,re
TZ=datetime.timezone(datetime.timedelta(hours=8))
UA={'User-Agent':'Mozilla/5.0','Accept':'application/json,text/plain,*/*'}
def now():return datetime.datetime.now(TZ)
def get(u,retry=3,wait=6,extra=None):
    err=None
    for k in range(retry):
        try:
            with urllib.request.urlopen(urllib.request.Request(u,headers={**UA,**(extra or {})}),timeout=30) as r:return r.read().decode('utf-8','replace')
        except Exception as e:err=e;time.sleep(wait*(k+1))
    print('::warning::fetch failed',u.split('?')[0],err);return None
def jget(u,**k):
    b=get(u,**k)
    try:return json.loads(b) if b else None
    except ValueError:return None
def num(s):
    try:return float(str(s).replace(',',''))
    except (TypeError,ValueError):return None
def roc(s):
    a=re.findall(r'\d+',str(s or ''))
    if len(a)==1 and len(a[0])==7:s=a[0];return f'{int(s[:3])+1911}-{s[3:5]}-{s[5:]}'
    if len(a)==1 and len(a[0])==8:s=a[0];return f'{s[:4]}-{s[4:6]}-{s[6:]}'
    if len(a)>=3:return f'{int(a[0])+(1911 if int(a[0])<1911 else 0)}-{int(a[1]):02}-{int(a[2]):02}'
    return ''
def parse_day(j,day):
    """MI_INDEX → {代號:[開,高,低,收,量(股),額,參考價,名稱]}；參考價=收盤-漲跌（除權息日標 X，參考價另由除權息表補）"""
    t=next((t for t in (j or {}).get('tables',[]) if '證券代號' in (t.get('fields') or []) and '收盤價' in t['fields']),None)
    if not t or not t.get('data'):return None
    if (j.get('date') or day.strftime('%Y%m%d'))!=day.strftime('%Y%m%d'):return None
    F=t['fields'];ix=lambda k:F.index(k);out={}
    for r in t['data']:
        c=r[ix('證券代號')].strip()
        if not re.fullmatch(r'\d{4}|00\d{2,4}[A-Z]?',c):continue
        v=[num(r[ix(k)]) for k in ('開盤價','最高價','最低價','收盤價','成交股數','成交金額')]
        if v[3] is None or v[0] is None:continue
        s=r[ix('漲跌(+/-)')];d=num(r[ix('漲跌價差')]) or 0
        ref=None if 'X' in s else round(v[3]-(d if '+' in s else -d if '-' in s else 0),4)
        out[c]=v+[ref,r[ix('證券名稱')].strip()]
    return out if len(out)>500 else None
def exright(a,b):
    """除權息計算結果表 → {(日期,代號):參考價}"""
    j=jget(f'https://www.twse.com.tw/rwd/zh/exRight/TWT49U?startDate={a:%Y%m%d}&endDate={b:%Y%m%d}&response=json') or {}
    F=j.get('fields') or [];out={}
    try:i0,i1,i2=F.index('資料日期'),F.index('股票代號'),F.index('除權息參考價')
    except ValueError:return out
    for r in j.get('data') or []:
        p=num(r[i2])
        if p:out[(roc(r[i0]),r[i1].strip())]=p
    return out
def fetch_days(root,want):
    dd=root/'daily';dd.mkdir(parents=True,exist_ok=True)
    d=now().date();have=0;miss=0
    if now().hour<14:d-=datetime.timedelta(1)
    while have<want and miss<20:
        f=dd/f'{d}.json'
        if d.weekday()<5:
            if f.exists():have+=1;miss=0
            else:
                r=parse_day(jget(f'https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?date={d:%Y%m%d}&type=ALLBUT0999&response=json'),d)
                if r:f.write_text(json.dumps(r,ensure_ascii=False,separators=(',',':')),encoding='utf-8');have+=1;miss=0;print(d,len(r),flush=True)
                else:miss+=1
                time.sleep(3.2)
        d-=datetime.timedelta(1)
    fs=sorted(dd.glob('*.json'))
    for f in fs[:-want]:f.unlink()
    return fs[-want:]
HERE=pathlib.Path(__file__).resolve().parent.parent
def rules():return json.loads((HERE/'rules.json').read_text(encoding='utf-8'))
def closed():return set(json.loads((HERE/'holidays.json').read_text(encoding='utf-8'))['closed'])
def next_session(d,hol):
    d+=datetime.timedelta(1)
    while d.weekday()>4 or d.isoformat() in hol:d+=datetime.timedelta(1)
    return d
def mean(a):return sum(a)/len(a) if a else None
def tick(p):return .01 if p<10 else .05 if p<50 else .1 if p<100 else .5 if p<500 else 1 if p<1000 else 5
def ceil_tick(p):t=tick(p);return round(-(-round(p/t,6)//1)*t,2)
def build_prep(files,ex):
    """每檔股票到最近收盤日為止的底稿。ex: {(日期,代號):除權息參考價}"""
    days=[f.stem for f in files];data=[json.loads(f.read_text(encoding='utf-8')) for f in files];out={}
    for c in data[-1]:
        if not re.fullmatch(r'[1-9]\d{3}',c):continue
        seq=[(days[i],data[i][c]) for i in range(len(days)) if c in data[i]]
        if len(seq)<21 or seq[-1][0]!=days[-1]:continue
        on=[]
        for (d0,a),(d1,b) in zip(seq,seq[1:]):
            ref=b[6] if b[6] else ex.get((d1,c)) or a[3]   # 還原後的昨收
            if not ref or not b[0]:continue
            on.append(b[0]/ref-1)
        amt=[r[5] or 0 for _,r in seq]
        out[c]=dict(n=seq[-1][1][7],c=seq[-1][1][3],amt20=round(mean(amt[-20:])),on60=round(mean(on[-60:]),5) if len(on)>=45 else None)
    return dict(asOf=days[-1],sessions=len(days),stocks=out)
def blocked(day,nxt):
    """處置股、變更交易、下一交易日除權息 → {代號:原因}"""
    b={}
    for r in jget('https://openapi.twse.com.tw/v1/announcement/punish') or []:
        c=str(r.get('Code') or r.get('證券代號') or '').strip();p=str(r.get('DispositionPeriod') or r.get('處置起迄時間') or '')
        ds=[roc(x) for x in re.findall(r'\d{3}/\d{1,2}/\d{1,2}|\d{7}',p)]
        if c and (len(ds)<2 or ds[1]>=day):b[c]='處置股'
    time.sleep(2)
    for r in jget('https://openapi.twse.com.tw/v1/exchangeReport/TWT85U') or []:
        c=str(r.get('Code') or r.get('證券代號') or '').strip()
        if c:b[c]='變更交易'
    time.sleep(2)
    for r in jget('https://openapi.twse.com.tw/v1/exchangeReport/TWT48U_ALL') or []:
        c=str(r.get('Code') or r.get('股票代號') or '').strip();d=roc(r.get('Date') or r.get('除權除息日期'))
        if c and d==nxt:b.setdefault(c,'隔日除權息')
    return b
def eod(root,want=75):
    fs=fetch_days(root,want)
    if len(fs)<25:raise SystemExit('歷史資料不足，保留舊檔')
    a=datetime.date.fromisoformat(fs[0].stem);z=datetime.date.fromisoformat(fs[-1].stem)
    p=build_prep(fs,exright(a,z));hol=closed()
    today=now().date();sess=today if (today>z and today.weekday()<5 and today.isoformat() not in hol) else next_session(max(today,z),hol)
    p['forSession']=sess.isoformat();p['nextSession']=next_session(sess,hol).isoformat()
    p['blocked']=blocked(sess.isoformat(),p['nextSession']);p['built']=now().isoformat(timespec='seconds')
    if len(p['stocks'])<600:raise SystemExit(f"股票數異常 {len(p['stocks'])}，保留舊檔")
    (root/'prep.json').write_text(json.dumps(p,ensure_ascii=False,separators=(',',':')),encoding='utf-8')
    track(root,rules())
    print('prep',p['asOf'],'→',p['forSession'],len(p['stocks']),'blocked',len(p['blocked']))
# ---------- 盤中 ----------
def first(s):
    for x in str(s or '').split('_'):
        v=num(x)
        if v and v>0:return v
    return None
def quote(m):
    """基本市況報導一筆 → 報價。z 可能是 '-'（該次撮合無成交），依序改用 pz、買賣中價。"""
    ask,bid=first(m.get('a')),first(m.get('b'));z=num(m.get('z')) or num(m.get('pz'))
    if not z and ask and bid:z=round((ask+bid)/2,2)
    if not z:z=bid or ask
    y,h,l,o,v,u,w=[num(m.get(k)) for k in 'yhlovuw']
    if not (z and y and h and l and v):return None
    return dict(p=z,y=y,o=o,h=max(h,z),l=min(l,z),v=v*1000,ask=ask,bid=bid,up=u,dn=w,t=m.get('t'),d=m.get('d'))
def rank01(vals):
    """百分位 0~1（同值取平均），與回測一致"""
    o=sorted(range(len(vals)),key=lambda i:vals[i]);r=[0.]*len(vals);i=0
    while i<len(o):
        j=i
        while j+1<len(o) and vals[o[j+1]]==vals[o[i]]:j+=1
        for k in range(i,j+1):r[o[k]]=((i+j)/2+1)/len(vals)
        i=j+1
    return r
def features(q):
    # 報價沒有成交金額，用 累計量×(開+高+低+現價)/4 近似
    return dict(rng=(q['h']-q['l'])/q['y'],amt=q['v']*((q['o'] or q['p'])+q['h']+q['l']+q['p'])/4)
def why_not(c,q,prep):
    w=prep['blocked'].get(c)
    if w:return w
    if q['up'] and (q['p']>=q['up']-1e-9 or not q['ask']):return '鎖漲停，買不到'
    if q['dn'] and q['p']<=q['dn']+1e-9:return '跌停'
    return None
def score(quotes,prep,R,keep=30):
    """登記規則 A：分數 = 百分位(振幅)+百分位(成交額)。先在基本池算完百分位，再套檔位濾網。"""
    base=[];off=[]
    for c,q in quotes.items():
        s=prep['stocks'].get(c)
        if not s:continue
        f=features(q)
        if f['amt']<=R['minAmt'] or q['p']<R['minPrice']:continue
        w=why_not(c,q,prep);(off if w else base).append((c,q,s,f,w))
    if len(base)<30:return [],len(base)
    W=sum(R['weights'].values());sc=[0.]*len(base);ref={}
    for k,w in R['weights'].items():
        v=[b[3][k] for b in base];ref[k]=sorted(v)
        for i,x in enumerate(rank01(v)):sc[i]+=w*x
    import bisect
    rows=[(round(t/W,9),b) for t,b in zip(sc,base)]
    rows+=[(round(sum(w*bisect.bisect_right(ref[k],b[3][k])/len(base) for k,w in R['weights'].items())/W,9),b) for b in off]   # 排除股只供對照
    out=[]
    for t,(c,q,s,f,w) in rows:
        if not w and tick(q['p'])/q['p']>R['maxTickPct']+1e-12:w='一檔價差太大'
        out.append(dict(c=c,n=s['n'],s=round(100*t,1),_s=t,p=q['p'],y=q['y'],ask=q['ask'],bid=q['bid'],up=q['up'],amt=round(f['amt']/1e8,1),rng=round(f['rng'],4),on60=s.get('on60'),x=w))
    out.sort(key=lambda r:(-r.pop('_s'),-r['amt'],r['c']))
    ok=[r for r in out if not r['x']][:keep];cut=ok[min(5,len(ok)-1)]['s'] if ok else 0
    return ok+[r for r in out if r['x'] and r['s']>=cut][:10],len(base)
def poll(codes,size=80):
    out={}
    for i in range(0,len(codes),size):
        j=jget('https://mis.twse.com.tw/stock/api/getStockInfo.jsp?json=1&delay=0&ex_ch='+'|'.join(f'tse_{c}.tw' for c in codes[i:i+size]),retry=2,wait=2,extra={'Referer':'https://mis.twse.com.tw/stock/fibest.jsp'})
        for m in (j or {}).get('msgArray') or []:
            q=quote(m)
            if q:out[m.get('c')]=q
        time.sleep(1.6)
    return out
def live_once(prep,R,today,frozen=None):
    codes=[c for c,s in prep['stocks'].items() if s['amt20']>=R['poolAmt20']]
    if frozen:codes=[r['c'] for r in frozen['rows']]
    q=poll(codes);q={c:x for c,x in q.items() if x['d']==today.replace('-','')}
    at=now().strftime('%H:%M:%S')
    if frozen:                              # 13:20 定案後名次不再變，只更新價格與能不能買
        rows=[]
        for r in frozen['rows']:
            z=q.get(r['c'])
            if z:
                r={**r,**{k:z[k] for k in ('p','ask','bid')}};w=why_not(r['c'],z,prep)
                if w and not r['x']:r['x']=w
            rows.append(r)
        return {**frozen,'at':at,'rows':rows}
    rows,n=score(q,prep,R);ret=[x['p']/x['y']-1 for x in q.values() if features(x)['amt']>R['minAmt'] and x['p']>=R['minPrice']]   # 與回測同定義：有量股等權平均
    mkt=mean(ret);gap=(datetime.date.fromisoformat(prep['nextSession'])-datetime.date.fromisoformat(today)).days
    enter=mkt is not None and mkt<R['enterMktBelow'] and gap<=R['maxGapDays']
    return dict(date=today,at=at,asked=len(codes),got=len(q),pool=n,ok=bool(rows) and len(q)>=.8*len(codes),final=False,prepAsOf=prep['asOf'],nextSession=prep['nextSession'],
        mkt=round(mkt,5) if ret else None,enter=enter,gap=gap,rule=R['id'],rows=rows)
def freeze(r):
    for x in r['rows']:x['p0']=x['p']        # 定案價：進場上限以它為準，不跟著現價往上跑
    return r
def live(root,publish):
    prep=json.loads((root/'prep.json').read_text(encoding='utf-8'));R=rules();today=now().date().isoformat()
    if now().weekday()>4 or today in closed():print('休市');return
    if prep['forSession']!=today:raise SystemExit(f"底稿是給 {prep['forSession']} 用的，不是今天 {today}；不產生名單")
    hm=lambda:now().hour*60+now().minute
    if hm()>=806:print('已過 13:26，不執行');return
    while hm()<785:time.sleep(20)          # 13:05 開始
    fz=None
    while hm()<806:                         # 13:26 結束
        t0=time.time();r=live_once(prep,R,today,fz)
        if r['ok']:
            if not fz and r['at']>='13:19:30':r['final']=True;r['finalAt']=r['at'];fz=freeze(r)
            (root/'live.json').write_text(json.dumps(r,ensure_ascii=False,separators=(',',':')),encoding='utf-8');publish()
        print(r['at'],r['got'],'/',r['asked'],'final' if r['final'] else '','ok' if r['ok'] else '報價不足，不發布',flush=True)
        time.sleep(max(5,70-(time.time()-t0)))
def track(root,R):
    """紙上成績（2.8 折）：官方收盤價買第一名；掛淨賺 target 的目標價，兩天內碰到就賣，第二天沒到用收盤價賣。
    picks/ 由盤中定案名單存檔，事後不改。r=兩天賣法，o=隔天開盤就賣（對照）。"""
    pk=root/'picks';pk.mkdir(exist_ok=True);lf=root/'live.json'
    if lf.exists():
        r=json.loads(lf.read_text(encoding='utf-8'))
        if r.get('final') and not (pk/f"{r['date']}.json").exists():
            top=[dict(c=x['c'],n=x['n'],s=x['s'],p=x['p']) for x in r['rows'] if not x['x']][:R['K']] if r.get('enter') else []
            (pk/f"{r['date']}.json").write_text(json.dumps(dict(date=r['date'],finalAt=r['finalAt'],rule=r['rule'],mkt=r['mkt'],enter=r.get('enter'),picks=top),ensure_ascii=False),encoding='utf-8')
    tj=json.loads((root/'track.json').read_text(encoding='utf-8')) if (root/'track.json').exists() else {}
    old={(t['d'],t['c']):t for t in tj.get('rows',[])} if tj.get('rule')==R['id'] else {}   # 換規則就重新開始記
    fee=.001425*.28;net=lambda b,x:x*(1-fee-.003)/(b*(1+fee))-1
    days=sorted(f.stem for f in (root/'daily').glob('*.json'));day=lambda d:json.loads((root/'daily'/f'{d}.json').read_text(encoding='utf-8'))
    for f in sorted(pk.glob('*.json')):
        j=json.loads(f.read_text(encoding='utf-8'))
        if j['rule']!=R['id'] or j['date'] not in days or not j['picks']:continue
        fw=[d for d in days if d>j['date']][:R['holdDays']];A=day(j['date'])
        for x in j['picks']:
            c=x['c'];k=(j['date'],c)
            if (k in old and old[k].get('w')) or c not in A or not fw:continue
            buy=A[c][3];tg=ceil_tick(buy*(1+R['target']+2*fee+.003));u=tick(tg);f1=1.;w=None;sell=None;o=None
            for i,d in enumerate(fw,1):
                y=day(d).get(c)
                if not y:break
                if i>1 and y[6]:f1*=prev/y[6]          # 第二天除權息：換回買進時的價格基準
                op,hi,cl=y[0]*f1,y[1]*f1,y[3]*f1;prev=y[3]
                if i==1:o=net(buy,op)
                if op>=tg:sell,w=op,i
                elif hi>=tg+u-1e-9:sell,w=tg,i
                elif i==R['holdDays']:sell,w=cl,i+1
                if w:break
            if o is not None:old[k]=dict(d=j['date'],c=c,n=x['n'],b=buy,t=tg,s=round(sell,2) if w else None,w=w,r=round(net(buy,sell),5) if w else None,o=round(o,5))
    (root/'track.json').write_text(json.dumps(dict(rule=R['id'],asOf=now().isoformat(timespec='seconds'),rows=sorted(old.values(),key=lambda t:(t['d'],t['c']))),ensure_ascii=False,separators=(',',':')),encoding='utf-8')
    print('track',len(old))
if __name__=='__main__':
    root=pathlib.Path(sys.argv[2])
    if sys.argv[1]=='eod':eod(root,int(sys.argv[3]) if len(sys.argv)>3 else 75)
    elif sys.argv[1]=='probe':            # 收盤後自我測試：用最近收盤日的最後報價走一次盤中流程，不發布名單
        p=json.loads((root/'prep.json').read_text(encoding='utf-8'));t0=time.time();r=live_once(p,rules(),p['asOf'])
        r.update(seconds=round(time.time()-t0,1),testedAt=now().isoformat(timespec='seconds'));(root/'probe.json').write_text(json.dumps(r,ensure_ascii=False,indent=0),encoding='utf-8');print('probe',r['got'],'/',r['asked'],r['ok'])
    elif sys.argv[1]=='live':
        import subprocess
        live(root,lambda:subprocess.run(['bash',str(HERE/'collector'/'publish_live.sh'),str(root)],check=False))
