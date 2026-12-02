import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
const {chromium}=await import(pathToFileURL(process.env.MATRIX_PLAYWRIGHT||path.join(os.homedir(),'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs')));
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const input={name:'sample.json',mimeType:'application/json',buffer:await readFile('afyg-replay/site/sample.json')};
try{
 for(const phase of ['reading','sample','calculation']){
  const ctx=await browser.newContext(),p=await ctx.newPage();const errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.goto(process.env.MATRIX_URL||'http://127.0.0.1:4173');await p.locator('#quick-team:enabled').waitFor();
  const first=await p.locator('#plan-select').inputValue();
  await p.locator('#new-plan').click();await p.locator('#plan-name').fill('目标排布 B');await p.locator('#confirm-plan').click();
  const second=await p.locator('#plan-select').inputValue();await p.locator('#plan-select').selectOption(first);
  const plans=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('wuwa-matrix-plan-library-v1')).plans);
  const before=await plans();
  let release,seen;
  const waiting=new Promise(r=>{seen=r}),gate=new Promise(r=>{release=r});
  if(phase==='reading'){
   await p.exposeFunction('waitForFileRead',async()=>{seen();await gate;});
   await p.evaluate(()=>{const text=File.prototype.text;File.prototype.text=async function(){await window.waitForFileRead();return text.call(this);};});
  }else{
   await p.route(phase==='sample'?'**/sample.json':'**/fast-calc?**',async route=>{seen();await gate;await route.continue().catch(()=>{});});
  }
  try{
   await p.locator('#import-file').setInputFiles(input);
   if(phase!=='reading')await p.getByRole('button',{name:'确认导入'}).click();
   await Promise.race([waiting,p.waitForTimeout(15000).then(()=>{throw Error('未到达测试暂停点 '+phase);})]);
   await p.locator('#plan-select').selectOption(second);
   if(phase==='calculation')await p.locator('#plan-select').selectOption(first);
   release();
   await p.locator('#toast').filter({hasText:/切换/}).waitFor({timeout:120000});
   assert.deepEqual(await plans(),before);
   assert.equal(await p.evaluate(()=>localStorage.getItem('afyg-project-library-v1')),null);
   assert.deepEqual(errors,[]);
   console.log('PASS switched plan while '+phase+'; no team, score or AFYG library written');
  }finally{release();await ctx.close();}
 }
}finally{await browser.close();}
