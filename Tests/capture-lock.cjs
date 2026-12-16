const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const out=process.env.SCREEN_DIR||'screens';fs.mkdirSync(out,{recursive:true});
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM||undefined,args:['--disable-background-networking','--disable-dev-shm-usage']});
 try {
  const page=await browser.newPage({viewport:{width:390,height:880},deviceScaleFactor:2,locale:'ja-JP',timezoneId:'Asia/Tokyo',colorScheme:'light',reducedMotion:'reduce'});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.route(/^https?:/,r=>r.abort());
  await page.clock.setFixedTime(new Date('2026-12-15T10:00:00+09:00'));
  await page.addInitScript(()=>{localStorage.setItem('aiboux-drive-preview-rate-v1','25.55');});
  await page.goto(pathToFileURL(path.join(__dirname,'../ブラウザ試作.html')).href);
  await page.getByRole('tab',{name:'設定'}).click();
  await page.getByLabel('締め日',{exact:true}).selectOption('15');
  await page.getByRole('tab',{name:'精算'}).click();
  await page.getByRole('button',{name:'この期間をロック'}).click();
  assert.match(await page.locator('#lockDialogWarning').innerText(),/未分類 2 件/);
  await page.screenshot({path:path.join(out,'01_締め後のロック確認.png'),animations:'disabled'});
  await page.getByRole('button',{name:'記録をロックする'}).click();
  assert.match(await page.locator('#lockState').innerText(),/ロック済み/);
  await page.locator('#lockCard').scrollIntoViewIfNeeded();
  await page.screenshot({path:path.join(out,'02_ロック済みと解除.png'),animations:'disabled'});
  assert.deepEqual(errors,[]);
  console.log('画面2点：締め後確認とロック後の解除・Excel');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
