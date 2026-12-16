const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url'),{test}=require('node:test');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const file=pathToFileURL(path.join(__dirname,'../ブラウザ試作.html')).href;
const out=process.env.ACCEPTANCE_SCREEN_DIR;

function snap(page,name){if(!out)return;fs.mkdirSync(out,{recursive:true});return page.screenshot({path:path.join(out,name+'.png'),animations:'disabled'});}
async function launch(){return chromium.launch({headless:true,executablePath:process.env.CHROMIUM||undefined,args:['--disable-background-networking','--disable-dev-shm-usage']});}
async function observe(page){
 const errors=[],warnings=[],external=[],failed=[];
 await page.route(/^https?:/,route=>{external.push(route.request().url());return route.abort();});
 page.on('pageerror',e=>errors.push(e.message));
 page.on('console',m=>{if(m.type()==='error')errors.push(m.text());else if(m.type()==='warning')warnings.push(m.text());});
 page.on('requestfailed',q=>failed.push(q.failure()?.errorText||q.url()));
 return ()=>{ assert.deepEqual(errors,[],'page and console errors');assert.deepEqual(warnings,[],'console warnings');assert.deepEqual(external,[],'unexpected network');assert.deepEqual(failed,[],'failed page resources'); };
}
async function txt(page,id,v){assert.equal(await page.locator(id).innerText(),v,id);}
async function fit(page,scope,id){
 const size=await page.evaluate((s)=> {
  const element=document.querySelector(s),r=element.getBoundingClientRect();
  return {inner:innerWidth,root:document.documentElement.scrollWidth,local:element.scrollWidth,target:r.width,left:r.left,right:r.right};
 },scope);
 assert.ok(size.root<=size.inner && size.right<=size.inner+1 && size.left>=-1 && size.local<=size.target+2, id+' '+JSON.stringify(size));
}
function byDay(page,day){return page.getByRole('button',{name:new RegExp('^2026年12月'+day+'日、')});}
const money=name=>name+' 円';

test('タッチ操作の通し：オフライン初回、単価保存、カレンダーと精算、住所・ロック、Excel、解除', {timeout:28000}, async()=>{
 const browser=await launch();
 try {
  const context=await browser.newContext({viewport:{width:390,height:940},deviceScaleFactor:2,isMobile:true,hasTouch:true,locale:'ja-JP',timezoneId:'America/Los_Angeles',colorScheme:'dark',reducedMotion:'reduce',offline:true,acceptDownloads:true});
  const page=await context.newPage();page.setDefaultTimeout(6000);
  const clean=await observe(page);
  await page.addInitScript(()=>{window.__tapTotal=0;addEventListener('touchend',()=>window.__tapTotal++,{passive:true});});
  await page.clock.setFixedTime(new Date('2026-12-15T00:00:00.000+09:00'));await page.goto(file);
  assert.equal(await page.evaluate(()=>navigator.onLine),false);
  assert.ok(await page.evaluate(()=>navigator.maxTouchPoints>=1));
  await txt(page,'#dailyAmount','単価未設定');
  await page.getByRole('button',{name:'あとで',exact:true}).tap();
  assert.equal(await page.locator('#rateIntro').isVisible(),false);
  await page.getByRole('button',{name:'単価を設定',exact:true}).tap();
  const rateDialog=page.getByRole('dialog',{name:'1kmあたり何円？'});
  const rate=rateDialog.getByRole('textbox',{name:'1kmあたりの単価（円）'});
  for(const invalid of ['-20','1e3','20.123','２０']){
    await rate.fill(invalid);
    assert.ok(await rateDialog.getByRole('button',{name:'単価を保存'}).isDisabled(),invalid);
  }
  await rate.fill('20.00');
  await rateDialog.getByRole('button',{name:'単価を保存'}).tap();
  assert.equal(await rateDialog.isVisible(),false);
  assert.ok(await page.evaluate(()=>window.__tapTotal>=3));
  await page.reload();
  await txt(page,'#metricValue','42.30');
  await txt(page,'#dailyBusiness','業務 15.30 km');
  await txt(page,'#dailyAmount',money(306));
  await txt(page,'#monthlyAmount',money(557));
  assert.equal(await byDay(page,15).getAttribute('aria-current'),'date');
  assert.equal(await byDay(page,15).getAttribute('aria-pressed'),'true');
  await page.emulateMedia({colorScheme:'light',reducedMotion:'reduce'});
  await snap(page,'01_タッチで確認_日別と精算');
  await page.emulateMedia({colorScheme:'dark',reducedMotion:'reduce'});
  await byDay(page,16).tap();await txt(page,'#dailyAmount',money(0));
  await txt(page,'#metricValue','0.00');
  assert.equal(await byDay(page,15).getAttribute('aria-pressed'),'false');
  await page.getByRole('button',{name:'今日へ'}).tap();await txt(page,'#dailyAmount',money(306));

  // Set the company's closing date, then prove Report's month controls don't move the Home calendar.
  await page.getByRole('tab',{name:'設定'}).tap();
  await page.getByLabel('締め日',{exact:true}).selectOption('15');
  await page.getByRole('tab',{name:'精算'}).tap();
  await page.getByRole('button',{name:'精算の翌月'}).tap();
  await txt(page,'#reportMonth','2027年1月');
  await page.getByRole('tab',{name:'走行'}).tap();
  await txt(page,'#homeMonth','2026年12月');
  await byDay(page,14).tap();await txt(page,'#dailyAmount',money(251));
  await page.getByRole('button',{name:/事務所.+取引先A/}).tap();

  const editor=page.getByRole('dialog',{name:'走行の詳細'});
  const label='架空：北のひかり配送センター　東棟２階受付・資材置場口';
  const addr='見本府見本市日の出町二丁目３４番地５　北のひかり配送センター';
  await editor.getByRole('textbox',{name:'到着地（任意）'}).fill(label);
  await editor.getByRole('textbox',{name:'到着の住所（端末内のみ）'}).fill(addr);
  await editor.getByRole('button',{name:'変更を保存'}).tap();
  await txt(page,'#dayKm','12.55 km');
  assert.ok(await page.getByText(label,{exact:true}).isVisible());
  assert.ok(await page.getByText(addr,{exact:true}).isVisible());
  await fit(page,'.trip-row','long Japanese places at mobile width');

  await page.getByRole('tab',{name:'精算'}).tap();
  await txt(page,'#reportMonth','2027年1月');
  await page.getByRole('button',{name:'精算の前月'}).tap();
  await txt(page,'#count','業務 2件');
  await txt(page,'#reportDates','2026年11月16日〜2026年12月15日・出発日で集計');
  await page.getByRole('button',{name:'この期間をロック'}).tap();
  const lock=page.getByRole('dialog',{name:'記録をロックしますか？'});
  assert.match(await lock.locator('#lockDialogWarning').innerText(),/未分類/);
  await lock.getByRole('button',{name:'記録をロックする'}).tap();
  await txt(page,'#lockState','ロック済み。閲覧とExcel出力は引き続きできます。');
  await txt(page,'#amount',money(557));
  await snap(page,'02_タッチで確認_締めロックとExcel');

  await page.getByRole('tab',{name:'走行'}).tap();
  await page.getByRole('button',{name:/北のひかり配送センター.*ロック中/}).tap();
  assert.ok(await editor.getByRole('textbox',{name:'到着の住所（端末内のみ）'}).isDisabled());
  assert.ok(await editor.getByRole('button',{name:'削除',exact:true}).isDisabled());
  assert.equal(await editor.getByRole('textbox',{name:'到着の住所（端末内のみ）'}).inputValue(),addr);
  await editor.getByRole('button',{name:'キャンセル'}).tap();
  await page.getByRole('tab',{name:'精算'}).tap();
  const wait=page.waitForEvent('download');
  await page.getByRole('button',{name:'Excelを保存'}).tap();
  const excel=await wait;
  assert.equal(excel.suggestedFilename(),'Aiboux_Drive_2026-12_20261116-20261215.xlsx');
  assert.equal(await excel.failure(),null);
  if(process.env.ACCEPTANCE_XLSX)await excel.saveAs(process.env.ACCEPTANCE_XLSX);
  await page.getByRole('button',{name:'ロックを解除',exact:true}).tap();
  await page.getByRole('dialog',{name:'ロックを解除しますか？'}).getByRole('button',{name:'ロックを解除する'}).tap();
  await page.getByRole('tab',{name:'走行'}).tap();
  await page.getByRole('button',{name:/北のひかり配送センター/}).tap();
  assert.ok(await editor.getByRole('button',{name:'変更を保存'}).isEnabled());
  await editor.getByRole('button',{name:'キャンセル'}).tap();
  await page.getByRole('tab',{name:'設定'}).tap();
  assert.match(await page.locator('#lockHistory').innerText(),/解除[\s\S]*ロック/);
  assert.ok(await page.evaluate(()=>window.__tapTotal>=15));
  clean();
 }finally{await browser.close();}
});

test('キーボードで閉じる・移動・入力：日付の範囲移動と編集後のフォーカス', {timeout:19000}, async()=>{
 const browser=await launch();
 try {
  const page=await browser.newPage({viewport:{width:1180,height:900},locale:'ja-JP',timezoneId:'Europe/London',colorScheme:'light',reducedMotion:'reduce'});
  page.setDefaultTimeout(4500);
  const clean=await observe(page);
  await page.clock.setFixedTime(new Date('2026-12-15T14:59:59.999Z'));await page.goto(file);
  const active=()=>page.evaluate(()=>({id:document.activeElement.id,label:document.activeElement.getAttribute('aria-label'),role:document.activeElement.getAttribute('role')}));
  assert.equal(await byDay(page,15).getAttribute('aria-current'),'date');
  await page.getByRole('tab',{name:'走行'}).focus();
  await page.keyboard.press('End');assert.equal((await active()).id,'tab-settings');
  await page.keyboard.press('ArrowLeft');assert.equal((await active()).id,'tab-report');
  await page.keyboard.press('Home');assert.equal((await active()).id,'tab-home');
  await byDay(page,15).focus();
  await page.keyboard.press('ArrowLeft');assert.match((await active()).label,/^2026年12月14日/);
  await page.keyboard.press('ArrowUp');assert.match((await active()).label,/^2026年12月7日/);
  await page.keyboard.press('ArrowUp');assert.match((await active()).label,/^2026年11月30日/);
  await page.keyboard.press('ArrowRight');assert.match((await active()).label,/^2026年12月1日/);
  await page.getByRole('button',{name:'今日へ'}).focus();await page.keyboard.press('Enter');
  assert.match((await active()).label,/^2026年12月15日/);
  await page.getByRole('button',{name:'単価を設定',exact:true}).focus();await page.keyboard.press('Enter');
  assert.equal((await active()).id,'rateDraft');
  await page.keyboard.type('20');
  await page.keyboard.press('Escape');
  assert.equal((await active()).id,'promptRate','Esc returns focus');
  await txt(page,'#dailyAmount','単価未設定');
  await page.keyboard.press('Enter');await page.keyboard.type('20');
  await page.getByRole('button',{name:'単価を保存'}).focus();await page.keyboard.press('Enter');
  await txt(page,'#dailyAmount',money(306));
  await byDay(page,14).focus();await page.keyboard.press('Enter');
  const route=page.getByRole('button',{name:/事務所.+取引先A/});
  await route.focus();await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');assert.match((await active()).label,/事務所.+取引先A/);
  await page.keyboard.press('Enter');
  await page.getByRole('textbox',{name:'到着地（任意）'}).fill('架空：緑町営業所');
  await page.getByRole('button',{name:'変更を保存'}).focus();await page.keyboard.press('Enter');
  assert.match((await active()).label||'',/緑町営業所/,'編集保存後も同じ走行行にフォーカスする');
  clean();
 }finally{await browser.close();}
});

test('横320px、明暗両方の長い入力、2倍文字でスクロールの横漏れがない',{timeout:18000},async()=>{
 const browser=await launch();
 try {
  const page=await browser.newPage({viewport:{width:320,height:760},locale:'ja-JP'});
  const clean=await observe(page);
  await page.clock.setFixedTime(new Date('2026-12-15T15:00:00.000Z'));await page.goto(file);
  await txt(page,'#dayLabel','今日・12月16日');
  await txt(page,'#dayKm','0.00 km');
  await page.evaluate(()=>{document.documentElement.style.fontSize='200%';});
  for(const colorScheme of ['light','dark']){
    await page.emulateMedia({colorScheme,reducedMotion:'reduce'});
    await fit(page,'.dashboard','large text dashboard '+colorScheme);
    await fit(page,'.calendar-box','large text calendar '+colorScheme);
    await page.getByRole('button',{name:'単価を設定',exact:true}).click();
    await fit(page,'#rateSetup','large text rate dialog '+colorScheme);
    await page.getByRole('button',{name:'閉じる',exact:true}).click();
    await page.getByRole('tab',{name:'精算'}).click();
    await fit(page,'#report','large text report '+colorScheme);
    await page.getByRole('tab',{name:'走行'}).click();
  }
  clean();
 } finally {await browser.close();}
});
