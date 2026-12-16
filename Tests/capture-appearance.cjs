const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const out=process.env.SCREEN_DIR||'screens';fs.mkdirSync(out,{recursive:true});
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM||undefined,args:['--disable-background-networking','--disable-dev-shm-usage']});
 try{
  const page=await browser.newPage({viewport:{width:390,height:880},deviceScaleFactor:2,locale:'ja-JP',timezoneId:'Asia/Tokyo',colorScheme:'light'});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.route(/^https?:/,route=>route.abort());
  await page.clock.setFixedTime(new Date('2026-12-15T10:00:00+09:00'));
  await page.goto(pathToFileURL(path.join(__dirname,'../ブラウザ試作.html')).href);
  const mode=()=>page.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--bg').trim().toLowerCase());
  async function snap(name){await page.screenshot({path:path.join(out,name+'.png'),animations:'disabled'});console.log(name+'.png');}
  assert.equal(await mode(),'#f2f7ff');assert.equal(await page.locator('#metricValue').innerText(),'42.30');
  await snap('01_ライト_走行グラフ');
  await page.emulateMedia({colorScheme:'dark'});
  assert.equal(await mode(),'#101b30');
  await snap('02_ダーク_走行グラフ');
  await page.getByRole('button',{name:/^2026年12月14日/}).click();
  assert.equal(await page.locator('#metricValue').innerText(),'12.55');
  await page.locator('#cal').scrollIntoViewIfNeeded();
  await page.evaluate(()=>document.getElementById('cal').closest('.calendar-box').scrollIntoView({block:'start'}));
  await snap('03_ダーク_カレンダーと日別履歴');
  await page.getByRole('tab',{name:'設定'}).click();
  await page.getByLabel('締め日').selectOption('25');
  await page.getByRole('tab',{name:'精算'}).click();
  assert.match(await page.locator('#reportDates').innerText(),/11月26日〜2026年12月25日/);
  assert.equal(await page.locator('#amount').innerText(),'712 円');
  await snap('04_ダーク_精算画面');
  assert.deepEqual(errors,[]);
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
