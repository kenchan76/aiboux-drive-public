const assert=require('node:assert/strict'),{test}=require('node:test');
const C=require('../Core/DriveCore.js');
const j=s=>new Date(s+'+09:00').valueOf();
const v=(clock,category,meters)=>{const start=j(clock);return {start,end:start+1000,category,meters};};
test('月の合計と週別積み上げ、日別区分が厳密に一致する',()=>{
 const rows=[v('2026-12-05T23:58:00','personal',3000),v('2026-12-06T00:00:00','business',1000),
 v('2026-12-06T00:01:00','commute',2000),v('2026-12-07T01:00:00','pending',700),v('2026-12-31T22:00:00','business',3300),
 v('2027-01-01T00:00:00','business',5000)];
 const r=C.calendarDays('2026-12',rows);
 assert.equal(r.weeks.length,5);
 assert.deepEqual(r.weeks[0],{index:1,first:1,last:5,focus:5,meters:3000,parts:{business:0,commute:0,personal:3000,pending:0}});
 assert.deepEqual(r.weeks[1],{index:2,first:6,last:12,focus:7,meters:3700,parts:{business:1000,commute:2000,personal:0,pending:700}});
 assert.equal(r.days[5].meters,3000);
 assert.equal(r.weeks.reduce((x,w)=>x+w.meters,0),r.meters);
 assert.equal(r.meters,10000);
});
test('月初が土曜で6行ある場合も翌月分を取り込まず、空週はゼロで表示する',()=>{
 const rows=[v('2026-08-31T15:00:00','business',1100),v('2026-09-01T00:00:00','business',9800)];
 const r=C.calendarDays('2026-08',rows);
 assert.equal(r.weeks.length,6);
 assert.equal(r.weeks[5].first,30);
 assert.equal(r.weeks[5].last,31);
 assert.equal(r.weeks[5].focus,31);
 assert.equal(r.weeks[5].meters,1100);
 assert.ok(r.weeks.slice(0,5).every(w=>w.meters===0&&w.focus===w.first));
 assert.equal(C.calendarDays('2026-07',rows).meters,0);
});
