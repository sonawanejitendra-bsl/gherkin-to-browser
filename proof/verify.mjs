// npm.cmd run proof: exercise the actual Playwright CLI and inspect its offline reports.
// No live site, model or real password is used. Non-passing batches are intentional.
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { chromium } from '@playwright/test';
import { write } from '../src/reporter.ts';
import { allowed, inside, root } from '../src/settings.ts';

// Store temporary input copies separately so a proof run never alters features/.
const temp=mkdtempSync(join(import.meta.dirname,'.temp-'));
const config={
  BASE_URL:'fixtures/',BROWSER:'chrome',HEADLESS:true,STEP_TIMEOUT_SEC:2,SCENARIO_TIMEOUT_SEC:35,
  PASSWORD_REF:'env:QA_FIXTURE_PROOF',COMPLETE_TABLES:['Policies'],
  EVIDENCE:{SCREENSHOTS:true,SHOW_VALUES:true,SENSITIVE_FIELDS:['Private note','Password']},
  TARGETS:{Status:{testId:'status'},Legacy:{htmlName:'ref"code'}}
};
const marker='Synthetic-'+randomUUID();
const cli=join(root,'node_modules','@playwright','test','cli.js');

// Each case is a real standalone English feature unless explicitly marked malformed.
function feature(steps,page='controls.html') {
  return `Feature: Proof\n  Scenario: Local check\n    Given I open "${page}"\n    ${steps.join('\n    ')}\n`;
}
const status='Then the "Status" equals "Waiting"';
const positive=feature([status]);
const mixed={
  '01-good':['Passed',positive],
  '02-invalid':['Skipped','This is not Gherkin'],
  '03-good':['Passed',positive],
  '04-unreadable':['Unfinished',Buffer.from([255,255,255])],
  '05-fallback':['Passed',feature([
    'When I type "QA" into "Username" using HTML name "userName"',
    'Then the "Username" equals "QA" using HTML name "userName"',
    'When I type "Two" into "Legacy"','Then the "Legacy" equals "Two"',
    'And the "Status" equals "Waiting" using HTML name "repeated"'])],
  '06-duplicate-name':['Blocked',feature(['When I type "Q" into "X" using HTML name "repeated"',status])],
  '07-duplicate-role':['Blocked',feature(['When I click "Same" using HTML name "onlyOne"',status])],
  '08-no-variable':['Blocked',feature(['Then the "Status" equals "{{policyNo}}"'])],
  '09-wrong-status':['Failed',feature(['Then the "Status" equals "Pending"'],'details.html')],
  '10-wrong-record':['Failed',feature(['Then the "Policy number" equals "PA-100284"','And the "Status" equals "Issued"'],'details.html?wrong')],
  '11-two-issued':['Passed',feature(['Then the "Status" column equals "Issued"'],'search.html')],
  '12-missing-key':['Blocked',feature(['When I open the row where "Policy number" equals "PA-99"',status],'search.html')],
  '13-duplicate-key':['Blocked',feature(['When I open the row where "Policy number" equals "PA-100284"',status],'search.html?duplicate')],
  '14-partial':['Blocked',feature(['When I open the row where "Policy number" equals "PA-100284"',status],'search.html?partial')],
  '15-unsupported':['Blocked',feature(['When I drag "<b>demo</b>"',status])],
  '16-retry':['Passed',feature(['When I click "Start timer"','And I click "Delayed"','Then the "Status" equals "Clicks: 1"'])],
  '17-unexpected':['Blocked',feature(['When I click "Confirm"',status])],
  '18-missing-dialog':['Blocked',feature(['When I click "No popup" and accept the dialog',status])],
  '19-wrong-kind':['Blocked',feature(['When I click "Ask" and accept the dialog',status])],
  '20-two-children':['Blocked',feature(['When I click "Two children" and switch to the new window',status])],
  '21-no-child':['Blocked',feature(['When I click "No popup" and switch to the new window',status])],
  '22-memory':['Passed',feature(['When I click "Confirm" and dismiss the dialog','Then the browser dialog message equals "Continue?"','And the "Status" equals "Cancelled"'])],
  '23-modal':['Passed',feature(['When I click "Show question"','Then the "Confirm" dialog text equals "Yes Cancel OK"'])],
  '24-private':['Passed',feature(['When I type "{{PASSWORD}}" into "Password"',status])],
  '25-bad-page':['Blocked',feature([status],'../package.json')],
  '26-no-then':['Skipped',feature(['When I click "Ask"'])],
  '27-alert':['Passed',feature(['When I click "Message" and accept the dialog','Then the browser dialog message equals "Information"'])],
  '28-no-frame':['Blocked',feature(['When I switch to the frame "missing"',status])],
  '29-direct-row':['Passed',feature(['When I open the row where "Policy number" equals "PA-100284"','Then the "Policy number" equals "PA-100284"'],'search.html')],
  '30-deferred':['Blocked',feature(['When I click "Confirm" and dismiss the dialog','And I click "No popup"','Then the browser dialog message equals "Continue?"'])],
  '31-blank':['Blocked',feature(['When I save the "Notes" as "blank"',status])],
  '32-partial-check':['Blocked',feature(['Then the "Status" column equals "Unknown"'],'search.html?partial')],
  '33-absent':['Failed',feature(['Then the "Status" column equals "Issue"'],'search.html')],
  '34-case':['Passed',feature(['When I type "Example" into "Notes" using HTML name "repeated"','Then the "Notes" equals "Example"'])],
  '35-private':['Passed',feature([`When I type "${marker}" into "Private note"`,status])],
  '36-closed':['Blocked',feature(['When I return to the previous window',status])],
  '37-duplicate-frame':['Blocked',feature(['When I switch to the frame "same"',status],'limits.html')],
  '38-outside-frame':['Blocked',feature([status],'limits.html?outside')],
  '39-outside-child':['Blocked',feature(['When I click "Outside" and switch to the new window',status],'limits.html')],
  '40-outside-redirect':['Blocked',feature([status],'limits.html?redirect')],
  // An explicitly labelled display group is not one of the supported field roles.
  '41-label':['Passed',feature(['Then the "Review summary" equals "Approved" using HTML name "repeated"'])],
  '42-missing-field':['Blocked',feature(['Then the "Missing" equals "X"'])],
  '43-step-table':['Blocked',feature(['When I click "Confirm"\n      | field |\n      | value |',status])],
  '44-extra-dialog':['Blocked',feature(['When I click "Two dialogs" and accept the dialog',status])],
  '45-alert-cancel':['Blocked',feature(['When I click "Message" and dismiss the dialog',status])],
  '46-frame-child':['Passed',feature(['When I switch to the frame "customer" then "actions"',
    'And I click "Open child" and switch to the new window','Then the "Status" equals "Issued"',
    'When I return to the previous window','Then the "Status" equals "Main page"'],'frames.html')]
};

// Spawn the same CLI as the scenario script, with isolated inputs and a known report ID.
function batch(label,cases,patch={},setupError=false) {
  const folder=join(temp,label);
  mkdirSync(folder);
  for (const [id,[,source]] of Object.entries(cases))
    writeFileSync(join(folder,id+'.feature'),source);
  const settings=join(temp,label+'.json');
  writeFileSync(settings,JSON.stringify({...config,...patch}));
  const id=randomUUID();
  const r=spawnSync(process.execPath,[cli,'test'],{
    cwd:root,encoding:'utf8',timeout:240000,
    env:{...process.env,QA_SETTINGS:settings,QA_FEATURES:folder,QA_RUN_ID:id,QA_FIXTURE_PROOF:marker}
  });
  assert(!r.error,r.error?.message);
  assert(!r.stdout.includes(marker) && !r.stderr.includes(marker),'Private data appeared in console');
  const dir=join(root,'reports',id);
  if (setupError) {
    assert.notEqual(r.status,0);
    assert.match(r.stderr+r.stdout,setupError);
    return;
  }
  console.log(r.stdout);
  assert.equal(r.status,1,`Expected non-success for ${label}`);
  const run=JSON.parse(readFileSync(join(dir,'run.json'),'utf8'));
  assert.equal(run.files.length,Object.keys(cases).length);
  const steps={};
  const dashboard=readFileSync(join(dir,'index.html'),'utf8');
  for (const file of run.files) {
    const key=file.id.replace('.feature','');
    assert.equal(file.status,cases[key][0],`${key}: ${file.reason}`);
    assert.equal(file.model,false);
    assert(dashboard.includes(file.folder+'/feature.html'));
    const report=join(dir,file.folder);
    const html=readFileSync(join(report,'feature.html'),'utf8');
    const json=readFileSync(join(report,'steps.json'),'utf8');
    assert(![html,json,dashboard,JSON.stringify(run)].some(x=>x.includes(marker)));
    const rows=steps[key]=JSON.parse(json).steps;
    if (key==='15-unsupported') assert(html.includes('&lt;b&gt;demo&lt;/b&gt;') && !html.includes('<b>demo</b>'));
    if (file.status==='Skipped') assert(!rows.length && !html.includes('<img'));
    for (const step of rows) {
      if (step.image) assert(readFileSync(join(report,step.image)).length>100);
      else assert(step.withheld || step.status==='Not run');
    }
  }
  return {steps,run,dir};
}

// Open the dashboard like QA does and follow an evidence link for each label.
async function review({dir,run}) {
  const browser=await chromium.launch({channel:'chrome'});
  try {
    const page=await browser.newPage();
    for (const label of ['Passed','Failed','Skipped','Blocked','Unfinished']) {
      const file=run.files.find(f=>f.status===label);
      await page.goto(pathToFileURL(join(dir,'index.html')).href);
      assert.equal(await page.locator('tbody tr').count(),run.files.length);
      await page.locator(`tbody a[href="${file.folder}/feature.html"]`).click();
      assert.equal(await page.locator('main > .tag').innerText(),label);
      assert.equal(await page.locator('article').count(),JSON.parse(readFileSync(join(dir,file.folder,'steps.json'),'utf8')).steps.length);
      for (const img of await page.locator('img').all()) {
        await img.scrollIntoViewIfNeeded();
        await img.evaluate(i=>i.decode());
      }
    }
  } finally {await browser.close();}
}

try {
  assert.throws(()=>write(temp,'../outside.txt','never'));
  assert.throws(()=>inside(temp,join(root,'package.json')));
  assert(!allowed(pathToFileURL(join(root,'package.json')).href));
  batch('missing-model',{valid:['Passed',positive]}, {EXECUTION_MODE:'mix'},/MODEL settings required/);
  batch('uppercase',{}, {EXECUTION_MODE:'DOM'},/Invalid run setting: EXECUTION_MODE/);
  batch('retry-limit',{}, {RETRY_COUNT:2},/Invalid run setting: RETRY_COUNT/);
  assert(batch('empty',{}).run.warnings.includes('No feature files found'));
  assert(batch('all-skipped',{invalid:['Skipped','Bad input']}).run.warnings.includes('No scenarios ran'));
  const noRetry=batch('retry-off',{'missing':['Blocked',feature(['When I click "Missing"',status])]}, {RETRY_COUNT:0});
  assert.equal(noRetry.steps.missing[1].lookups,1);
  const result=batch('mixed',mixed);
  const steps=result.steps;
  assert.equal(steps['16-retry'][2].lookups,2);
  assert.equal(steps['12-missing-key'][1].lookups,2);
  assert.equal(steps['05-fallback'][1].lookups,1);
  assert.equal(steps['05-fallback'][1].method,'HTML name');
  assert.equal(steps['05-fallback'].at(-1).method,'test ID');
  assert.equal(steps['34-case'][1].method,'role');
  assert.equal(steps['41-label'][1].method,'label');
  assert.equal(steps['10-wrong-record'][2].status,'Not run');
  assert.equal(steps['10-wrong-record'][1].actual,'PA-100283');
  assert.equal(steps['10-wrong-record'][1].expected,'PA-100284');
  assert.equal(steps['09-wrong-status'][1].actual,'Issued');
  assert.equal(steps['09-wrong-status'][1].expected,'Pending');
  assert.equal(result.run.mode,'dom');
  for (const key of ['38-outside-frame','39-outside-child','40-outside-redirect']) {
    assert(steps[key].find(s=>s.status==='Blocked').withheld);
  }
  assert(steps['24-private'][1].withheld);
  assert(steps['35-private'][1].withheld);
  await review(result);
  console.log(`Verified ${result.run.files.length} mixed inputs, retry-off and model preflight.`);
} finally {
  // Only discard this test's temporary synthetic inputs. Keep all QA reports.
  rmSync(temp,{recursive:true,force:true});
}
