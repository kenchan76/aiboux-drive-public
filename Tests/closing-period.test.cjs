const assert=require('node:assert/strict'),{test}=require('node:test');
const C=require('../Core/DriveCore.js');
const j=s=>new Date(s+'+09:00').valueOf();
const trip=(s,category,meters=1000)=>{const start=j(s);return {start,end:start+60000,category,meters};};
const visible=b=>[C.dayKey(b.first),C.dayKey(b.last)];
test('初期値の月末締めは暦月の1日から末日まで',()=>{
 assert.deepEqual(visible(C.closingPeriod('2026-12')),['2026-12-01','2026-12-31']);
 assert.deepEqual(visible(C.closingPeriod('2028-02')),['2028-02-01','2028-02-29']);
 assert.deepEqual(visible(C.closingPeriod('2027-01',1)),['2026-12-02','2027-01-01']);
});
test('25日締めの締め月は前月26日から当月25日。12月→1月の境目も重複しない',()=>{
 const dec=C.closingPeriod('2026-12',25),jan=C.closingPeriod('2027-01',25);
 assert.deepEqual(visible(dec),['2026-11-26','2026-12-25']);
 assert.deepEqual(visible(jan),['2026-12-26','2027-01-25']);
 assert.equal(dec.end,jan.first);
 assert.equal(jan.end,j('2027-01-26T00:00:00'));
});
test('短い2月は末日へ補正。閏年と翌月にも重複も取りこぼしもない',()=>{
 for(const [y,last] of [['2027','28'],['2028','29']]){
  const jan=C.closingPeriod(y+'-01',30),feb=C.closingPeriod(y+'-02',30),mar=C.closingPeriod(y+'-03',30);
  assert.deepEqual(visible(feb),[y+'-01-31',y+'-02-'+last]);
  assert.equal(feb.clamped,true);assert.equal(jan.end,feb.first);assert.equal(feb.end,mar.first);
  assert.deepEqual(visible(mar),[y+'-03-01',y+'-03-30']);
 }
 assert.deepEqual(visible(C.closingPeriod('2027-04',31)),['2027-04-01','2027-04-30']);
 assert.equal(C.closingPeriod('2027-04',31).clamped,true);
});
test('出発が切替の1ミリ秒前とちょうどの場合をそれぞれ一度だけ出力',()=>{
 const b=C.closingPeriod('2026-12',25);
 const before={start:b.first-1,end:b.first+40,category:'business',meters:1000};
 const first={start:b.first,end:b.first+40,category:'business',meters:2000};
 const last={start:b.end-1,end:b.end+40,category:'business',meters:3000};
 const after={start:b.end,end:b.end+40,category:'business',meters:4000};
 const rows=[before, first, last, after, {...last,category:'personal'}, {...last,category:'pending'}, {...last,category:'commute'}];
 assert.equal(C.monthReport(rows,'2026-11',2000,'nearest',25).meters,1000);
 assert.equal(C.monthReport(rows,'2026-12',2000,'nearest',25).meters,5000);
 assert.equal(C.monthReport(rows,'2027-01',2000,'nearest',25).meters,4000);
});
test('夏時間のある端末でも締め日を常に日本時間で扱う',()=>{
 const a=C.closingPeriod('2026-03',25),b=C.closingPeriod('2026-11',25);
 assert.equal(new Date(a.first).toISOString(),'2026-02-25T15:00:00.000Z');
 assert.equal(new Date(a.end).toISOString(),'2026-03-25T15:00:00.000Z');
 assert.equal(new Date(b.first).toISOString(),'2026-10-25T15:00:00.000Z');
 assert.equal(new Date(b.end).toISOString(),'2026-11-25T15:00:00.000Z');
});
test('締め日を変更しても日別カレンダーは暦月、同じ日付の総距離は変わらない',()=>{
 const rows=[trip('2026-12-30T09:00:00','business'),trip('2026-12-30T11:00:00','personal',1300)];
 assert.equal(C.monthReport(rows,'2026-12',2000,'nearest',25).rows.length,0);
 assert.equal(C.monthReport(rows,'2027-01',2000,'nearest',25).rows.length,1);
 assert.equal(C.calendarDays('2026-12',rows).days[29].meters,2300);
 assert.equal(C.calendarDays('2027-01',rows).days[0].count,0);
});
test('不正な設定、期間、締め月は出力を止める。ファイル名に実期間を入れる',()=>{
 for(const x of [0,32,NaN,'25',-1,17.2]) assert.equal(C.closingPeriod('2026-12',x),null);
 assert.equal(C.closingPeriod('2026-13',25),null);
 assert.equal(C.periodStem('Aiboux_Drive','2026-12',j('2026-11-26T00:00:00'),j('2026-12-25T00:00:00')),
   'Aiboux_Drive_2026-12_20261126-20261225.xlsx');
 assert.equal(C.periodStem('Aiboux_Drive','',j('2026-12-01T00:00:00'),j('2026-11-30T00:00:00')),null);
});
