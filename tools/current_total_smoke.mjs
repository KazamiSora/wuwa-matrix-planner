import {seedTestPlans} from './seed_test_plans.mjs';
import assert from 'node:assert/strict';
import {readFile, mkdir} from 'node:fs/promises';
import os from 'node:os';import path from 'node:path';import {pathToFileURL} from 'node:url';
import {buildSeasonScores,getSeason} from '../season-config.js';
import {locateScore,packTeams} from '../score-axis.js';
const {chromium}=await import(pathToFileURL(path.join(os.homedir(),'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs')).href);
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const page=await browser.newPage({viewport:{width:1920,height:1080}}),errors=[];page.on('pageerror',error=>errors.push(error.message));
const example=JSON.parse(await readFile('tests/fixtures/demo.json','utf8'));
const url=process.env.MATRIX_URL||'http://127.0.0.1:4173';
const numeric=text=>Number(text.replace(/[^\d.-]/g,''));
async function check(amount,season='s2-phase3') {
  assert.equal(numeric(await page.locator('#current-total-value').innerText()), Math.round(amount*10)/10);
  const expected=locateScore(amount,buildSeasonScores(season).records);
  assert.equal(await page.locator('#current-total-position strong').innerText(),`R${expected.wave.round} ${expected.wave.name}`);
  const values=await page.locator('#current-total-progress .remaining-score-value').allTextContents();
  const consumed=expected.wave.full_kill_points-expected.remainingPoints;
  assert.ok(Math.abs(numeric(values[0])-consumed)<.051);
  assert.ok(Math.abs(numeric(values[1])-expected.remainingPoints)<.051);
  const percentages=await page.locator('.current-total-percent').allTextContents();
  assert.equal(percentages[0],`${(consumed/expected.wave.full_kill_points*100).toFixed(1)}%`);
  assert.equal(percentages[1],`${(expected.remainingPoints/expected.wave.full_kill_points*100).toFixed(1)}%`);
  assert.ok(Math.abs(numeric(percentages[0])+numeric(percentages[1])-100)<.11);
}
async function fixture(config) {
  await page.evaluate(config=>{localStorage.setItem('wuwa-matrix-plan-library-v1',JSON.stringify({version:1,activePlanId:'total-check',plans:[{id:'total-check',name:'总分验证',config}]}));},config);
  await page.reload(); await page.locator('#current-total-position strong').waitFor();
}
try {
 await mkdir('outputs',{recursive:true});await seedTestPlans(page);await page.goto(url);await page.locator('.team-bar').first().waitFor();
 await check(24000);
 assert.equal(await page.locator('.legend').count(),0);
 const heading=await page.locator('.current-total-heading').boundingBox();
 const details=await page.locator('.current-total-details').boundingBox();
 const controls=await page.locator('.timeline-toolbar > .view-controls').boundingBox();
 const summary=await page.locator('.current-total-summary').boundingBox();
 const controlLabel=await page.locator('.view-controls label').boundingBox();
 assert.ok(details.x>=heading.x+heading.width && details.y<heading.y+heading.height && details.y+details.height>heading.y);
 assert.ok(controls.y>=summary.y+summary.height && Math.abs(controlLabel.x-summary.x)<2);
 await page.locator('.timeline-toolbar').screenshot({path:'outputs/current-total-toolbar.png'});
 await page.locator('#team-score').fill('1w');await page.locator('#apply-team').click();await check(26000);
 await page.locator('#delete-team').click(); await page.locator('#confirm-delete-team').click();await check(16000);
 await page.reload();await page.locator('.team-bar').first().waitFor();await check(16000);
 const pending=structuredClone(example);pending.teams[0].score=0;pending.teams[0].needsScore=true;pending.teams=packTeams(pending.teams);
 await fixture(pending);await check(16000);assert.match(await page.locator('#current-total-pending').innerText(),/1 队待填/);
 await page.setViewportSize({width:390,height:844});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 await page.locator('.timeline-toolbar').screenshot({path:'outputs/current-total-mobile.png'});
 for(const amount of [0,4680,24887,3319829]){
  const config=structuredClone(example);config.maxRound=15;config.teams=amount?[{...config.teams[0],score:amount,startScore:0}]:[];
  await fixture(config);await check(amount);
  if(amount===24887)assert.match(await page.locator('#current-total-position').innerText(),/击杀奖励区/);
  if(amount===3319829)assert.match(await page.locator('#current-total-position').innerText(),/已完成全部血线/);
 }
 await page.setViewportSize({width:1440,height:1050});
 const outsideView=structuredClone(example);outsideView.maxRound=1;outsideView.teams=[{...outsideView.teams[0],score:100000,startScore:0}];
 await fixture(outsideView);await check(100000);
 await page.locator('#max-round').selectOption('1');await check(100000);
 const phase4={...structuredClone(example),towerId:18,matrixSeason:'s2-phase4',matrixVersion:'终焉矩阵S2-4（S2第四阶段）',staminaSeason:'s2-phase4'};
 await fixture(phase4);await check(24000,'s2-phase4');
 const counter=page.locator('#defeated-waves');
 const support=page.locator('#computing-support');
 await page.locator('#stamina-season').selectOption('s3-phase1');
 assert.ok(await counter.isHidden() && await support.isHidden());
 const season=getSeason('s3-phase1');
 const records=buildSeasonScores(season.id).records;
 const first=records[0].cumulative_points_after;
 const chest=records.find(w=>w.kill_bonus>0);
 const next=records.find(w=>w.round===chest.round+1);
 const old={...structuredClone(example),towerId:season.towerId,matrixSeason:season.id,
   matrixVersion:season.name,staminaSeason:season.id,planName:'S3 旧备份',maxRound:next.round};
 const saveKey='wuwa-matrix-plan-library-v1';
 const saved=()=>page.evaluate(k=>localStorage.getItem(k),saveKey);
 const count=async n=>assert.equal(await counter.innerText(),String(n));
 for(const [amount,n] of [[0,0],[first-1,0],[first,1],[chest.cumulative_points_after-1,4],
    [chest.cumulative_points_after,5],[next.cumulative_points_after,6]]){
   await fixture({...old,teams:amount?[{...example.teams[0],score:amount}]:[]});
   await check(amount,season.id);
   await count(n);
 }
 old.teams=packTeams([{...example.teams[0],score:first-2},{...example.teams[1],score:1},
   {...example.teams[2],score:0,needsScore:true}]);
 await page.locator('#import-file').setInputFiles({name:'legacy.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(old))});
 await page.waitForFunction(name=>document.querySelector('#plan-select').selectedOptions[0]?.textContent===name,old.planName);
 await count(0);
 assert.match(await page.locator('#current-total-pending').innerText(),/1 队待填/);
 assert.match(await page.locator('#wave-estimate-note').innerText(),/仅计已出分/);
 await page.locator('#team-score').fill(String(first-1));
 await page.locator('#apply-team').click();
 await check(first,season.id);await count(1);
 await page.locator('#stamina-season').selectOption('s2-phase4');
 await count(1);
 await page.reload();await page.locator('#quick-team:enabled').waitFor();
 await count(1);
 const stored=await saved();
 const library=JSON.parse(stored),active=library.plans.find(p=>p.id===library.activePlanId);
 assert.equal(active.config.staminaSeason,'s2-phase4');
 assert.equal(active.config.matrixSeason,season.id);
 assert.deepEqual(Object.keys(active.config).sort(),Object.keys({...old,disabledCharacterIds:[]}).filter(k=>k!=='planName').sort());
 await support.locator('summary').click();
 assert.match(await support.innerText(),/2 次.*3 名.*40%/s);
 assert.match(await support.innerText(),/待实测/);
 assert.equal(await support.locator('input,button,select').count(),0);
 assert.equal(await saved(),stored);
 await page.locator('.timeline-toolbar').screenshot({path:'outputs/s3-wave-summary.png'});
 const openSupport=()=>page.locator('#edit-support').click();
 const choose=name=>page.locator('#support-grid').getByRole('button',{name,exact:true});
 const apply=async names=>{
   for (const name of names) await choose(name).click();
   assert.ok(await page.locator('#save-support').isDisabled());
   await page.locator('#support-confirmed').check();
   await page.locator('#save-support').click();
   await page.locator('#support-dialog').waitFor({state:'hidden'});
 };
 await openSupport();
 assert.ok(await choose('守岸人').isDisabled());
 assert.equal(await choose('白芷').count(),0);
 await apply(['莉莉','安娜','露希尔']);
 await check(first,season.id);
 await page.reload();await page.locator('#quick-team:enabled').waitFor();
 assert.equal(await page.locator('#support-members img').count(),3);
 assert.ok(await page.locator('#team-circuit').isDisabled());
 await page.locator('#quick-team').click();
 assert.ok(await page.locator('.character-choice[aria-label="莉莉"]').isDisabled());
 await page.keyboard.press('Escape');
 await openSupport();await apply(['安娜','清宵']);
 await page.locator('.team-card').nth(1).click();
 await openSupport();
 assert.ok(await choose('莉莉').isDisabled());
 assert.ok(await choose('安娜').isEnabled());
 await apply(['安娜','折枝','珂莱塔']);
 await page.locator('.team-card').nth(2).click();
 assert.ok(await page.locator('#edit-support').isDisabled());
 await page.locator('.team-card').first().click();
 await openSupport();await page.locator('#remove-support').click();
 assert.ok(await page.locator('#team-circuit').isEnabled());
 await page.locator('#quick-team').click();
 assert.ok(await page.locator('.character-choice[aria-label="莉莉"]').isEnabled());
 await page.keyboard.press('Escape');
 await check(first,season.id);
 console.log('PASS support consent, roster and stamina exclusions, persistence, edit, removal, stage cap and manual score.');
 await page.setViewportSize({width:390,height:844});
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 console.log('PASS S3 waves, exact thresholds, pending previews, old JSON, independent stamina, read-only support, refresh and mobile.');
 assert.deepEqual(errors,[]);
 console.log('PASS: actual total, per-Boss points/percentages, pending exclusion, edit/delete/reload, zero/exact boundary/chest bonus/full completion, display-range independence, both seasons and mobile.');
}finally{await browser.close();}
