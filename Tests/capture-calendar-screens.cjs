// User-viewable screenshots of the bundled browser prototype, not the iOS binary.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const dir=process.env.SCREEN_DIR||'screens';fs.mkdirSync(dir,{recursive:true});
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM||undefined,args:['--disable-background-networking','--disable-dev-shm-usage']});
 try {
  const page=await browser.newPage({viewport:{width:390,height:940},deviceScaleFactor:2,acceptDownloads:true,locale:'ja-JP',timezoneId:'Asia/Tokyo'});
  page.setDefaultTimeout(7500);
  const errors=[],requests=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route(/^https?:/,route=>{requests.push(route.request().url());return route.abort();});
  await page.clock.setFixedTime(new Date('2026-12-15T10:00:00+09:00'));
  await page.goto(pathToFileURL(path.join(__dirname,'../ブラウザ試作.html')).href);
  async function take(name){
   await page.screenshot({path:path.join(dir,name+'.png'),animations:'disabled'});
   console.log(name+'.png');
  }
  await take('01_初期画面');
  await page.getByRole('button',{name:/^2026年12月14日/}).click();
  assert.equal(await page.locator('#dayKm').innerText(),'12.55 km');
  // Scroll slightly so the chosen day's route fits in the same phone-sized screenshot.
  await page.locator('#cal').scrollIntoViewIfNeeded();
  await take('02_カレンダーと日別走行');
  await page.getByRole('button',{name:/事務所.+取引先A/}).click();
  assert.ok(await page.getByRole('dialog').isVisible());
  await take('03_出発地と到着地の編集');
  await page.getByRole('button',{name:'キャンセル',exact:true}).click();
  await page.getByRole('tab',{name:'設定'}).click();
  await page.getByLabel('記録モード').selectOption('hours');
  await page.getByLabel('締め日').selectOption('25');
  await take('04_締め日設定');
  await page.getByRole('tab',{name:'精算'}).click();
  assert.match(await page.locator('#reportDates').innerText(),/11月26日〜2026年12月25日/);
  await take('05_締め月とExcelの対象期間');
  const wait=page.waitForEvent('download');
  await page.getByRole('button',{name:'共有・メール'}).click();
  const file=await wait;
  assert.equal(file.suggestedFilename(),'Aiboux_Drive_2026-12_20261126-20261225.xlsx');
  assert.ok(await page.getByText('Excelを保存しました。メールを作成し、このファイルを添付してください。').isVisible());
  await take('06_Excelの保存とメール添付');
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
 } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
