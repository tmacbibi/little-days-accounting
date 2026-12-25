"""python3 overnight/tests/collect_test.py：不連網，用假回應測資料程式"""
import sys,json,pathlib,tempfile,datetime
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]/'collector'));import collect as X
F=['證券代號','證券名稱','成交股數','成交筆數','成交金額','開盤價','最高價','最低價','收盤價','漲跌(+/-)','漲跌價差']
def mi(day,n=900,px=100.,skip=0):
    rows=[[f'{1000+i+(1 if i>=0 else 0)}','股'+str(i),'1,000,000','500','100,000,000',f'{px:.2f}',f'{px*1.03:.2f}',f'{px*.98:.2f}',f'{px*1.01:.2f}','<p style= color:red>+</p>','1.00'] for i in range(n)]
    rows.append(['0050','元大台灣50','1','1','1','--','--','--','--','<p> </p>','0.00']);rows.append(['030001','權證','1','1','1','1','1','1','1','<p>X</p>','0'])
    return dict(stat='OK',date=day.strftime('%Y%m%d'),tables=[dict(fields=['指數'],data=[['x']]),dict(fields=F,data=rows)])
d=datetime.date(2026,12,24)
r=X.parse_day(mi(d),d);assert len(r)==900 and '0050' not in r and '030001' not in r;assert r['1001'][3]==101 and r['1001'][6]==100
assert X.parse_day(mi(d),datetime.date(2026,12,25)) is None and X.parse_day({'stat':'很抱歉，沒有符合條件的資料!'},d) is None
assert X.roc('1151224')=='2026-12-24' and X.roc('115/12/24')=='2026-12-24' and X.roc('115年12月24日')=='2026-12-24' and X.roc('20261224')=='2026-12-24'
h=X.closed();assert X.next_session(d,h)==datetime.date(2026,12,28) and X.next_session(datetime.date(2027,2,1),h)==datetime.date(2027,2,11)
q=X.quote(dict(z='-',pz='-',a='101.0_101.5_',b='100.0_',y='100',h='102',l='98',o='99',v='1,234',u='110',w='90'));assert q['p']==100.5 and q['v']==1234000
assert X.quote(dict(z='-',y='100',h='-',l='-',v='0')) is None
assert X.rank01([1,3,3,2])==[.25,.875,.875,.5]
# 全流程 eod（假網路）
root=pathlib.Path(tempfile.mkdtemp());X.time.sleep=lambda s:None
class N(datetime.datetime):
    @classmethod
    def now(c,tz=None):return c(2026,12,24,16,40,tzinfo=X.TZ)
X.now=lambda:N.now()
def jget(u,**k):
    if 'MI_INDEX' in u:
        day=datetime.datetime.strptime(u.split('date=')[1][:8],'%Y%m%d').date();return mi(day) if day.isoformat() not in h and day!=datetime.date(2026,10,9) else {'stat':'no'}
    if 'TWT49U' in u:return dict(fields=['資料日期','股票代號','股票名稱','除權息前收盤價','除權息參考價'],data=[['115年12月23日','1001','x','101.00','96.00']])
    if 'punish' in u:return [dict(Code='1002',DispositionPeriod='115/12/20～115/12/31'),dict(Code='1003',DispositionPeriod='115/11/01～115/11/15')]
    if 'TWT85U' in u:return [dict(Code='1004')]
    if 'TWT48U' in u:return [dict(Date='1151229',Code='1005'),dict(Date='1151228',Code='1006')]
X.jget=jget
RID=X.rules()['id']
def lv(d,nx,en):(root/'live.json').write_text(json.dumps(dict(date=d,final=True,finalAt='13:20:05',rule=RID,nextSession=nx,enter=en,mkt=-.01,rows=[dict(c='1008',n='乙',s=99,p=101,x='處置股'),dict(c='1007',n='甲',s=98,p=101,x=None),dict(c='1009',n='丙',s=97,p=101,x=None)])))
lv('2026-12-22','2026-12-23',True)
X.eod(root,60);p=json.loads((root/'prep.json').read_text());assert p['asOf']=='2026-12-24' and p['forSession']=='2026-12-28' and p['nextSession']=='2026-12-29',p['forSession']
assert p['blocked']=={'1002':'處置股','1004':'變更交易','1005':'隔日除權息'},p['blocked']
s=p['stocks'];assert s['1010']['on60']==0 and s['1010']['amt20']==100000000 and p['sessions']==60
t=json.loads((root/'track.json').read_text())['rows'];assert [x['c'] for x in t]==['1007'],t
# 每天 開100 高103 低98 收101、參考價100：收101買→目標102.5；次日換算後高 103 → 碰到目標
assert t[0]['b']==101 and t[0]['t']==102.5 and t[0]['w']==2 or t[0]['w']==1,t
net=lambda b,x:x*(1-.000399-.003)/(b*1.000399)-1
assert abs(t[0]['r']-net(101,102.5))<1e-5 and abs(t[0]['o']-net(101,100))<1e-5,t
lv('2026-12-21','2026-12-22',False);X.eod(root,60);assert len(json.loads((root/'track.json').read_text())['rows'])==1 and json.loads((root/'picks'/'2026-12-21.json').read_text())['picks']==[]
lv('2026-12-24','2026-12-28',True);X.eod(root,60);assert len(json.loads((root/'track.json').read_text())['rows'])==1   # 還沒有下一天的價格
# 盤中：大盤跌才進場
R=X.rules();P=dict(asOf='2026-12-23',nextSession='2026-12-25',blocked={},stocks={str(1000+i):dict(n='x',c=100,amt20=1e9,on60=0) for i in range(1,60)})
def fake(sign):X.poll=lambda codes,size=80:{c:dict(p=100+sign*(1+int(c)%3),y=100,o=100,h=104,l=96,v=5000000+int(c)*1000,ask=101,bid=100,up=110,dn=90,t='13:20:00',d='20261224') for c in codes}
fake(-1);a=X.live_once(P,R,'2026-12-24');assert a['ok'] and a['enter'] is True and a['mkt']<0
fz=X.freeze(a);X.poll=lambda codes,size=80:{c:dict(p=105,y=100,o=100,h=105,l=96,v=6000000,ask=105,bid=104,up=110,dn=90,t='13:24:00',d='20261224') for c in codes}
z=X.live_once(P,R,'2026-12-24',fz)['rows'][0];assert z['p']==105 and z['p0']<100,z
fake(1);assert X.live_once(P,R,'2026-12-24')['enter'] is False
fake(-1);assert X.live_once({**P,'nextSession':'2026-12-28'},R,'2026-12-24')['enter'] is False   # 連假前空手
assert X.ceil_tick(102.39)==102.5 and X.ceil_tick(49.92)==49.95 and X.ceil_tick(100)==100
print('collector ok')
