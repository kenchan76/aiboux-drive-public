const assert = require('node:assert/strict');
const test = require('node:test');
const core = require('../Core/DriveCore.js');
const t = s => new Date(s + '+09:00').valueOf();
const p = (lat,lon,t,acc=5,speed=10) => ({lat,lon,t,acc,speed});
const go = t('2026-12-14T10:00:00');
const end = go+10*60000;
const sample = {start:go,end,meters:12550,category:'business',car:'営業車 01',purpose:'=1+1（架空の訪問）',limited:false};

test('新規はオフ。勤務時間は開始を含み終了を含まない（日本時間）',()=>{
  assert.equal(core.scheduleKey(go,'off',540,1080,62),null);
  assert.equal(core.scheduleKey(t('2026-12-14T08:59:59'),'hours',540,1080,62),null);
  assert.match(core.scheduleKey(t('2026-12-14T09:00:00'),'hours',540,1080,62),/^hours:/);
  assert.equal(core.scheduleKey(t('2026-12-14T18:00:00'),'hours',540,1080,62),null);
  assert.equal(core.scheduleKey(t('2026-12-13T13:00:00'),'hours',540,1080,62),null);
  assert.equal(core.scheduleKey(t('2026-12-13T13:00:00'),'allDay',540,1080,62),'allDay');
});
test('日付をまたぐ勤務は開始曜日に帰属',()=>{
  const mon = core.scheduleKey(t('2026-12-14T23:59:59'),'hours',1320,360,2);
  assert.match(mon,/^hours:/);
  assert.equal(core.scheduleKey(t('2026-12-15T05:59:59'),'hours',1320,360,2),mon);
  assert.equal(core.scheduleKey(t('2026-12-15T06:00:00'),'hours',1320,360,2),null);
  assert.equal(core.scheduleKey(t('2026-12-15T23:00:00'),'hours',1320,360,2),null);
});
test('未選択の曜日・開始終了が同時刻・不正時刻は安全側で記録しない',()=>{
  assert.equal(core.scheduleKey(go,'hours',540,1080,0),null);
  assert.equal(core.scheduleKey(go,'hours',540,540,62),null);
  assert.equal(core.scheduleKey(go,'hours',-1,1080,62),null);
});
test('経路距離は有効点を積算。欠測区間・GPSの跳び・重複を加算しない',()=>{
  let a=p(42,140,go);
  let b=p(42.001,140,go+10000);
  const data=core.segment(a,b);
  assert.equal(data.kind,'move'); assert.ok(data.m>111&&data.m<112);
  assert.deepEqual(core.segment(a,p(42.10,140,go+2000)),{kind:'ignore',m:0});
  assert.deepEqual(core.segment(a,p(42.01,140,go+120000)),{kind:'gap',m:0});
  assert.deepEqual(core.segment(a,{...b,acc:100}),{kind:'ignore',m:0});
  assert.deepEqual(core.segment(b,a),{kind:'ignore',m:0});
  assert.deepEqual(core.segment(a,a),{kind:'ignore',m:0});
});
test('長い停車や低速GPS揺れで距離や新しい走行区間を作らない',()=>{
  let a=p(42,140,go,12,0);
  assert.deepEqual(core.segment(a,p(42.00006,140,go+10000,12,0)),{kind:'idle',m:0});
  assert.deepEqual(core.segment(a,p(42.00006,140,go+120000,12,0)),{kind:'idle',m:0});
  assert.equal(core.segment(a,p(42.001,140,go+130000),go+120000).kind,'move');
});
test('円/kmと端数処理。小数を整数で扱う',()=>{
  assert.equal(core.parseRate('25.55'),2555); assert.equal(core.parseRate('15'),1500);
  assert.equal(core.parseRate(' 0.05 '),5); assert.equal(core.parseRate('0.001'),null);
  assert.equal(core.parseRate('1e2'),null); assert.equal(core.parseRate('-15'),null);
  assert.equal(core.yenFor(500,2500),13);
  assert.equal(core.yenFor(500,2500,'down'),12);
  assert.equal(core.yenFor(500,2500,'up'),13);
  assert.equal(core.yenFor(12550,2555),321);
});
test('選択期間内の業務のみを出力し、私用・通勤・未分類は含めない',()=>{
  const rows=[sample,{...sample,start:end,category:'personal'},{...sample,category:'commute'},
    {...sample,category:'pending'},{...sample,start:go-1},{...sample,start:end+1}];
  const report=core.report(rows,go,end+1,2555,'nearest');
  assert.equal(report.rows.length,1); assert.equal(report.amount,321); assert.equal(report.meters,12550);
  assert.equal(report.rows[0].purpose,sample.purpose);
  assert.throws(()=>core.report(rows,end+2,go,2555,'nearest'));
  assert.throws(()=>core.workbook(core.report(rows,go-4,go-3,2555,'nearest')));
});
test('実際の .xlsx をバイト列とBase64の両方で作成（Excelの実読込は別スクリプト）',()=>{
  const out=core.report([sample],go,end+1,2555,'nearest');
  const bytes=Buffer.from(core.workbook(out));
  assert.equal(bytes.toString('hex',0,4),'504b0304');
  assert.deepEqual(bytes,Buffer.from(core.workbookBase64([sample],go,end+1,2555,'nearest'),'base64'));
});

test('架空例: 単価20円、業務12.5km・私用2.5kmなら業務1行250円',()=>{
  const rows=[{...sample,meters:12500},{...sample,meters:2500,category:'personal'}];
  const r=core.report(rows,go,end+1,core.parseRate('20'),'nearest');
  assert.deepEqual([r.rows.length,r.meters,r.amount],[1,12500,250]);
});
