const assert=require('node:assert/strict'),{test}=require('node:test');
const C=require('../Core/DriveCore.js');
const t=s=>new Date(s).valueOf();
const j=s=>t(s+'+09:00');
const trip=(start,category,meters,other={})=>({start,end:start+60000,category,meters,...other});
test('UTCの日付と異なる境界も日本の月・日へ集計する',()=>{
 assert.equal(C.dayKey(t('2026-11-30T14:59:59Z')),'2026-11-30');
 assert.equal(C.dayKey(t('2026-11-30T15:00:00Z')),'2026-12-01');
 assert.equal(C.dayKey(t('2026-12-31T14:59:59Z')),'2026-12-31');
 assert.equal(C.dayKey(t('2026-12-31T15:00:00Z')),'2027-01-01');
});
test('大の月小の月・閏年・年越しのカレンダーで週開始と末日が合う',()=>{
 assert.deepEqual(C.monthBounds('2026-12'),{first:j('2026-12-01T00:00:00'),end:j('2027-01-01T00:00:00'),length:31,weekday:2});
 assert.equal(C.monthBounds('2028-02').length,29);
 assert.equal(C.monthBounds('2027-02').length,28);
 assert.equal(C.monthBounds('2027-04').length,30);
 assert.equal(C.shiftMonth('2026-12',1),'2027-01');
 assert.equal(C.shiftMonth('2026-01',-1),'2025-12');
 assert.equal(C.monthBounds('2026-00'),null);
 assert.equal(C.monthBounds('2026-13'),null);
 assert.equal(C.periodLabel(0,NaN),'');
});
test('各日合計には全分類を含め、業務と私用・未分類をあわせて正しい距離にする',()=>{
 const first=j('2026-12-14T11:00:00');
 const rows=[trip(first,'business',12500),trip(first+3600000,'personal',2500),
   trip(first+7200000,'pending',750),trip(first+86400000,'commute',1000)];
 const c=C.calendarDays('2026-12',rows);
 assert.deepEqual(c.days[13],{day:14,key:'2026-12-14',meters:15750,count:3,pending:1,parts:{business:12500,commute:0,personal:2500,pending:750}});
 assert.deepEqual(c.days[14],{day:15,key:'2026-12-15',meters:1000,count:1,pending:0,parts:{business:0,commute:1000,personal:0,pending:0}});
 assert.equal(c.days[15].meters,0);
});
test('日付をまたぐ1件は出発日にだけ集計し、翌日に重複しない',()=>{
 const start=j('2026-12-31T23:55:00'),end=j('2027-01-01T00:12:00');
 const data=[trip(start,'business',1000,{end})];
 assert.equal(C.calendarDays('2026-12',data).days[30].count,1);
 assert.equal(C.calendarDays('2027-01',data).days[0].count,0);
 assert.equal(C.monthReport(data,'2026-12',2000).amount,20);
 assert.equal(C.monthReport(data,'2027-01',2000).amount,0);
});
test('選んだ月の業務だけ出力し、別月・私用・未分類・通勤と座標を除外する',()=>{
 const local=j('2026-12-01T00:00:00'),end=j('2027-01-01T00:00:00');
 const rows=[trip(local-1,'business',10000),trip(local,'business',12500,{origin:'架空出発地',destination:'架空到着地',route:[{lat:12,lon:32}]}),
   trip(local,'personal',2500,{origin:'漏れてはいけない私用地'}),trip(local,'pending',9000),
   trip(local,'commute',3000),trip(end-1,'business',7500),trip(end,'business',100000)];
 const r=C.monthReport(rows,'2026-12',2000,'nearest');
 assert.deepEqual([r.rows.length,r.meters,r.amount],[2,20000,400]);
 assert.equal(r.rows[0].origin,'架空出発地'); assert.equal(r.rows[0].destination,'架空到着地');
 assert.equal(r.rows[0].route,undefined);
 assert.doesNotMatch(JSON.stringify(r),/漏れてはいけない私用地|latitude|longitude/);
 const jan=C.monthReport(rows,'2027-01',2000,'nearest');
 assert.deepEqual([jan.rows.length,jan.amount],[1,2000]);
});
test('空月・壊れた走行・期間不正では集計値を捏造せず出力を止める',()=>{
 const v=j('2026-12-15T12:00:00');
 const rows=[null,trip(NaN,'business',100),trip(v,'unknown',100),trip(v,'business',NaN),trip(v,'business',-1)];
 assert.ok(C.calendarDays('2026-12',rows).days.every(x=>x.count===0));
 assert.equal(C.monthReport(rows,'2026-12',2000).rows.length,0);
 assert.throws(()=>C.workbook(C.monthReport(rows,'2026-12',2000)));
 assert.throws(()=>C.monthReport(rows,'bad',2000));
});
test('月範囲・任意範囲に共通のJST表示',()=>{
 assert.equal(C.periodLabel(j('2026-12-01T00:00:00'),j('2026-12-31T00:00:00')),'2026年12月1日〜2026年12月31日');
});
