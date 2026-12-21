import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
const {chromium}=await import(pathToFileURL(process.env.MATRIX_PLAYWRIGHT||path.join(os.homedir(),'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs')));
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
try{
 const page=await browser.newPage();await page.goto(process.env.MATRIX_URL||'http://127.0.0.1:4173');
 await page.locator('#quick-team:enabled').waitFor();
 const cfg=()=>page.evaluate(()=>{const l=JSON.parse(localStorage.getItem('wuwa-matrix-plan-library-v1'));return l.plans.find(p=>p.id===l.activePlanId).config;});
 assert.equal((await cfg()).matrixSeason,'s3-phase1');
 await page.locator('#max-round').selectOption('30');await page.locator('#fit-bloodline').click();
 const boss=page.locator('.boss-segment');assert.equal(await boss.count(),150);
 assert.equal(await page.locator('.boss-name').filter({hasText:'推算'}).count(),135);
 for (const [i,hp,points] of [[0,7296274,6080],[4,8025902,8357],[5,11449980,10973],[10,23266827,24236],[15,24430168,25448],[20,30246875,31507],[44,58167068,67650],[45,59330409,61803],[49,63983774,74315],[50,65147116,67862],[149,180317909,207614]]){
  await boss.nth(i).focus();await page.keyboard.press('Enter');
  assert.equal(Number((await page.locator('#boss-total-hp').innerText()).replaceAll(',','')),hp);
  assert.equal(Number((await page.locator('#boss-total-points').innerText()).replace(/[^\d]/g,'')),points);
  assert.equal((await page.locator('#boss-total-hp-label').innerText()).includes('推算'),i>=15);
  await page.keyboard.press('Escape');
 }
 for(const [i,score] of [[4,32677],[9,93706],[14,218310],[44,1542159],[49,1870955]]){
  await page.locator('#target-score').fill(String(score));await page.locator('#locate-score').click();
  assert.equal((await cfg()).scoreMarker,score);
 }
 console.log('PASS S3-1 HP and full scores in Boss dialogs; R4 and R5 linear step, R4 label, 5 round-end totals, all 150 waves.');
}finally{await browser.close();}
