const assert=require('node:assert/strict');
const {test}=require('node:test');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const file=pathToFileURL(path.join(__dirname,'../ブラウザ試作.html')).href;
const colors={
 light:{business:['22, 101, 225','82, 182, 255'],personal:['194, 36, 148','248, 113, 210'],commute:['6, 153, 100','72, 238, 176'],pending:['124, 143, 171','195, 209, 229']},
 dark:{business:['54, 127, 255','133, 212, 255'],personal:['222, 59, 187','255, 146, 225'],commute:['8, 183, 121','120, 255, 208'],pending:['128, 150, 182','205, 222, 246']},
};
test('light and dark chart gradients match all four textual legends and selection stays linked', async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM||undefined,args:['--disable-background-networking','--disable-dev-shm-usage']});
 try {
  const page=await browser.newPage({viewport:{width:390,height:880},locale:'ja-JP',timezoneId:'Asia/Tokyo',reducedMotion:'reduce'});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.route(/^https?:/,route=>route.abort());
  for(const appearance of ['light','dark']){
    await page.emulateMedia({colorScheme:appearance,reducedMotion:'reduce'});await page.clock.setFixedTime(new Date('2026-12-15T10:00:00+09:00'));await page.goto(file);
    assert.equal(await page.locator('#metricValue').innerText(),'42.30');
    for(const [key,pair] of Object.entries(colors[appearance])){
      const gradient='linear-gradient(to top, rgb('+pair[0]+'), rgb('+pair[1]+'))';
      for(const selector of ['.segment.','.legend-dot.']){
        assert.equal(await page.locator(selector+key).first().evaluate(e=>getComputedStyle(e).backgroundImage),gradient);
      }
    }
    const stacks=await page.locator('.week .stack').evaluateAll(els=>els.map(e=>getComputedStyle(e).opacity));
    assert.ok(stacks.length>=4 && stacks.every(o=>o==='1'),'all bars should be fully opaque');
    assert.match(await page.locator('#bandLegend').innerText(),/業務.*\n私用.*\n通勤.*\n未分類/);
    await page.getByRole('button',{name:/^2026年12月14日/}).click();
    assert.equal(await page.locator('#metricValue').innerText(),'12.55');
    assert.equal(await page.locator('#breakdownTitle').innerText(),'12月14日の内訳');
    const week=page.getByRole('button',{name:/^4週/});
    await week.click();
    assert.equal(await week.getAttribute('aria-pressed'),'true');
    assert.match(await week.getAttribute('aria-label'),/業務.*私用.*通勤.*未分類/);
  }
  assert.deepEqual(errors,[]);
 }finally{await browser.close();}
});
