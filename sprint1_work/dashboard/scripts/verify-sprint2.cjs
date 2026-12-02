const { chromium } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const URL = process.env.BASE_URL || 'http://localhost:3132';
const DB = 'kh-en-corpus-sprint2';
const out = path.join(__dirname, '..', '.tmp', 'sprint2-browser');
fs.mkdirSync(out, {recursive:true});
const fixture = fs.readFileSync(path.join(__dirname,'..','fixtures','synthetic_edge_cases.json'),'utf8');
const native = fs.readFileSync(path.join(__dirname,'..','fixtures','native_review_sample.json'),'utf8');
const results=[],errors=[];
const row = (id=9001, project=42) => ({id,project,data:{audio:'synthetic.wav',duration_seconds:30,collector_id:'member_a'},annotations:[]});
async function read(page) { return page.evaluate(dbName=>new Promise((resolve,reject)=>{const r=indexedDB.open(dbName,1);r.onerror=()=>reject(r.error);r.onsuccess=()=>{const db=r.result;const t=db.transaction('workspace','readonly');const q=t.objectStore('workspace').get('current');q.onsuccess=()=>resolve(q.result);t.oncomplete=()=>db.close();};}),DB); }
async function put(page,value) { return page.evaluate(({dbName,value})=>new Promise((resolve,reject)=>{const r=indexedDB.open(dbName,1);r.onerror=()=>reject(r.error);r.onsuccess=()=>{const db=r.result;const t=db.transaction('workspace','readwrite');t.objectStore('workspace').put(value,'current');t.oncomplete=()=>{db.close();resolve(true);};t.onabort=t.onerror=()=>reject(t.error);};}),{dbName:DB,value}); }
async function open(page) {
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(URL+'/import');
 await page.getByRole('heading',{name:'Import a snapshot',exact:true}).waitFor();
 await page.getByRole('button',{name:'Reload saved workspace',exact:true}).waitFor();
 await page.waitForFunction(()=>!document.body.innerText.includes('Restoring saved workspace'));
}
async function choose(page,text,name='sample.json',source='label-studio',project='42') {
 await page.getByLabel('Source format',{exact:true}).selectOption(source);
 await page.getByLabel(/^Project ID/).fill(project);
 await page.getByLabel('Choose export file',{exact:true}).setInputFiles({name,mimeType:'application/json',buffer:Buffer.from(text)});
 await page.getByRole('button',{name:'Preview file',exact:true}).click();
 await page.getByRole('region',{name:'Import preview',exact:true}).waitFor();
}
async function confirm(page,count) {
 await page.getByRole('button',{name:'Confirm import',exact:true}).click();
 await page.getByText(count+' saved recordings',{exact:true}).waitFor();
 await page.getByText('Snapshot imported. Open Overview to inspect the updated totals.',{exact:true}).waitFor();
}
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true});
 async function check(name,fn,options={}) {
  const ctx=await browser.newContext(options);const page=await ctx.newPage();page.setDefaultTimeout(30000);
  const start=Date.now();
  try {await open(page);const observed=await fn(page,ctx);results.push({name,passed:true,ms:Date.now()-start,observed});console.log('PASS '+name);}
  catch(e){results.push({name,passed:false,ms:Date.now()-start,error:String(e)});await page.screenshot({path:path.join(out,'failure-'+results.length+'.png'),fullPage:true}).catch(()=>{});console.log('FAIL '+name+': '+e);}
  finally{await ctx.close();}
 }
 try {
 await check('PM-55 keyboard file selection, cancel and row preview',async page=>{
  const before=await read(page);
  await page.getByLabel('Source format',{exact:true}).selectOption('label-studio');
  const input=page.getByLabel('Choose export file',{exact:true});
  await input.focus();
  assert.equal(await input.evaluate(el=>el===document.activeElement),true);
  const chooser=page.waitForEvent('filechooser');
  await input.press('Enter');
  await (await chooser).setFiles({name:'sample.json',mimeType:'application/json',buffer:Buffer.from(fixture)});
  await page.getByRole('button',{name:'Preview file',exact:true}).click();
  await page.getByRole('region',{name:'Import preview',exact:true}).waitFor();
  assert.equal(await page.getByRole('table').locator('tbody tr').count(),5);
  await page.getByRole('button',{name:'Cancel preview',exact:true}).click();
  assert.deepEqual(await read(page),before);
  return {candidateRows:5,keyboardChooser:true,cancelPreserved:true};
 });
 await check('PM-55 drop input and unsupported/oversize file rejection',async page=>{
  await page.getByLabel('Source format',{exact:true}).selectOption('label-studio');
  const dt=await page.evaluateHandle(content=>{const dt=new DataTransfer();dt.items.add(new File([content],'drop.json',{type:'application/json'}));return dt;},fixture);
  await page.locator('.dropzone').dispatchEvent('drop',{dataTransfer:dt});
  await page.getByRole('button',{name:'Preview file',exact:true}).click();
  await page.getByRole('region',{name:'Import preview',exact:true}).waitFor();
  await page.getByRole('button',{name:'Cancel preview',exact:true}).click();
  const input=page.getByLabel('Choose export file',{exact:true});
  await input.setInputFiles({name:'bad.csv',mimeType:'text/csv',buffer:Buffer.from('a,b')});
  await page.getByText('Choose a .json or .jsonl file.',{exact:true}).waitFor();
  await input.setInputFiles({name:'large.json',mimeType:'application/json',buffer:Buffer.alloc(20*1024*1024+1,32)});
  await page.getByText('File exceeds the 20 MB local import limit.',{exact:true}).waitFor();
  assert.equal((await read(page)),undefined);
  return {dropSelected:true,sizeLimitBytes:20*1024*1024};
 });
 await check('PM-55 unreadable replacement clears the staged file and allows retry',async page=>{
  await page.getByLabel('Source format',{exact:true}).selectOption('label-studio');
  const input=page.getByLabel('Choose export file',{exact:true});
  const preview=page.getByRole('button',{name:'Preview file',exact:true});
  async function selectFile(name) {
   await input.setInputFiles({name,mimeType:'application/json',buffer:Buffer.from(fixture)});
  }
  await selectFile('earlier.json');
  await page.getByText('earlier.json',{exact:true}).waitFor();
  await page.evaluate(()=>{
   const read=File.prototype.text;
   File.prototype.text=function(){
    return this.name==='unreadable.json'
     ? Promise.reject(new Error('Injected file read failure'))
     : read.call(this);
   };
  });
  await selectFile('unreadable.json');
  await page.getByText('The selected file could not be read.',{exact:true}).waitFor();
  assert.equal(await preview.isDisabled(),true);
  assert.equal(await page.getByText('earlier.json',{exact:true}).count(),0);
  assert.equal(await read(page),undefined);
  await selectFile('retry.json');
  await preview.click();
  await page.getByRole('region',{name:'Import preview',exact:true}).waitFor();
  return {earlierCandidateCleared:true,retryPreviewed:true};
 });
 await check('PM-54 native approval is distinct from submitted/unknown, with persisted records',async page=>{
  await page.getByRole('button',{name:'Preview native example',exact:true}).click();
  await page.getByRole('region',{name:'Import preview',exact:true}).waitFor();
  const rows=page.getByRole('table').locator('tbody tr');
  assert.equal(await rows.count(),4);
  assert.equal(await rows.filter({has:page.getByRole('cell',{name:'Yes',exact:true})}).count(),2);
  await confirm(page,4);
  const saved=await read(page);
  assert.equal(saved.recordings.filter(r=>r.approved).length,2);
  assert.equal(saved.recordings.filter(r=>r.approved).reduce((n,r)=>n+(r.seconds??0),0),30);
  assert.equal(saved.recordings.find(r=>r.taskId==='synthetic-approved-unknown').seconds,null);
  await page.reload();await page.getByText('4 saved recordings',{exact:true}).waitFor();
  assert.deepEqual(await read(page),saved);
  return {approved:2,approvedKnownSeconds:30,reloadPreserved:true};
 });
 await check('PM-58/59 invalid candidate is blocked and corrected retry preserves old snapshot',async page=>{
  await choose(page,JSON.stringify([row()]));await confirm(page,1);
  const before=await read(page);
  await choose(page,'{broken');
  assert.equal(await page.getByRole('button',{name:'Confirm import',exact:true}).isDisabled(),true);
  assert.deepEqual(await read(page),before);
  await page.getByRole('button',{name:'Cancel preview',exact:true}).click();
  await choose(page,JSON.stringify([row(9002)]));await confirm(page,2);
  return {invalidBlocked:true,priorPreserved:true,correctedRecords:2};
 });
 await check('PM-58 partial JSONL requires acknowledgement and reports physical line 3',async page=>{
  const manifest=id=>JSON.stringify({recording_id:id,audio_filepath:'synthetic.wav',domain:'',speaker_gender:'',annotations:[{start:0,end:2,text:'Example'}]});
  await choose(page,manifest('a')+'\n\n{broken\n'+manifest('b'),'partial.jsonl','speech-platform','synthetic-jsonl');
  await page.getByText(/Line 3: malformed JSON syntax/).waitFor();
  assert.equal(await page.getByRole('button',{name:'Confirm import',exact:true}).isDisabled(),true);
  await page.getByRole('checkbox',{name:'I reviewed the rejected rows and want to import only supported records.',exact:true}).check();
  await confirm(page,2);
  const saved=await read(page);
  assert.equal(saved.batches[0].rejected,1);
  assert.equal(saved.batches[0].sourceRows,3);
  return {accepted:2,rejected:1,errorLine:3,ackRequired:true};
 });
 await check('PM-60/61 quota failure preserves saved snapshot and candidate supports retry',async page=>{
  await choose(page,JSON.stringify([row()]));await confirm(page,1);
  const before=await read(page);
  await page.evaluate(()=>{window.__originalPut=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(...args){if(window.__failWrite)throw new DOMException('Injected quota','QuotaExceededError');return window.__originalPut.apply(this,args);};window.__failWrite=true;});
  await choose(page,JSON.stringify([row(9002)]));
  await page.getByRole('button',{name:'Confirm import',exact:true}).click();
  await page.getByRole('alert').filter({hasText:'Data could not be saved'}).waitFor();
  assert.deepEqual(await read(page),before);
  assert.equal(await page.getByText('1 saved recordings',{exact:true}).isVisible(),true);
  assert.equal(await page.getByRole('button',{name:'Confirm import',exact:true}).isVisible(),true);
  assert.equal(await page.getByText('Snapshot imported. Open Overview to inspect the updated totals.',{exact:true}).isVisible(),false);
  await page.evaluate(()=>{window.__failWrite=false;});
  await confirm(page,2);
  return {priorUnchanged:true,falseSuccess:false,candidateRetried:true};
 });
 await check('PM-60 aborted transaction is atomic',async page=>{
  await choose(page,JSON.stringify([row()]));await confirm(page,1);
  const before=await read(page);
  await page.evaluate(()=>{const original=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(...args){const result=original.apply(this,args);this.transaction.abort();return result;};});
  await choose(page,JSON.stringify([row(9002)]));
  await page.getByRole('button',{name:'Confirm import',exact:true}).click();
  await page.getByRole('alert').filter({hasText:'Data could not be saved'}).waitFor();
  assert.deepEqual(await read(page),before);
  return {transactionAborted:true,previousSnapshotPreserved:true};
 });
 await check('PM-60 stale-tab writes cannot replace newer state',async(page,ctx)=>{
  const second=await ctx.newPage();await open(second);
  await choose(second,JSON.stringify([row(9002)]));
  await choose(page,JSON.stringify([row()]));await confirm(page,1);
  const newer=await read(page);
  await second.getByRole('button',{name:'Confirm import',exact:true}).click();
  await second.getByRole('alert').filter({hasText:'Another tab saved newer changes'}).waitFor();
  assert.deepEqual(await read(second),newer);
  await second.getByRole('button',{name:'Reload saved workspace',exact:true}).click();
  await second.getByText('1 saved recordings',{exact:true}).waitFor();
  await confirm(second,2);
  return {staleBlocked:true,reloadRetry:true};
 });
 await check('PM-61 corrupt hydration stays visible without silent replacement',async page=>{
  const corrupt={version:99,revision:42,recordings:['retained bad source']};
  await put(page,corrupt);
  await page.reload();
  await page.getByRole('alert').filter({hasText:'damaged or unsupported'}).waitFor();
  assert.deepEqual(await read(page),corrupt);
  assert.equal(await page.getByRole('button',{name:'Preview native example',exact:true}).isDisabled(),true);
  await page.getByRole('button',{name:'Reset local workspace',exact:true}).click();
  await page.getByRole('dialog').getByRole('button',{name:'Cancel',exact:true}).click();
  assert.deepEqual(await read(page),corrupt);
  await page.getByRole('button',{name:'Reset local workspace',exact:true}).click();
  await page.getByRole('button',{name:'Confirm reset',exact:true}).click();
  await page.getByText('Workspace reset. Your original export files are unchanged.',{exact:true}).waitFor();
  assert.equal((await read(page)).version,1);
  return {corruptionRetained:true,warningVisible:true,explicitResetRecovered:true};
 });
 await check('PM-62 Cancel and Escape preserve data; confirmed reset cannot be undone by a stale tab',async(page,ctx)=>{
  await choose(page,fixture);await confirm(page,5);
  const before=await read(page);
  const second=await ctx.newPage();await open(second);
  await choose(second,JSON.stringify([row(9002)]));
  await page.getByRole('button',{name:'Reset local workspace',exact:true}).click();
  await page.getByRole('dialog').getByRole('button',{name:'Cancel',exact:true}).click();
  assert.deepEqual(await read(page),before);
  await page.getByRole('button',{name:'Reset local workspace',exact:true}).click();await page.keyboard.press('Escape');
  assert.deepEqual(await read(page),before);
  await page.getByRole('button',{name:'Reset local workspace',exact:true}).click();
  await page.getByRole('button',{name:'Confirm reset',exact:true}).click();
  await page.getByText('0 saved recordings',{exact:true}).waitFor();
  const reset=await read(page);assert.equal(reset.recordings.length,0);assert.equal(reset.batches.length,0);assert.equal(reset.targets.length,0);assert.equal(reset.selectedProject,'');
  await second.getByRole('button',{name:'Confirm import',exact:true}).click();
  await second.getByRole('alert').filter({hasText:'Another tab saved newer changes'}).waitFor();
  assert.deepEqual(await read(second),reset);
  return {cancel:true,escape:true,confirm:true,staleResurrectionBlocked:true};
 });
 await check('PM-62 5000-record import save and reload retain settings with measured timings',async page=>{
  const many=JSON.stringify(Array.from({length:5000},(_,i)=>row(i+10000)));
  const start=Date.now();await choose(page,many);const previewMs=Date.now()-start;
  const saveStart=Date.now();await confirm(page,5000);const saveMs=Date.now()-saveStart;
  let saved=await read(page);saved.members=[{id:'member_a',name:'Synthetic A'}];saved.targets=[{projectKey:saved.projects[0].key,memberId:'member_a',basis:'approved',seconds:36000,confirmed:true}];
  await put(page,saved);const reloadStart=Date.now();await page.reload();await page.getByText('5000 saved recordings',{exact:true}).waitFor();const reloadMs=Date.now()-reloadStart;
  assert.deepEqual(await read(page),saved);
  assert.equal(await page.getByLabel('Current project',{exact:true}).inputValue(),saved.selectedProject);
  await choose(page,JSON.stringify([row(20000)]));await confirm(page,5001);
  const next=await read(page);assert.deepEqual(next.targets,saved.targets);assert.deepEqual(next.members,saved.members);
  return {records:5000,sourceBytes:Buffer.byteLength(many),previewMs,saveMs,reloadMs,settingsRetained:true};
 });
 await check('PM-55 mobile import layout and controls remain usable',async page=>{
  await page.getByRole('button',{name:'Preview native example',exact:true}).click();
  await page.getByRole('region',{name:'Import preview',exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await page.screenshot({path:path.join(out,'mobile-import.png'),fullPage:true});
  return {width:390,horizontalOverflow:false};
 },{viewport:{width:390,height:900}});
 await check('Dashboard overview, member mapping, target persistence and recording details',async page=>{
  await page.getByRole('button',{name:'Preview native example',exact:true}).click();
  await confirm(page,4);
  const nav=page.getByRole('navigation',{name:'Main navigation'});
  await nav.getByRole('link',{name:'Overview',exact:true}).click();
  await page.getByRole('heading',{name:'Dataset overview',exact:true}).waitFor();
  await page.getByText('0.0083',{exact:true}).waitFor();
  await page.getByRole('link',{name:'Missing duration'}).click();
  await page.getByText('1 matching recordings',{exact:false}).waitFor();
  await page.getByRole('button',{name:'Clear filters'}).click();
  await page.getByLabel('Search recordings').fill('synthetic-audio.wav');
  await page.getByText('4 matching recordings',{exact:false}).waitFor();
  await page.getByLabel('Search recordings').fill('synthetic-approved-known');
  await page.getByText('1 matching recordings',{exact:false}).waitFor();
  await page.getByRole('button',{name:'Inspect recording synthetic-approved-known',exact:true}).press('Enter');
  const dialog=page.getByRole('dialog',{name:'Recording synthetic-approved-known'});
  await dialog.getByText('Khmer English synthetic example',{exact:true}).waitFor();
  await page.keyboard.press('Escape');
  await dialog.waitFor({state:'hidden'});
  await nav.getByRole('link',{name:'Members',exact:true}).click();
  await page.getByLabel('Member display name').fill('Demo Member');
  await page.getByRole('button',{name:'Add member',exact:true}).click();
  await page.getByRole('heading',{name:'Demo Member',exact:true}).waitFor();
  await page.getByLabel('Annotation author source ID').selectOption('member_a');
  await page.getByLabel('Team member',{exact:true}).selectOption({label:'Demo Member'});
  await page.getByRole('button',{name:'Save mapping',exact:true}).click();
  await page.getByText('Attribution mapping saved.',{exact:true}).waitFor();
  const member=page.getByRole('article').filter({has:page.getByRole('heading',{name:'Demo Member',exact:true})});
  await member.getByText('10 h target',{exact:true}).waitFor();
  await member.getByLabel('Target hours for Demo Member').fill('0.5');
  await member.getByRole('button',{name:'Save target',exact:true}).click();
  await member.getByText('0.5 h target · unconfirmed',{exact:true}).waitFor();
  assert.equal(await member.getByRole('progressbar').count(),0);
  await member.getByRole('checkbox',{name:'Target confirmed',exact:true}).check();
  await member.getByRole('button',{name:'Save target',exact:true}).click();
  await member.getByText('0.5 h target',{exact:true}).waitFor();
  await page.reload();
  await member.getByText('0.5 h target',{exact:true}).waitFor();
  await member.getByText('0.0083',{exact:false}).waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await member.getByRole('link',{name:'Inspect recordings',exact:true}).click();
  await page.getByText('Approved recordings · Demo Member · annotator',{exact:false}).waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await nav.getByRole('link',{name:'Overview',exact:true}).click();
  const team=page.getByRole('region',{name:'Team progress',exact:true});
  await team.getByRole('heading',{name:'Demo Member',exact:true}).waitFor();
  await team.getByText('0.4917 h',{exact:true}).waitFor();
  await team.getByText('1 awaiting review',{exact:true}).waitFor();
  await team.getByText('1 with missing evidence',{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await team.getByRole('link',{name:'Follow-up recordings for Demo Member',exact:true}).click();
  await page.getByText('2 matching recordings',{exact:false}).waitFor();
  const followups=await page.getByRole('button',{name:/Inspect recording/}).allTextContents();
  assert.equal(followups.length,2);
  await page.getByRole('button',{name:'Inspect recording synthetic-approved-unknown',exact:true}).waitFor();
  await page.getByRole('button',{name:'Inspect recording synthetic-submitted',exact:true}).waitFor();
  await nav.getByRole('link',{name:'Members',exact:true}).click();
  const targetInput=member.getByLabel('Target hours for Demo Member');
  await targetInput.fill('-1');
  assert.equal(await targetInput.evaluate(input=>input.validity.rangeUnderflow),true);
  await member.getByRole('button',{name:'Save target',exact:true}).click();
  await member.getByText('0.5 h target',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Remove mapping for member_a',exact:true}).click();
  await page.getByText('Mapping removed.',{exact:true}).waitFor();
  await page.reload();
  await member.getByText('No measured approved audio mapped yet.',{exact:true}).waitFor();
  return {membersPersisted:true,overviewReconciled:true,keyboardDismissal:true,teamFollowUps:2,mappingRemovalPersisted:true};
 },{viewport:{width:390,height:900}});
 await check('Conflicting revisions remain visible after a real browser reload',async page=>{
  const original={...row(9010),updated_at:'2026-11-18T00:00:00Z'};
  const alternate={...original,data:{...original.data,duration_seconds:95}};
  await choose(page,JSON.stringify([original]),'original.json');
  await confirm(page,1);
  await choose(page,JSON.stringify([alternate]),'conflict.json');
  await confirm(page,1);
  const stored=await read(page);
  assert.equal(stored.recordings[0].seconds,30);
  assert.equal(stored.recordings[0].history[0].data.duration_seconds,95);
  assert.deepEqual(stored.batches.map(batch=>[batch.sourceRows,batch.unique,batch.added,batch.updated,batch.conflicts]),[[1,1,1,0,0],[1,1,0,0,1]]);
  await page.reload();
  const batch=page.getByRole('region',{name:'Import history'}).locator('details').filter({hasText:'conflict.json'});
  await batch.locator('summary').click();
  await batch.getByText('0 / 0 / 1',{exact:true}).waitFor();
  await batch.getByText(/SHA-256 [a-f0-9]{64}/).waitFor();
  await page.getByRole('link',{name:'Recordings',exact:true}).click();
  await page.getByRole('button',{name:'Inspect recording 9010',exact:true}).click();
  await page.getByText('Other source versions (1)',{exact:true}).click();
  await page.locator('pre').filter({hasText:'"duration_seconds": 95'}).waitFor();
  return {selectedDuration:30,retainedAlternateDuration:95};
 });
 assert.deepEqual(errors,[]);
 } finally {
  await browser.close();
  const summary={baseURL:URL,results,pageErrors:errors,passed:results.filter(r=>r.passed).length,failed:results.filter(r=>!r.passed).length};
  fs.writeFileSync(path.join(out,'results.json'),JSON.stringify(summary,null,2));
  console.log(JSON.stringify({passed:summary.passed,failed:summary.failed,pageErrors:errors.length}));
  if(summary.failed||errors.length)process.exitCode=1;
 }
})().catch(e=>{console.error(e);process.exitCode=1;});
