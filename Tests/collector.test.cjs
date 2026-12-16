// Same retention policy called by DriveModel.swift before any GPS sample is retained.
const assert=require('node:assert/strict'), {test}=require('node:test');
const C=require('../Core/DriveCore.js');
const t=x=>new Date(x+'+09:00').valueOf();
const start=t('2026-12-14T09:00:00'), end=t('2026-12-14T18:00:00');
const rules={precise:true, locationAuthorized:true, autoReady:true, mode:'hours', start:540, end:1080, days:62};
const state={key:null,lastSeen:0,manualStart:null};
const point=(time, over={})=>({lat:42,lon:140,t:time,acc:8,speed:11,...over});
const step=(now,time=now,opts={})=>C.planSample(
 {now,point:point(time,opts.point),manual:opts.manual??false,automotive:opts.automotive??true},
 {...state,...opts.state},{...rules,...opts.rules});
test('勤務開始前の位置は保存せず、開始時刻から新規の走行にする',()=>{
 assert.equal(step(start-1).accept,false);
 assert.equal(step(start,start-1).accept,false);
 let event=step(start);
 assert.equal(event.start,true);assert.equal(event.accept,true);assert.match(event.key,/^hours:/);
});
test('勤務終了に達したら終了し、終了後に届いた勤務内のGPS位置も再開の理由にしない',()=>{
 const key=step(end-1).key;
 assert.deepEqual(step(end,end-1,{state:{key}}),{finish:true,start:false,accept:false,key:null});
 assert.equal(step(end).accept,false);
 assert.equal(step(end+1,end,{state:{key}}).finish,true);
});
test('日またぎをひとつの勤務として扱い、火曜夜・終了時・境界越えを別扱いにする',()=>{
 const night={start:1320,end:360,days:2};
 const open=step(t('2026-12-14T22:00:00'),undefined,{rules:night});
 assert.ok(open.accept);
 let mid=step(t('2026-12-15T02:00:00'),undefined,{rules:night,state:{key:open.key}});
 assert.ok(mid.accept); assert.equal(open.key,mid.key); assert.equal(mid.start,false);
 assert.equal(step(t('2026-12-15T06:00:00'),undefined,{rules:night,state:{key:open.key}}).finish,true);
 assert.equal(step(t('2026-12-15T22:00:00'),undefined,{rules:night}).accept,false);
});
test('計測オフ・OSの拒否/精度低下・自動の準備未完ではGPS位置を保存しない',()=>{
 const key=step(start).key;
 for(const block of [{mode:'off'},{locationAuthorized:false},{precise:false},{autoReady:false}]){
   let d=step(start+100,undefined,{rules:block,state:{key}});
   assert.equal(d.finish,true);assert.equal(d.accept,false);assert.equal(d.start,false);
 }
 assert.equal(step(start,undefined,{rules:{locationAuthorized:false},manual:true,state:{manualStart:start}}).accept,false);
});
test('勤務外の手動記録は開始後だけ。開始前にキャッシュされた点と停止後の位置は保存しない',()=>{
 const now=end+100000, manualStart=now-1000;
 assert.equal(step(now,manualStart-1,{manual:true,state:{key:'manual',manualStart}}).accept,false);
 assert.equal(step(now,manualStart,{manual:true,state:{key:'manual',manualStart}}).accept,true);
 assert.equal(step(now,now,{manual:true,state:{key:'manual',manualStart},rules:{mode:'off'}}).accept,true);
 assert.deepEqual(step(now,now,{rules:{mode:'off'},state:{key:'manual'}}),{finish:true,start:false,accept:false,key:null});
});
test('移動タイプが不明、遅すぎる、GPSが古い/未来/低精度/重複/順序逆の場合は安全側',()=>{
 const now=start+180001, key=step(start).key;
 for(const over of [{automotive:false},{point:{speed:1}},{point:{speed:NaN}},{point:{acc:41}},{point:{lon:200}}]){
   assert.equal(step(now,now,over).accept,false);
 }
 assert.equal(step(now,now-120000).accept,false);
 assert.equal(step(now,now+4001).accept,false);
 assert.equal(step(now,now,{state:{key,lastSeen:now}}).accept,false);
 assert.equal(step(now,now-1,{state:{key,lastSeen:now}}).accept,false);
});
test('架空の走行を開始→欠測→再開→停止。ディスクに渡す対象だけを積算',()=>{
 let track={key:null,lastSeen:0,lastFix:0,lastPoint:null,m:0,paths:0,gaps:0,closed:false};
 const base=end-150000;
 const events=[{at:0,lat:42},{at:10000,lat:42.001},{at:110000,lat:42.02},
    {at:120000,lat:42.021},{at:150000,lat:42.022},{at:152000,lat:42.023}];
 for(const e of events){
   const at=base+e.at,p=point(at,{lat:e.lat});
   const d=C.planSample({now:at,point:p,manual:false,automotive:true},track,rules);
   if(d.finish){track.key=null;track.closed=true;}
   if(!d.accept)continue;
   track.key=d.key;track.lastSeen=p.t;
   const segment=C.segment(track.lastPoint,p,track.lastFix);
   if(segment.kind!=='ignore')track.lastFix=p.t;
   if(segment.kind==='start'||segment.kind==='move'||segment.kind==='gap'){
     track.lastPoint=p;track.paths++;track.m+=segment.m;
   }
   if(segment.kind==='gap')track.gaps++;
 }
 assert.equal(track.gaps,1);assert.equal(track.paths,4);
 assert.equal(Math.round(track.m),222);assert.equal(track.closed,true);assert.equal(track.key,null);
 assert.equal(track.lastPoint.t,base+120000);
});
