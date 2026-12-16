/* AIBOUX Drive core. Runs unchanged in iOS JavaScriptCore and in Node. No network. */
(function (root) {
  'use strict';
  const dayMs = 86400000, jst = 32400000;
  const categories = Object.freeze({ business:'業務', commute:'通勤', personal:'私用', pending:'未分類' });
  const monthRE=/^(\d{4})-(0[1-9]|1[0-2])$/;
  function dayKey(time) {
    if (!Number.isFinite(time)) return null;
    const d=new Date(time+jst);
    return Number.isFinite(d.valueOf()) && d.getUTCFullYear()>=1900 && d.getUTCFullYear()<=9999 ? d.toISOString().slice(0,10) : null;
  }
  function shiftMonth(month, move) {
    const m=monthRE.exec(month);
    if(!m || !Number.isInteger(move)) return null;
    const n=Number(m[1])*12+Number(m[2])-1+move, y=Math.floor(n/12);
    if(y<1900||y>9999) return null;
    return String(y).padStart(4,'0')+'-'+String(n-y*12+1).padStart(2,'0');
  }
  function monthBounds(month) {
    const next=shiftMonth(month,1);
    if(!next) return null;
    const first=new Date(month+'-01T00:00:00+09:00').valueOf(), end=new Date(next+'-01T00:00:00+09:00').valueOf();
    if(!Number.isFinite(first)||!Number.isFinite(end)) return null;
    // Display Japanese calendars with Sunday at the left.
    return {first,end,length:Math.round((end-first)/dayMs),weekday:new Date(first+jst).getUTCDay()};
  }
  function calendarDays(month,trips) {
    const bounds=monthBounds(month);
    if(!bounds||!Array.isArray(trips)) return null;
    const {first,end,length,weekday}=bounds;
    const zero=()=>({business:0,commute:0,personal:0,pending:0});
    const days=Array.from({length},(_,j)=>({day:j+1,key:dayKey(first+j*dayMs),meters:0,count:0,pending:0,parts:zero()}));
    for(const item of trips){
      if(!item||!Number.isFinite(item.start)||item.start<first||item.start>=end||
         !Number.isSafeInteger(item.meters)||item.meters<0||item.meters>1e9||
         !Object.hasOwn(categories,item.category)) continue;
      const d=days[Math.floor((item.start-first)/dayMs)];
      d.meters+=item.meters;d.count++;d.parts[item.category]+=item.meters;if(item.category==='pending')d.pending++;
    }
    const weeks=[];
    for(const d of days){
      const index=Math.floor((d.day-1+weekday)/7)+1;
      if(!weeks[index-1]) weeks[index-1]={index,first:d.day,last:d.day,focus:d.day,meters:0,parts:zero()};
      const w=weeks[index-1];
      w.last=d.day;w.meters+=d.meters;
      if(d.count)w.focus=d.day;
      for(const cat of Object.keys(w.parts))w.parts[cat]+=d.parts[cat];
    }
    const meters=days.reduce((n,d)=>n+d.meters,0);
    return {month,weekday,days,weeks,meters};
  }
  function periodLabel(first,last) {
    const a=dayKey(first),b=dayKey(last);
    if(!a||!b||a>b) return '';
    const JP=key=>{const d=key.split('-').map(Number);return d[0]+'年'+d[1]+'月'+d[2]+'日';};
    return JP(a)+'〜'+JP(b);
  }
  // Month is the month containing the closing date. A short month clamps its closing date.
  function closingPeriod(month, setDay=null) {
    const current=monthBounds(month), previous=monthBounds(shiftMonth(month,-1));
    if(!current||!previous||!(setDay===null||(Number.isInteger(setDay)&&setDay>=1&&setDay<=31))) return null;
    const priorClose=setDay===null?previous.length:Math.min(setDay,previous.length);
    const close=setDay===null?current.length:Math.min(setDay,current.length);
    const first=previous.first+priorClose*dayMs, end=current.first+close*dayMs;
    return {month,first,end,last:end-dayMs,close,clamped:setDay!==null&&setDay>current.length};
  }
  function lockRange(period) {
    if (!period) return false;
    const {first,end}=period;
    return Number.isSafeInteger(first)&&Number.isSafeInteger(end)&&first<end&&
      (first+jst)%dayMs===0&&(end+jst)%dayMs===0&&
      end-first<=35*dayMs;
  }
  function lockKey(period) {
    return lockRange(period)?String(period.first)+':'+String(period.end):null;
  }
  function currentLocks(events) {
    const active=new Map();
    for(const event of events){
      const key=lockKey(event?.period);
      if(!key) continue;
      if(event.action==='lock')active.set(key,event.period);
      else if(event.action==='unlock')active.delete(key);
    }
    return Array.from(active.values());
  }
  function covers(period,start) {
    return lockRange(period)&&Number.isFinite(start)&&start>=period.first&&start<period.end;
  }
  function pastClose(now,closingDay=null) {
    const key=dayKey(now);
    if(!key)return null;
    const month=key.slice(0,7),current=closingPeriod(month,closingDay);
    if(!current)return null;
    return current.end<=now?current:closingPeriod(shiftMonth(month,-1),closingDay);
  }
  function assessLock(period,now,trips,events,inProgress=null) {
    const zero={count:0,pending:0};
    if(!lockRange(period)||!Number.isFinite(now))return {...zero,status:'invalid'};
    const active=currentLocks(events);
    const key=lockKey(period), relevant=trips.filter(t=>t&&covers(period,t.start));
    const info={count:relevant.length,pending:relevant.filter(t=>t.category==='pending').length};
    if(active.some(p=>lockKey(p)===key))return {...info,status:'locked'};
    if(period.end>now)return {...info,status:'open'};
    if(active.some(p=>p.first<period.end&&p.end>period.first))return {...info,status:'overlap'};
    if(covers(period,inProgress))return {...info,status:'recording'};
    if(!relevant.length)return {...info,status:'empty'};
    return {...info,status:'ready'};
  }
  function periodStem(prefix,group,first,last) {
    const a=dayKey(first),b=dayKey(last);
    if(!a||!b||a>b) return null;
    return prefix+(monthRE.test(group)?'_'+group:'')+'_'+a.replaceAll('-','')+'-'+b.replaceAll('-','')+'.xlsx';
  }
  function closingPeriodContaining(timestamp, closingDay=null) {
    const key=dayKey(timestamp);
    if(!key)return null;
    const group=key.slice(0,7),period=closingPeriod(group,closingDay);
    if(!period)return null;
    return timestamp<period.end ? period : closingPeriod(shiftMonth(group,1),closingDay);
  }
  function settlementSummary(trips, first, end, rate, rounding) {
    // Use exactly the export's approved rows and per-trip rounding. No rate is not zero yen.
    const summary=report(trips,first,end,rate===null?0:rate,rounding);
    return {count:summary.rows.length,meters:summary.meters,amount:rate===null?null:summary.amount};
  }
  function monthReport(trips,month,rate,rounding,closingDay=null) {
    const b=closingPeriod(month,closingDay);
    if(!b) throw new RangeError('有効な締め月と締め日を選択してください');
    return report(trips,b.first,b.end,rate,rounding);
  }
  function scheduleKey(time, mode, start, end, days) {
    if (!Number.isFinite(time) || mode === 'off') return null;
    if (mode === 'allDay') return 'allDay';
    if (mode !== 'hours' || !Number.isInteger(start) || !Number.isInteger(end)
        || start < 0 || start >= 1440 || end < 0 || end >= 1440 || start === end) return null;
    const shifted = time+jst, day = Math.floor(shifted/dayMs), m = Math.floor((shifted-day*dayMs)/60000);
    let anchor = day;
    if(start < end) { if(m < start || m >= end) return null; }
    else { if(m < end) anchor--; else if(m < start) return null; }
    const weekDay = ((anchor+4)%7+7)%7;
    return (days & (1<<weekDay)) ? 'hours:'+anchor : null;
  }
  // The live iOS collector calls this before a point can be retained.
  // Session identity is the schedule's starting day, not the arrival day.
  function planSample(event, state, rules) {
    const ignore = {finish:false,start:false,accept:false,key:null};
    const canRetain = rules.precise === true && rules.locationAuthorized === true;
    if (!canRetain) return {...ignore,finish:!!state.key};
    const manual = event.manual === true;
    // Schedule settings govern automatic events only. Manual is an explicit separate session.
    const key = manual ? 'manual' : rules.autoReady === true
      ? scheduleKey(event.now, rules.mode, rules.start, rules.end, rules.days) : null;
    const finish = !!state.key && state.key !== key;
    if (!key) return {...ignore,finish};
    const p = event.point;
    if (!valid(p) || p.t > event.now + 4000 || p.t <= event.now - 120000)
      return {...ignore,finish};
    if (!manual && scheduleKey(p.t, rules.mode, rules.start, rules.end, rules.days) !== key)
      return {...ignore,finish};
    if (manual && p.t < (state.manualStart ?? event.now))
      return {...ignore,finish};
    if (!finish && state.key && p.t <= (state.lastSeen ?? 0))
      return {...ignore,finish};
    const start = !state.key || finish;
    if (start && !manual && (event.automotive !== true || !Number.isFinite(p.speed) || p.speed < 2))
      return {...ignore,finish};
    return {finish,start,accept:true,key};
  }
  function yenFor(meters, rateCents, rounding='nearest') {
    if(!Number.isSafeInteger(meters)||meters<0||meters>1e9||
       !Number.isSafeInteger(rateCents)||rateCents<0||rateCents>10000000) throw new RangeError('単価または距離が範囲外です');
    // integer hundredths of yen/km x meters / 100,000; no binary-float boundary errors
    const sum = BigInt(meters)*BigInt(rateCents), den = 100000n;
    const adjust = rounding==='up' ? den-1n : rounding==='down' ? 0n : den/2n;
    return Number((sum+adjust)/den);
  }
  function parseRate(text) {
    const m = /^(\d{1,6})(?:\.(\d{1,2}))?$/.exec(String(text).trim());
    if(!m) return null;
    const cents = Number(m[1])*100+Number((m[2]||'').padEnd(2,'0'));
    return cents <= 10000000 ? cents : null;
  }
  function distance(a,b) {
    const d = Math.PI/180, phi1 = a.lat*d, phi2 = b.lat*d;
    const h = Math.sin((phi2-phi1)/2)**2+Math.cos(phi1)*Math.cos(phi2)*Math.sin((b.lon-a.lon)*d/2)**2;
    return 2*6371008.8*Math.asin(Math.sqrt(Math.min(1,Math.max(0,h))));
  }
  function valid(p) {
    return p && [p.lat,p.lon,p.t,p.acc].every(Number.isFinite) && Math.abs(p.lat)<=90&&Math.abs(p.lon)<=180&&p.acc>=0&&p.acc<=40;
  }
  // A bad point is never used. A plausible point after a gap can seed a new segment but cannot bridge it.
  function segment(a,b,lastFixAt) {
    if (!valid(b)) return {kind:'ignore',m:0};
    if (!valid(a)) return {kind:'start',m:0};
    const secs=(b.t-a.t)/1000;
    if(secs<=0) return {kind:'ignore',m:0};
    const m=distance(a,b);
    const noise=Math.max(7,Math.min(22,(a.acc+b.acc)*0.4));
    if(m<noise || (b.speed>=0 && b.speed<1.2 && m<Math.max(noise,35))) return {kind:'idle',m:0};
    const prior=Number.isFinite(lastFixAt)&&lastFixAt>=a.t&&lastFixAt<b.t ? lastFixAt : a.t;
    const sinceFix=(b.t-prior)/1000;
    if(sinceFix>90) return {kind:'gap',m:0};
    if(m/sinceFix>60) return {kind:'ignore',m:0};
    return {kind:'move',m};
  }
  function report(trips, start, end, rate, rounding) {
    if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start) throw new RangeError('終了日は開始日以降にしてください');
    const eligible=trips.filter(t=>t&&t.category==='business'&&Number.isFinite(t.start)&&t.start>=start&&t.start<end&&Number.isFinite(t.end)&&t.end>=t.start&&Number.isSafeInteger(t.meters)&&t.meters>=0&&t.meters<=1e9)
      .slice().sort((a,b)=>a.start-b.start);
    let meters=0, amount=0;
    const rows=eligible.map(t=>{
      const charge=yenFor(t.meters,rate,rounding);
      meters+=t.meters; amount+=charge;
      return {start:t.start,end:t.end,meters:t.meters,amount:charge,car:t.car||'',purpose:t.purpose||'',limited:!!t.limited,origin:String(t.origin||'').slice(0,100),destination:String(t.destination||'').slice(0,100)};
    });
    return {rows,meters,amount,rate,rounding,period:periodLabel(start,end-1)};
  }
  function xml(s) {
    return Array.from(String(s)).filter(c=>{
      const i=c.codePointAt(0);
      return i===9||i===10||i===13||(i>=32&&i<=0xd7ff)||(i>=0xe000&&i<=0xfffd)||i>=0x10000;
    }).join('').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
  }
  function utf8(s) {
    const out=[];
    for(const c of s) {
      const i=c.codePointAt(0);
      if(i<128) out.push(i);
      else if(i<2048) out.push(192|(i>>6),128|(i&63));
      else if(i<65536) out.push(224|(i>>12),128|((i>>6)&63),128|(i&63));
      else out.push(240|(i>>18),128|((i>>12)&63),128|((i>>6)&63),128|(i&63));
    }
    return Uint8Array.from(out);
  }
  const crcTable=Uint32Array.from({length:256},(_,i)=>{for(let j=0;j<8;j++) i=(i>>>1)^((i&1)?0xedb88320:0);return i>>>0;});
  function crc(bytes){let n=0xffffffff; for(const b of bytes)n=(n>>>8)^crcTable[(n^b)&255]; return (n^0xffffffff)>>>0;}
  function zip(files){
    const a=[],c=[];
    const le=(arr,n,len)=>{for(let i=0;i<len;i++)arr.push((n>>>(i*8))&255);};
    function parts(arr,fields){for(const [n,len] of fields)le(arr,n,len);}
    function add(arr,bytes){for(const v of bytes)arr.push(v);}
    let n=0;
    for(const [name,content] of Object.entries(files)){
      const f=utf8(name),d=utf8(content), v=crc(d), o=a.length, h=[[20,2],[2048,2],[0,2],[0,2],[33,2],[v,4],[d.length,4],[d.length,4],[f.length,2],[0,2]];
      parts(a,[[0x04034b50,4],...h]);add(a,f);add(a,d);
      parts(c,[[0x02014b50,4],[20,2],...h,[0,2],[0,2],[0,2],[0,4],[o,4]]);add(c,f);n++;
    }
    const o=a.length;add(a,c);parts(a,[[0x06054b50,4],[0,2],[0,2],[n,2],[n,2],[c.length,4],[o,4],[0,2]]);
    return Uint8Array.from(a);
  }
  const header = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const sheetNS='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const relNS='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const packageRelNS='http://schemas.openxmlformats.org/package/2006/relationships';
  const excelDate = ms => (ms+jst)/dayMs+25569;
  function workbook(rep){
    if(rep.rows.length===0) throw new RangeError('選択した期間に業務走行がありません');
    if(rep.rows.length>10000) throw new RangeError('期間を分けて出力してください（1万件まで）');
    const h=['出発日時（JST）','到着日時（JST）','走行距離（km）','単価（円/km）','精算額（円）','車両','訪問先・用件','距離の確認','出発地','到着地'];
    const row=(n,values,styles=[])=>'<row r="'+n+'">'+values.map((v,i)=>{
      const s=styles[i]?' s="'+styles[i]+'"':'', addr=String.fromCharCode(65+i)+n;
      const isNum=typeof v==='number'&&Number.isFinite(v);
      return '<c r="'+addr+'"'+s+(isNum?'><v>'+v+'</v>':' t="inlineStr"><is><t xml:space="preserve">'+xml(v)+'</t></is>')+'</c>';
    }).join('')+'</row>';
    const last=rep.rows.length+3;
    const title=rep.period?'対象期間（日本時間） '+rep.period+' ｜ 出発日で集計':'対象期間：未設定';
    const rows=row(1,[title],[1])+row(2,h,[1,1,1,1,1,1,1,1,1,1])+rep.rows.map((t,i)=>row(i+3,
      [excelDate(t.start),excelDate(t.end),Number((t.meters/1000).toFixed(3)),rep.rate/100,t.amount,t.car,t.purpose,t.limited?'GPS欠測あり':'',t.origin,t.destination],
      [2,2,3,4,5])).join('')+row(last,['合計','',Number((rep.meters/1000).toFixed(3)),'',rep.amount], [1,0,3,0,5]);
    const worksheet='<worksheet xmlns="'+sheetNS+'"><dimension ref="A1:J'+last+'"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="2" topLeftCell="A3" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="2" width="23" customWidth="1"/><col min="3" max="6" width="17" customWidth="1"/><col min="7" max="7" width="38" customWidth="1"/><col min="8" max="8" width="18" customWidth="1"/><col min="9" max="10" width="24" customWidth="1"/></cols><sheetData>'+rows+'</sheetData><autoFilter ref="A2:J'+(last-1)+'"/><mergeCells count="1"><mergeCell ref="A1:J1"/></mergeCells></worksheet>';
    const xf=(fmt,font=0,fill=0)=>'<xf numFmtId="'+fmt+'" fontId="'+font+'" fillId="'+fill+'" borderId="0" xfId="0" applyNumberFormat="1"/>';
    const styles='<styleSheet xmlns="'+sheetNS+'"><numFmts count="4"><numFmt numFmtId="164" formatCode="yyyy/mm/dd hh:mm"/><numFmt numFmtId="165" formatCode="0.000"/><numFmt numFmtId="166" formatCode="0.00"/><numFmt numFmtId="167" formatCode="#,##0"/></numFmts><fonts count="2"><font><name val="Calibri"/><sz val="11"/></font><font><b/><color rgb="FFFFFFFF"/><name val="Calibri"/><sz val="11"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF123A3C"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="6">'+xf(0)+xf(0,1,2)+xf(164)+xf(165)+xf(166)+xf(167)+'</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
    return zip({
      '[Content_Types].xml':header+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',
      '_rels/.rels':header+'<Relationships xmlns="'+packageRelNS+'"><Relationship Id="rId1" Type="'+relNS+'/officeDocument" Target="xl/workbook.xml"/></Relationships>',
      'xl/workbook.xml':header+'<workbook xmlns="'+sheetNS+'" xmlns:r="'+relNS+'"><sheets><sheet name="走行精算" sheetId="1" r:id="rId1"/></sheets></workbook>',
      'xl/_rels/workbook.xml.rels':header+'<Relationships xmlns="'+packageRelNS+'"><Relationship Id="rId1" Type="'+relNS+'/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="'+relNS+'/styles" Target="styles.xml"/></Relationships>',
      'xl/worksheets/sheet1.xml':header+worksheet,'xl/styles.xml':header+styles
    });
  }
  function bytesBase64(bytes){
    const chars='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';let s='';
    for(let i=0;i<bytes.length;i+=3){
      const a=bytes[i], b=bytes[i+1]||0, c=bytes[i+2]||0;
      s+=chars[a>>2]+chars[((a&3)<<4)|(b>>4)]+(i+1<bytes.length?chars[((b&15)<<2)|(c>>6)]:'=')+(i+2<bytes.length?chars[c&63]:'=');
    }
    return s;
  }
  root.DriveCore={categories,dayKey,shiftMonth,monthBounds,calendarDays,periodLabel,closingPeriod,lockKey,currentLocks,covers,pastClose,assessLock,periodStem,monthReport,closingPeriodContaining,settlementSummary,scheduleKey,planSample,yenFor,parseRate,valid,segment,report,workbook,
    workbookBase64:(trips,start,end,rate,rounding)=>bytesBase64(workbook(report(trips,start,end,rate,rounding)))};
  if(typeof module==='object'&&module.exports)module.exports=root.DriveCore;
})(typeof globalThis==='object'?globalThis:this);
