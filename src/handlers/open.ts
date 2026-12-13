// execute.ts calls this handler to enter the approved application or local demo.
import { allowed, base } from '../settings.ts';
import { ready } from '../scope.ts';
import { Blocked, left, type Handler } from '../types.ts';

// Opening a document always starts at the top, outside any previous iframe.
export const open:Handler=async job=>{
  const {state,action}=job;
  const url=new URL(action.args[0],base).href;
  if (!allowed(url)) throw new Blocked('Destination not approved');
  state.frames=[];
  job.sent=true;
  const response=await state.page.goto(url,{waitUntil:'domcontentloaded',timeout:left(job)});
  if (response && !response.ok()) throw new Blocked('Application unavailable');
  await ready(job,state.page,url);
};
