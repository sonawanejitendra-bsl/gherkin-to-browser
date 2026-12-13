// Batch installs one listener per test. execute.ts routes native and in-page dialogs here.
import { setTimeout as pause } from 'node:timers/promises';
import { control, unique, untilFound } from '../dom.ts';
import { allowed } from '../settings.ts';
import { scope } from '../scope.ts';
import { Blocked, Mismatch, left, type Handler, type ScenarioState } from '../types.ts';
import { clickOnce } from './click.ts';
import { compare } from './assert.ts';

// A native dialog freezes the page, so answer it inside the listener, not after click().
export function listenForDialogs(s:ScenarioState) {
  s.context.on('dialog',d=>{
    const exp=s.dialog;
    const kind=d.type();
    const valid=exp && !exp.seen && exp.page===d.page() && allowed(exp.page.url()) &&
      (exp.op==='prompt' ? kind==='prompt' :
        exp.op==='dismiss' ? ['confirm','prompt'].includes(kind) : ['alert','confirm'].includes(kind));
    if (!valid || !exp || s.problem) {
      // Cancel unexpected requests and make the scenario non-passing.
      s.problem='Unexpected or wrong-kind browser dialog';
      void d.dismiss().catch(()=>{ /* The tab may already be closing. */ });
      return;
    }
    exp.seen=true;
    s.lastMessage=d.message();
    exp.done=(exp.op==='dismiss'?d.dismiss():d.accept(exp.input)).catch(()=>{
      s.problem='Dialog response could not be confirmed';
    });
  });
}

// In-page popups are ordinary controls. Native messages are remembered for one step only.
export const dialog:Handler=async job=>{
  const {state:s,action:{op,args}}=job;
  if (op==='message') {
    if (job.previousMessage===undefined) throw new Blocked('No preceding browser dialog');
    job.result.actual=job.previousMessage;
    job.result.expected=args[0];
    if (job.previousMessage!==args[0]) throw new Mismatch('Dialog message differed');
    return;
  }
  if (op==='modal' || op==='modalText') {
    const name=op==='modal'?args[1]:args[0];
    const area=scope(s);
    const box=await untilFound(job,()=>unique(area.getByRole('dialog',{name,exact:true})
      .or(area.getByRole('alertdialog',{name,exact:true}))));
    job.result.method='role';
    if (op==='modalText') {
      await compare(job,()=>box.innerText({timeout:left(job)}),args[1]);
    } else {
      if (!['OK','Yes','Cancel'].includes(args[0])) throw new Blocked('Unsupported dialog button');
      const button=await untilFound(job,()=>unique(box.getByRole('button',{name:args[0],exact:true})));
      job.result.dialog=args[0];
      await clickOnce(job,button);
    }
    return;
  }
  const target=await control(job,'button',args[0]);
  // The response is valid only during this triggering step.
  s.dialog={page:s.page,op,seen:false,input:op==='prompt'?args[1]:undefined};
  try {
    await clickOnce(job,target);
    while (!s.dialog.seen && !s.problem) await pause(Math.min(30,left(job)));
    await s.dialog.done;
    if (s.problem || !s.dialog.seen) throw new Blocked('No matching browser dialog');
    job.result.dialog=op;
    job.result.message=s.lastMessage;
  } finally {
    s.dialog=undefined;
  }
};
