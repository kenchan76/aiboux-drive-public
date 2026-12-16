const assert=require('node:assert/strict'),{test}=require('node:test');
const C=require('../Core/DriveCore.js');
const j=s=>new Date(s+'+09:00').valueOf();
const period=C.closingPeriod('2026-12',15);
const now=period.end+1000;
const trip=(start,category='business',meters=3000)=>({start,end:start+3000,category,meters});
const lock={action:'lock',period,at:now};
test('締め日末まではロック不可、JSTの翌日0時ちょうどから候補になる',()=>{
 const rows=[trip(period.end-1),trip(period.end,'personal')];
 assert.equal(C.assessLock(period,period.end-1,rows,[]).status,'open');
 assert.deepEqual(C.assessLock(period,period.end,rows,[]),{status:'ready',count:1,pending:0});
 assert.equal(C.covers(period,period.first),true);
 assert.equal(C.covers(period,period.end),false);
});
test('案内は直近の締め済み期間を選び、現在進行中の期間は選ばない',()=>{
 assert.deepEqual(C.pastClose(j('2026-12-15T23:59:59'),15), C.closingPeriod('2026-11',15));
 assert.deepEqual(C.pastClose(j('2026-12-16T00:00:00'),15),period);
 assert.deepEqual(C.pastClose(j('2027-01-01T00:00:00')),C.closingPeriod('2026-12'));
 assert.deepEqual(C.pastClose(j('2027-03-01T00:00:00'),30),C.closingPeriod('2027-02',30));
});
test('未分類・私用も保護する。相談の確認なしでデータを変えない',()=>{
 const rows=[trip(period.first,'pending'),trip(period.first+60000,'personal'),trip(period.end)];
 assert.deepEqual(C.assessLock(period,now,rows,[]),{status:'ready',count:2,pending:1});
 assert.deepEqual(C.currentLocks([]),[]);
 assert.deepEqual(C.assessLock(period,now,rows,[lock]),{status:'locked',count:2,pending:1});
 assert.equal(C.currentLocks([lock]).some(p=>C.covers(p,rows[0].start)),true);
 assert.equal(C.currentLocks([lock]).some(p=>C.covers(p,rows[2].start)),false);
});
test('解除の履歴があれば編集可。再ロックは新しいイベントで、出力は読める',()=>{
 const unlocked={action:'unlock',period,at:now+1000}, lockedAgain={action:'lock',period,at:now+2000};
 const rows=[trip(period.first),trip(period.first+6000,'pending')];
 assert.equal(C.currentLocks([lock,unlocked]).length,0);
 assert.equal(C.assessLock(period,now,rows,[lock,unlocked]).status,'ready');
 assert.equal(C.currentLocks([lock,unlocked,lockedAgain]).length,1);
 assert.equal(C.assessLock(period,now,rows,[lock,unlocked,lockedAgain]).status,'locked');
 const exportReport=C.report(rows,period.first,period.end,2000,'nearest');
 assert.equal(exportReport.rows.length,1);
 assert.equal(exportReport.amount,60);
 assert.equal(Buffer.from(C.workbook(exportReport)).subarray(0,4).toString('hex'),'504b0304');
});
test('締め日を変えた重複ロック、記録中、空期間、破損した境界は対象外',()=>{
 const rows=[trip(period.first+60000)];
 assert.equal(C.assessLock(C.closingPeriod('2026-12',14),now,rows,[lock]).status,'overlap');
 assert.equal(C.assessLock(period,now,rows,[],period.first).status,'recording');
 assert.equal(C.assessLock(period,now,[],[]).status,'empty');
 assert.equal(C.assessLock({...period,first:period.first+1},now,rows,[]).status,'invalid');
 assert.equal(C.lockKey({...period,end:period.first}),null);
});
