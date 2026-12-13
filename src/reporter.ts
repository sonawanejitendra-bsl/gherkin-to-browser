// Playwright calls this reporter once per batch. It publishes only our sanitised attachments.
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import type { FullConfig, FullResult, Reporter, Suite, TestCase, TestResult } from '@playwright/test/reporter';
import { root, settings, local } from './settings.ts';
import { folderId, inputs } from './inputs.ts';
import type { Input, Status, StepResult } from './types.ts';
import { blank } from './runStep.ts';
import { safeResult } from './evidence.ts';
import { featurePage, home } from './views.ts';

export interface FileReport {
  id:string; folder:string; scenario:string; status:Status; reason:string;
  durationMs:number; retries:number; model:boolean; steps:StepResult[];
}
export interface Summary {
  id:string; start:string; end:string; durationMs:number; browser:string; mode:string;
  retryLimit:number; site:string; files:Omit<FileReport,'steps'>[];
  counts:Record<Status,number>; result:string; warnings:string[];
}

// Create fresh directories. Do not follow a pre-existing link into another report.
function newFolder(parent:string,part:string) {
  if (!/^[a-z0-9-]+$/i.test(part)) throw Error('Invalid report folder');
  const path=join(parent,part);
  mkdirSync(path,{mode:0o700});
  return path;
}

// On Windows, mkdir mode alone does not set permissions. Protect only our new, empty run folder.
function privateRun(parent:string,id:string) {
  const dir=newFolder(parent,id);
  if (process.platform==='win32') {
    // Use the run account's numeric ID so localised account names do not affect the rule.
    const account=execFileSync('whoami.exe',['/user','/fo','csv','/nh'],{encoding:'utf8',windowsHide:true});
    const sid=account.match(/S-1-\d+(?:-\d+)+/i)?.[0];
    if (!sid) throw Error('Cannot identify report owner');
    // Files and subdirectories inherit this rule. Stop before writing evidence if it fails.
    execFileSync('icacls.exe',[dir,'/inheritance:r','/grant:r',`*${sid}:(OI)(CI)F`],
      {stdio:'ignore',windowsHide:true,timeout:5000});
  }
  return dir;
}

// Only fixed report names and generated step image names may be written.
export function write(folder:string,name:string,content:string|Buffer) {
  if (!/^(index\.html|run\.json|feature\.html|steps\.json|step-\d+\.png)$/.test(name)) throw Error('Invalid report filename');
  writeFileSync(join(folder,name),content,{flag:'wx',mode:0o600});
}

// Use the plan as the skeleton, including all instructions not reached after a failure.
function assemble(id:string,input:Input,result:TestResult|undefined,dir:string):FileReport {
  const folder=folderId(id);
  const dest=newFolder(dir,folder);
  const file:FileReport={id,folder,scenario:'',status:'Unfinished',reason:'No complete test result',
    durationMs:result?.duration??0,retries:0,model:false,steps:[]};
  if ('issue' in input) {
    file.reason=input.issue+(input.line?` (line ${input.line})`:'');
    if (!input.technical && result?.status==='skipped' && result.annotations.some(a=>a.type==='invalid-format'))
      file.status='Skipped';
  } else {
    const {plan}=input;
    file.scenario=plan.scenario;
    for (const step of plan.steps) {
      const body=result?.attachments.find(a=>a.name===`line-${step.line}`)?.body;
      const row:StepResult=body?JSON.parse(body.toString('utf8')):safeResult(blank(step));
      if (row.image) {
        // Never copy an arbitrary attachment path supplied by a test.
        const image=result?.attachments.find(a=>a.name===row.image && a.contentType==='image/png')?.body;
        if (!image) throw Error('Missing picture attachment');
        write(dest,row.image,image);
      }
      file.steps.push(row);
      file.retries+=Math.max(0,row.lookups-1);
      file.model ||= row.route==='ai'||row.route==='mix';
    }
    const stopped=file.steps.find(s=>s.status==='Failed'||s.status==='Blocked');
    if (result?.status==='passed' && file.steps.length && file.steps.every(s=>s.status==='Passed')) {
      file.status='Passed'; file.reason='All required steps and checks passed';
    } else if (result?.status==='failed' && stopped) {
      file.status=stopped.status==='Failed'?'Failed':'Blocked';
      file.reason=stopped.reason;
    } else if (result?.status==='failed' && result.annotations.some(a=>a.type==='blocked')) {
      file.status='Blocked'; file.reason='Unexpected window or dialog';
    } else file.reason=result?.status==='timedOut'?'Scenario timed out':'Interrupted or technical error';
  }
  write(dest,'steps.json',JSON.stringify(file,null,2));
  write(dest,'feature.html',featurePage(file));
  return file;
}

// Playwright ignores thrown reporter errors, so explicitly return a failing batch status.
export default class QAReporter implements Reporter {
  private selected = new Set<string>();
  private tests = new Map<string,TestResult>();
  private planned:ReturnType<typeof inputs>=[];
  private errors=false;
  private listing=process.argv.includes('--list');

  // Declare our own short console output, without Playwright's raw exception logs.
  printsToStdio(){return true;}

  // Listing and filtered runs should not pretend other files were executed.
  onBegin(_config:FullConfig,suite:Suite) {
    this.selected=new Set(suite.allTests().map(t=>t.title));
    if (this.listing) {
      console.log([...this.selected].join('\n'));
      return;
    }
    try {
      const filtered=process.argv.some(v=>/^(--grep|-g|--grep-invert|--last-failed|--shard)(=|$)/.test(v));
      this.planned=inputs().filter(x=>!filtered || this.selected.has(x.fileId));
    } catch {this.errors=true;}
  }

  // Mark engine problems without leaking a browser URL or exception body.
  onError(){this.errors=true;console.error('Playwright setup or runtime error. Check settings and browser availability.');}

  // Rendering is deferred so that parallel completions never change the input order.
  onTestEnd(test:TestCase,result:TestResult){this.tests.set(test.title,result);}

  // Reconcile the manifest and publish the offline dashboard as the final file.
  async onEnd(result:FullResult):Promise<{status:'failed'}|void> {
    if (this.listing) return;
    try {
      const id=process.env.QA_RUN_ID!;
      const reports=resolve(root,'reports');
      mkdirSync(reports,{recursive:true,mode:0o700});
      if (realpathSync(reports).toLowerCase()!==reports.toLowerCase()) throw Error('Linked report directory');
      const dir=privateRun(reports,id);
      const counts:Record<Status,number>={Passed:0,Failed:0,Blocked:0,Skipped:0,Unfinished:0};
      const warnings:string[]=[];
      if (this.errors) warnings.push('A technical error occurred.');
      const files=this.planned.map(({fileId,input})=>{
        if (!this.tests.has(fileId)) warnings.push(`Missing result: ${fileId}`);
        const {steps:_,...file}=assemble(fileId,input,this.tests.get(fileId),dir);
        counts[file.status]++;
        console.log(`${file.status} | ${file.id} | ${file.reason}`);
        return file;
      });
      if (!files.length) warnings.push('No feature files found');
      else if (counts.Skipped===files.length) warnings.push('No scenarios ran');
      const incomplete=warnings.length>0 || counts.Unfinished>0 || result.status==='interrupted' || result.status==='timedout';
      const passed=!incomplete && result.status==='passed' && counts.Passed===files.length;
      const run:Summary={id,start:result.startTime.toISOString(),end:new Date().toISOString(),
        durationMs:Math.round(result.duration),browser:settings.BROWSER,mode:settings.EXECUTION_MODE,
        retryLimit:settings.RETRY_COUNT,site:local?'Local fixtures':new URL(settings.BASE_URL).origin,
        files,counts,warnings,result:incomplete?'Incomplete':passed?'All passed':'Needs review'};
      write(dir,'run.json',JSON.stringify(run,null,2));
      write(dir,'index.html',home(run));
      console.log(...warnings,run.result,join(dir,'index.html'));
      if (!passed) return {status:'failed'};
    } catch {
      console.error('QA report not complete. Check attachments and local output permissions.');
      return {status:'failed'};
    }
  }
}
