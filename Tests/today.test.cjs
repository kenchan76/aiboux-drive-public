const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {test}=require('node:test');const {pathToFileURL}=require('node:url');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const file=pathToFileURL(path.join(__dirname,'../ブラウザ試作.html')).href;
test('calendar starts at today JST, marks recorded dates, preserves today and the independent report period', async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM||undefined,args:['--disable-background-networking','--disable-dev-shm-usage']});
 try {
  const page=await browser.newPage({viewport:{width:390,height:1090},deviceScaleFactor:2,locale:'ja-JP',timezoneId:'America/Los_Angeles',reducedMotion:'reduce'});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.route(/^https?:/,route=>route.abort());
  const today=()=>page.locator('#cal [aria-current=date]'), chosen=()=>page.locator('#cal [aria-pressed=true]');
  const open=async(timestamp, colorScheme)=>{
   await page.emulateMedia({colorScheme,reducedMotion:'reduce'});
   await page.clock.setFixedTime(new Date(timestamp));
   await page.goto(file);
   assert.equal(await today().count(),1);
   assert.equal(await chosen().count(),1);
   assert.equal(await today().getAttribute('aria-pressed'),'true');
  };
  const snap=async(name)=>{
   const d=process.env.TODAY_SCREEN_DIR;
   if(d){fs.mkdirSync(d,{recursive:true});await page.screenshot({path:path.join(d,name+'.png'),animations:'disabled'});}
  };
  await open('2026-12-15T14:59:59.999Z','light');
  assert.match(await today().getAttribute('aria-label'),/^2026年12月15日、3件/);
  assert.equal(await today().getAttribute('data-has'),'true');
  assert.equal(await page.locator('#dayKm').innerText(),'42.30 km');
  assert.equal(await page.locator('#list .row').count(),3);
  assert.notEqual(await today().locator('.daynum').evaluate(e=>getComputedStyle(e).borderColor),'rgba(0, 0, 0, 0)');
  await snap('01_ライト_今日と記録の丸印');
  await open('2026-12-15T15:00:00.000Z','dark');
  assert.match(await today().getAttribute('aria-label'),/^2026年12月16日、走行なし/);
  assert.match(await page.locator('#dayLabel').innerText(),/^今日・12月16日/);
  assert.equal(await page.locator('#dayKm').innerText(),'0.00 km');
  assert.equal(await page.locator('#list .row').count(),0);
  await page.getByRole('button',{name:/^2026年12月14日/}).click();
  assert.equal(await chosen().getAttribute('data-has'),'true');
  assert.match(await chosen().getAttribute('aria-label'),/^2026年12月14日、1件/);
  assert.equal(await today().getAttribute('aria-pressed'),'false');
  assert.equal(await today().locator('.day-caption').innerText(),'今日');
  assert.equal(await page.locator('#dayKm').innerText(),'12.55 km');
  await page.locator('#homeMonth').scrollIntoViewIfNeeded();
  await page.evaluate(()=>window.scrollTo(0,0));
  await snap('02_ダーク_今日と別の選択日');
  await page.getByRole('tab',{name:'精算'}).click();await page.getByRole('button',{name:'精算の翌月'}).click();
  await page.getByRole('tab',{name:'設定'}).click();await page.getByLabel('締め日',{exact:true}).selectOption('25');
  await page.getByRole('tab',{name:'走行'}).click();await page.getByRole('button',{name:'前の月',exact:true}).click();
  assert.equal(await today().count(),0);assert.equal(await page.locator('#homeMonth').innerText(),'2026年11月');
  await page.getByRole('button',{name:'今日へ'}).click();
  assert.match(await chosen().getAttribute('aria-label'),/^2026年12月16日/);
  await page.getByRole('tab',{name:'精算'}).click();
  assert.equal(await page.locator('#reportMonth').innerText(),'2027年1月');
  assert.match(await page.locator('#reportDates').innerText(),/2026年12月26日〜2027年1月25日/);
  await open('2026-12-31T15:00:00.000Z','light');
  assert.match(await chosen().getAttribute('aria-label'),/^2027年1月1日、走行なし/);
  assert.equal(await page.locator('#homeMonth').innerText(),'2027年1月');
  assert.equal(await page.locator('#dayKm').innerText(),'0.00 km');
  assert.deepEqual(errors,[]);
 }finally{await browser.close();}
});
