// Real headless browser: 3 responsive layouts and confirmed .xlsx downloads.
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {test}=require('node:test');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');

test('calendar, daily routes, editing, month navigation, monthly Excel, share fallback', {timeout:40000}, async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM||undefined,args:['--disable-background-networking','--disable-dev-shm-usage']});
 try {
  const frames=[320,390,1100];
  console.log("Chromium "+browser.version()+"; widths "+frames.join(", ")+" CSS px");
  for(const width of frames){
   const page=await browser.newPage({viewport:{width,height:950},acceptDownloads:true});
   page.setDefaultTimeout(8500);
   const requests=[],errs=[];
   await page.route(/^https?:/,route=>{requests.push(route.request().url());return route.abort();});
   page.on('pageerror',err=>errs.push(err.message));
   await page.clock.setFixedTime(new Date('2026-12-15T10:00:00+09:00'));
   await page.addInitScript(()=>{localStorage.setItem('aiboux-drive-preview-rate-v1','25.55');});
  await page.goto(pathToFileURL(path.join(__dirname,'../ブラウザ試作.html')).href);
   assert.equal(await page.locator('#cal .day').count(),31);
   assert.equal(await page.locator('.row').count(),3);
   assert.equal(await page.locator('#dayKm').innerText(),'42.30 km');
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth > innerWidth),false);
   assert.equal(await page.getByRole('tab',{name:'走行'}).getAttribute('aria-selected'),'true');
   await page.getByRole('tab',{name:'走行'}).press('ArrowRight'); await page.getByRole('tab',{name:'精算'}).press('ArrowLeft');
   const day14=page.getByRole('button',{name:/^2026年12月14日/});
   await day14.click();
   assert.equal(await day14.getAttribute('aria-pressed'),'true');
   assert.equal(await page.locator('#dayKm').innerText(),'12.55 km');
   assert.ok(await page.getByRole('button',{name:/事務所.+取引先A/}).isVisible());
   await day14.press('ArrowRight');
   assert.equal(await page.locator('#dayKm').innerText(),'42.30 km');
   await page.getByRole('button',{name:'次の月',exact:true}).click();
   assert.equal(await page.locator('#homeMonth').innerText(),'2027年1月');
   assert.ok(await page.getByText('この日の走行はありません').isVisible());
   await page.getByRole('tab',{name:'精算'}).click();
   assert.equal(await page.locator('#reportMonth').innerText(),'2026年12月');
   await page.getByRole('button',{name:'精算の翌月'}).click();
   assert.ok(await page.getByText('この期間に業務走行はありません。').isVisible());
   assert.ok(await page.getByRole('button',{name:'共有・メール'}).isDisabled());
   await page.getByRole('button',{name:'精算の前月'}).click();
   assert.equal(await page.locator('#reportMonth').innerText(),'2026年12月');
   await page.getByRole('tab',{name:'走行'}).click();
   assert.equal(await page.locator('#homeMonth').innerText(),'2027年1月');
   await page.getByRole('button',{name:'今日へ'}).click();
   await page.getByRole('button',{name:'未分類 1件'}).click();
   assert.equal(await page.locator('.row').count(),1);
   await page.locator('.row').click();
   assert.ok(await page.getByRole('dialog').isVisible());
   assert.equal(await page.getByLabel('出発地（任意）').inputValue(),'');
   await page.getByLabel('分類',{exact:true}).selectOption('business');
   await page.getByLabel('出発地（任意）').fill('見本： 工場');
   await page.getByLabel('到着地（任意）').fill('見本：倉庫');
   await page.getByLabel('訪問先・用件').fill('業務確認用');
   await page.getByRole('button',{name:'変更を保存'}).click();
   assert.ok(await page.getByText('この日に未分類の走行はありません').isVisible());
   await page.getByRole('button',{name:'すべて表示'}).click();
   assert.ok(await page.getByRole('button',{name:/工場.+倉庫/}).isVisible());
   if(width<=390)assert.equal(await page.locator('.route').first().evaluate(el=>getComputedStyle(el).whiteSpace),'normal');
   if(process.env.SCREEN_DIR)await page.screenshot({path:path.join(process.env.SCREEN_DIR,'aiboux-calendar-'+width+'.png')});
   await page.getByRole('tab',{name:'設定'}).click();
   await page.getByLabel('記録モード').selectOption('hours');
   assert.ok(await page.getByText('サンプルの月曜10:00は 記録対象です。').isVisible());
   await page.getByLabel('終了',{exact:true}).fill('09:30');
   assert.ok(await page.getByText('サンプルの月曜10:00は 記録対象外です。').isVisible());
   await page.getByLabel('走行単価（円/km）').fill('三十');
   assert.ok(await page.getByText('単価は半角数字・小数2桁までです。').isVisible());
   await page.getByRole('tab',{name:'精算'}).click();
   assert.equal(await page.getByRole('button',{name:'Excelを保存'}).isDisabled(),true);
   await page.getByRole('tab',{name:'設定'}).click();
   await page.getByLabel('走行単価（円/km）').fill('30');
   await page.getByRole('tab',{name:'精算'}).click();
   assert.equal(await page.locator('#count').innerText(),'業務 3件');
   assert.equal(await page.locator('#amount').innerText(),'1,052 円');
   await page.getByLabel('集計方法').selectOption('custom');
   await page.getByLabel('終了日',{exact:true}).fill('2026-11-30');
   assert.ok(await page.getByText('対象期間を見直してください。').isVisible());
   assert.equal(await page.getByRole('button',{name:'Excelを保存'}).isDisabled(),true);
   await page.getByLabel('終了日',{exact:true}).fill('2026-12-31');
   assert.equal(await page.locator('#amount').innerText(),'1,052 円');
   await page.getByLabel('集計方法').selectOption('month');
   const wait=page.waitForEvent('download');
   await page.getByRole('button',{name:'Excelを保存'}).click();
   const file=await wait; assert.equal(file.suggestedFilename(),'Aiboux_Drive_2026-12_20261201-20261231.xlsx'); assert.equal(await file.failure(),null);
   if(width===390&&process.env.TEST_XLSX)await file.saveAs(process.env.TEST_XLSX);
   const shareWait=page.waitForEvent('download');
   await page.getByRole('button',{name:'共有・メール'}).click();
   const share=await shareWait; assert.equal(share.suggestedFilename(),'Aiboux_Drive_2026-12_20261201-20261231.xlsx');
   assert.ok(await page.getByText('Excelを保存しました。メールを作成し、このファイルを添付してください。').isVisible());
   if(width===390&&process.env.SHARE_XLSX)await share.saveAs(process.env.SHARE_XLSX);
   if(width===390){
    await page.evaluate(()=>{
      Object.defineProperty(navigator,'canShare',{configurable:true,value:({files})=>files.length===1});
      Object.defineProperty(navigator,'share',{configurable:true,value:async({files})=>{
       window.qaShare=[files[0].name,files[0].type,files[0].size];
      }});
    });
    await page.getByRole('button',{name:'共有・メール'}).click();
    assert.ok(await page.getByText('共有画面にExcelを渡しました。メールの送信は共有先で操作します。').isVisible());
    const packet=await page.evaluate(()=>window.qaShare);
    assert.equal(packet[0],'Aiboux_Drive_2026-12_20261201-20261231.xlsx');assert.match(packet[1],/spreadsheetml/);assert.ok(packet[2]>1000);
   }
   if(process.env.SCREEN_DIR)await page.screenshot({path:path.join(process.env.SCREEN_DIR,'aiboux-monthly-'+width+'.png')});
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth > innerWidth),false);
   assert.deepEqual(errs,[]);assert.deepEqual(requests,[]);
   console.log(width+'px: 日別・始終点修正・空月・範囲入力・Excel・メール用保存を確認');
   await page.close();
  }
 } finally { await browser.close(); }
});

test('actual browser: closing day selection, one business trip in exported period', {timeout:18000}, async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM||undefined,args:['--disable-background-networking','--disable-dev-shm-usage']});
 try {
  const page=await browser.newPage({viewport:{width:390,height:880},acceptDownloads:true,timezoneId:'America/New_York'});
  page.setDefaultTimeout(6500);
  await page.clock.setFixedTime(new Date('2026-12-15T10:00:00+09:00'));
  await page.addInitScript(()=>{localStorage.setItem('aiboux-drive-preview-rate-v1','25.55');});
  await page.goto(pathToFileURL(path.join(__dirname,'../ブラウザ試作.html')).href);
  await page.getByRole('tab',{name:'設定'}).click();
  assert.equal(await page.getByLabel('締め日',{exact:true}).inputValue(),'0');
  await page.getByLabel('締め日',{exact:true}).selectOption('25');
  await page.getByRole('tab',{name:'精算'}).click();
  assert.match(await page.locator('#reportDates').innerText(),/2026年11月26日〜2026年12月25日/);
  await page.getByRole('button',{name:'精算の翌月'}).click();
  assert.match(await page.locator('#reportDates').innerText(),/2026年12月26日〜2027年1月25日/);
  assert.ok(await page.getByText('この期間に業務走行はありません。').isVisible());
  await page.getByRole('button',{name:'精算の前月'}).click();
  await page.getByRole('tab',{name:'設定'}).click();
  await page.getByLabel('締め日',{exact:true}).selectOption('14');
  await page.getByRole('tab',{name:'精算'}).click();
  assert.match(await page.locator('#reportDates').innerText(),/2026年11月15日〜2026年12月14日/);
  assert.equal(await page.locator('#count').innerText(),'業務 1件');
  assert.equal(await page.locator('#amount').innerText(),'321 円');
  const d=page.waitForEvent('download');
  await page.getByRole('button',{name:'Excelを保存'}).click();
  const file=await d;
  assert.equal(file.suggestedFilename(),'Aiboux_Drive_2026-12_20261115-20261214.xlsx');
  if(process.env.CLOSE_XLSX)await file.saveAs(process.env.CLOSE_XLSX);
  await page.getByRole('tab',{name:'走行'}).click();
  assert.equal(await page.locator('#dayKm').innerText(),'42.30 km');
  await page.getByRole('tab',{name:'設定'}).click();
  await page.getByLabel('締め日',{exact:true}).selectOption('30');
  await page.getByRole('tab',{name:'精算'}).click();
  await page.getByRole('button',{name:'精算の翌月'}).click();
  await page.getByRole('button',{name:'精算の翌月'}).click();
  assert.match(await page.locator('#reportDates').innerText(),/2027年1月31日〜2027年2月28日/);
  assert.match(await page.locator('#closingNote').innerText(),/今月は月末の28日/);
  assert.ok(await page.getByRole('button',{name:'Excelを保存'}).isDisabled());
  console.log("米東部設定の実ブラウザ：25日→年越し／14日→1件／30日→2月末");
  await page.close();
 } finally { await browser.close(); }
});

test('real browser follows light/dark OS, supports user override, and links chart to daily values', {timeout:20000}, async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM||undefined,args:['--disable-background-networking','--disable-dev-shm-usage']});
 try{
  const page=await browser.newPage({viewport:{width:390,height:950},colorScheme:'dark'});
  page.setDefaultTimeout(6500);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.clock.setFixedTime(new Date('2026-12-15T10:00:00+09:00'));
  await page.addInitScript(()=>{localStorage.setItem('aiboux-drive-preview-rate-v1','25.55');});
  await page.goto(pathToFileURL(path.join(__dirname,'../ブラウザ試作.html')).href);
  const bg=()=>page.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--bg').trim().toLowerCase());
  assert.equal(await bg(),'#101b30');
  assert.equal(await page.locator('#metricValue').innerText(),'42.30');
  assert.equal(await page.locator('#monthKm').innerText(),'124.35 km');
  assert.equal(await page.getByRole('button',{name:/^3週、/}).getAttribute('aria-pressed'),'true');
  await page.getByRole('button',{name:/^2週、/}).click();
  assert.equal(await page.locator('#metricLabel').innerText(),'12月10日の走行距離');
  assert.equal(await page.locator('#metricValue').innerText(),'5.20');
  assert.equal(await page.locator('#dayKm').innerText(),'5.20 km');
  assert.match(await page.locator('#bandLegend').innerText(),/通勤 5.20 km/);
  assert.equal(await page.getByRole('button',{name:/^2026年12月10日/}).getAttribute('aria-pressed'),'true');
  await page.getByRole('button',{name:/^2026年12月14日/}).click();
  assert.equal(await page.locator('#metricValue').innerText(),'12.55');
  assert.equal(await page.getByRole('button',{name:/^3週、/}).getAttribute('aria-pressed'),'true');
  await page.getByRole('tab',{name:'設定'}).click();
  await page.getByLabel('外観').selectOption('light');
  assert.equal(await bg(),'#f2f7ff');
  await page.emulateMedia({colorScheme:'light'});
  await page.getByLabel('外観').selectOption('dark');
  assert.equal(await bg(),'#101b30');
  await page.getByLabel('外観').selectOption('system');
  assert.equal(await bg(),'#f2f7ff');
  await page.getByRole('tab',{name:'走行'}).click();
  assert.equal(await page.locator('#metricValue').innerText(),'12.55');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth > innerWidth),false);
  assert.deepEqual(errors,[]);
  console.log('明暗のOS追従、手動上書き、グラフ⇄カレンダー、区分別距離、横はみ出しなし');
  await page.close();
 }finally{await browser.close();}
});

test('system font, four-band gradient in light and dark, reduced motion, and icon', {timeout:18000}, async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM||undefined,args:['--disable-background-networking','--disable-dev-shm-usage']});
 try {
  const page=await browser.newPage({viewport:{width:390,height:890},colorScheme:'light',reducedMotion:'reduce'});
  page.setDefaultTimeout(6500);
  await page.clock.setFixedTime(new Date('2026-12-15T10:00:00+09:00'));
  await page.addInitScript(()=>{localStorage.setItem('aiboux-drive-preview-rate-v1','25.55');});
  await page.goto(pathToFileURL(path.join(__dirname,'../ブラウザ試作.html')).href);
  function style(){
   const metric=document.getElementById('metricValue'), legend=document.getElementById('breakdownTitle');
   const segments=[...document.querySelectorAll('#weekSet .segment')];
   const band=Object.fromEntries(['business','personal','commute','pending'].map(k=>[k,getComputedStyle(segments.find(s=>s.classList.contains(k))).backgroundImage]));
   const bg=getComputedStyle(document.querySelector('.dashboard')).backgroundColor;
   const fg=getComputedStyle(legend).color;
   const rgb=s=>s.match(/[0-9.]+/g).slice(0,3).map(Number);
   const srgb=n=>n/255<=.04045?n/255/12.92:((n/255+.055)/1.055)**2.4;
   const luminance=s=>{const x=rgb(s).map(srgb);return .2126*x[0]+.7152*x[1]+.0722*x[2];};
   const ratio=(Math.max(luminance(bg),luminance(fg))+.05)/(Math.min(luminance(bg),luminance(fg))+.05);
   return {band,ratio,font:getComputedStyle(metric).fontFamily,number:getComputedStyle(metric).fontVariantNumeric,
           motion:getComputedStyle(document.querySelector('.week .stack')).transitionDuration,
           mark:!!document.querySelector('.logo svg #road-d')};
  }
  const light=await page.evaluate(style);
  assert.match(light.font,/^system-ui/); assert.match(light.number,/tabular-nums/);
  assert.equal(light.motion,'0s'); assert.ok(light.mark);
  assert.ok(light.ratio>=4.5);
  assert.ok(Object.values(light.band).every(s=>s.startsWith('linear-gradient')));assert.equal(new Set(Object.values(light.band)).size,4);
  assert.match(await page.locator('#breakdownTitle').innerText(),/12月15日の内訳/);
  await page.emulateMedia({colorScheme:'dark',reducedMotion:'reduce'});
  const dark=await page.evaluate(style);
  assert.ok(dark.ratio>=4.5); assert.equal(dark.motion,'0s');
  for(const band of Object.keys(light.band))assert.notEqual(light.band[band],dark.band[band]);
  await page.getByRole('button',{name:/^2週、/}).click();
  assert.equal(await page.locator('#metricValue').innerText(),'5.20');
  assert.equal(await page.locator('#breakdownTitle').innerText(),'12月10日の内訳');
  assert.match(await page.locator('#bandLegend').innerText(),/通勤 5.20 km/);
  console.log('OS標準書体、等幅数字、4区分の明暗グラデーション、読みやすさ、動きの軽減、独自アイコン、数値連動');
 } finally { await browser.close(); }
});

test('period lock in real browser: opt-in reminder, no silent lock, edit/delete guards, export and undo history', {timeout:25000}, async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM||undefined,args:['--disable-background-networking','--disable-dev-shm-usage']});
 try {
  const page=await browser.newPage({viewport:{width:390,height:920},acceptDownloads:true,colorScheme:'light'});
  page.setDefaultTimeout(6500);
  await page.clock.setFixedTime(new Date('2026-12-15T10:00:00+09:00'));
  await page.addInitScript(()=>{localStorage.setItem('aiboux-drive-preview-rate-v1','25.55');});
  await page.goto(pathToFileURL(path.join(__dirname,'../ブラウザ試作.html')).href);
  await page.getByRole('tab',{name:'設定'}).click();
  const toggle=page.getByLabel('締め日後にロックを案内');
  assert.equal(await toggle.isChecked(),false);
  await page.getByLabel('締め日',{exact:true}).selectOption('15');await toggle.check();
  await page.getByRole('button',{name:'締め日後の画面を試す'}).click();
  assert.ok(await page.getByRole('dialog',{name:'記録をロックしますか？'}).isVisible());
  assert.match(await page.locator('#lockDialogWarning').innerText(),/未分類.*件はExcelに入りません/);
  await page.getByRole('dialog').getByRole('button',{name:'キャンセル'}).click();
  await page.getByRole('button',{name:'締め日後の画面を試す'}).click();
  assert.ok(await page.getByText('この期間の案内は表示済みです。必要なら精算画面からロックできます。').isVisible());
  await page.getByLabel('締め日',{exact:true}).selectOption('14');
  await page.getByRole('button',{name:'締め日後の画面を試す'}).click();
  await page.getByRole('dialog').getByRole('button',{name:'キャンセル'}).click();
  await page.getByLabel('締め日',{exact:true}).selectOption('15');
  await page.getByRole('button',{name:'締め日後の画面を試す'}).click();
  assert.ok(await page.getByText('この期間の案内は表示済みです。必要なら精算画面からロックできます。').isVisible());
  await page.getByRole('tab',{name:'精算'}).click();
  assert.ok(await page.getByRole('button',{name:'この期間をロック'}).isVisible());
  await page.getByRole('button',{name:'この期間をロック'}).click();
  await page.getByRole('button',{name:'記録をロックする'}).click();
  assert.match(await page.locator('#lockState').innerText(),/ロック済み/);
  await page.getByRole('tab',{name:'走行'}).click();
  await page.getByRole('button',{name:/^2026年12月14日/}).click();
  await page.getByRole('button',{name:/事務所.+取引先A.*ロック中/}).click();
  assert.ok(await page.getByText('この走行はロック中です。閲覧はできますが編集・削除できません。').isVisible());
  assert.ok(await page.getByLabel('出発地（任意）').isDisabled());
  assert.ok(await page.getByRole('button',{name:'変更を保存'}).isDisabled());
  assert.ok(await page.getByRole('button',{name:'削除',exact:true}).isDisabled());
  await page.getByRole('dialog').getByRole('button',{name:'キャンセル'}).click();
  await page.getByRole('tab',{name:'精算'}).click();
  const wait=page.waitForEvent('download');
  await page.getByRole('button',{name:'Excelを保存'}).click();
  const d=await wait;assert.equal(d.suggestedFilename(),'Aiboux_Drive_2026-12_20261116-20261215.xlsx');
  if(process.env.LOCK_XLSX)await d.saveAs(process.env.LOCK_XLSX);
  await page.getByRole('button',{name:'ロックを解除',exact:true}).click();
  await page.getByRole('dialog').getByRole('button',{name:'キャンセル'}).click();
  assert.match(await page.locator('#lockState').innerText(),/ロック済み/);
  await page.getByRole('button',{name:'ロックを解除',exact:true}).click();
  await page.getByRole('button',{name:'ロックを解除する'}).click();
  assert.ok(await page.getByRole('button',{name:'この期間をロック'}).isVisible());
  await page.getByRole('tab',{name:'走行'}).click();
  await page.getByRole('button',{name:/事務所.+取引先A/}).click();
  assert.ok(await page.getByLabel('出発地（任意）').isEnabled());
  assert.ok(await page.getByRole('button',{name:'変更を保存'}).isEnabled());
  await page.getByRole('dialog').getByRole('button',{name:'キャンセル'}).click();
  await page.getByRole('tab',{name:'設定'}).click();
  assert.match(await page.locator('#lockHistory').innerText(),/ロック/);
  assert.match(await page.locator('#lockHistory').innerText(),/解除/);
  console.log('ロック案内の初期OFF・初回のみ・キャンセル・確認後ロック・編集削除の禁止・Excel可・解除確認と履歴');
 } finally { await browser.close(); }
});
