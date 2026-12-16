// Node DOM fixture: tests the delivered inline script. It does not verify browser layout.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {test}=require('node:test');
class NodeFixture {
  constructor(tag){this.tag=tag;this.children=[];this.events={};this.attributes={};this.style={setProperty(){}};this.classList={toggle(){}};}
  addEventListener(name,f){this.events[name]=f;}
  trigger(name,args={}){return this.events[name]?.(args);}
  append(...x){this.children.push(...x);}
  replaceChildren(...x){this.children=x;}
  setAttribute(k,v){this.attributes[k]=v;}
  removeAttribute(k){delete this.attributes[k];}
  querySelectorAll(s){return this.children.flatMap(n=>n.children||[]).filter(n=>n.tag===s);}
  showModal(){this.open=true;}
  close(){this.open=false;this.trigger('close');}
  focus(){}
  remove(){}
}
test('offline preview loads, edits and filters trips, checks work hours, creates Excel', async()=>{
 const html=fs.readFileSync(path.join(__dirname,'../ブラウザ試作.html'),'utf8');
 const elements=new Map();
 for(const m of html.matchAll(/<([a-z][a-z\d]*)\b[^>]*\bid="([^"]+)"[^>]*>/g)){
   const el=new NodeFixture(m[1]),value=m[0].match(/\bvalue="([^"]*)"/);
   el.dataset={};if(value)el.value=value[1];
   elements.set(m[2],el);
 }
 for(const [k,v] of Object.entries({mode:'off',round:'nearest',detailCategory:'pending'}))elements.get(k).value=v;
 const downloads=[];let payload;
 const document = {
   getElementById:id=>elements.get(id)||null, body:new NodeFixture('body'), documentElement:new NodeFixture('html'),
   createTextNode: text=>({textContent:text}),
   createElement: tag=>{
     const n=new NodeFixture(tag); n.dataset={};n.click=()=>{if(n.download)downloads.push(n.download);};return n;
   }
 };
 const U={createObjectURL(blob){payload=blob;return 'blob://test';},revokeObjectURL(){}};
 class FixtureDate extends Date { static now(){ return Date.parse('2026-12-15T10:00:00+09:00'); } }
 const localStorage={getItem(k){return k.endsWith('rate-v1')?'25.55':null;},setItem(){}};
 const ctx=vm.createContext({document,Blob,URL:U,Date:FixtureDate,localStorage,setTimeout(){}});
 for(const m of html.matchAll(/<script>([\s\S]*?)<\/script>/ig))vm.runInContext(m[1],ctx);
 const get=id=>elements.get(id);
 assert.equal(get('modeHeading').textContent,'自動記録はオフ');
 assert.equal(get('list').children.length,3);
 assert.equal(get('dayKm').textContent,'42.30 km');
 get('pending').trigger('click');assert.equal(get('list').children.length,1);
 get('list').children[0].trigger('click');assert.equal(get('editor').open,true);
 get('detailCategory').value='business';get('detailPurpose').value='業務確認用';get('save').trigger('click');
 assert.equal(get('list').children[0].textContent,'この日に未分類の走行はありません');
 get('tab-settings').trigger('click');assert.equal(get('settings').hidden,false);
 get('mode').value='hours';get('mode').trigger('change');
 assert.match(get('modeInfo').textContent,/記録対象です/);
 get('end').value='09:30';get('end').trigger('change');
 assert.match(get('modeInfo').textContent,/記録対象外です/);
 get('rate').value='30';get('rate').trigger('input');
 get('tab-report').trigger('click');
 assert.equal(get('count').textContent,'業務 3件');assert.equal(get('amount').textContent,'1,052 円');
 get('export').trigger('click');
 assert.deepEqual(downloads,['Aiboux_Drive_2026-12_20261201-20261231.xlsx']);
 const bytes=Buffer.from(await payload.arrayBuffer());
 assert.equal(bytes.subarray(0,4).toString('hex'),'504b0304');
 if(process.env.TEST_XLSX)fs.writeFileSync(process.env.TEST_XLSX,bytes);
});
