// The save and assertion handlers share a reader for labelled inputs and visible text.
import { control } from '../dom.ts';
import { sensitive } from '../settings.ts';
import { Blocked, left, type Handler, type Job } from '../types.ts';

// Never turn a credential into reusable business data or report content.
export async function readField(job:Job,name:string) {
  if (sensitive(name)) throw new Blocked('Protected field');
  const field=await control(job,'field',name);
  const kind=await field.evaluate(e=>e.matches('input[type=password],input[type=hidden],[data-private]')?'protected':
    e.matches('input,textarea,select')?'input':'text',undefined,{timeout:left(job)});
  if (kind==='protected') throw new Blocked('Protected field');
  const read=async()=>kind==='input' ? field.inputValue({timeout:left(job)}) : field.innerText({timeout:left(job)});
  return read;
}

// Store the ID only in this scenario, not in the browser or a global object.
export const save:Handler=async job=>{
  const [field,key]=job.action.args;
  if (!/^[A-Za-z_]\w*$/.test(key) || key==='PASSWORD') throw new Blocked('Invalid variable name');
  const read=await readField(job,field);
  const value=(await read()).trim();
  if (!value) throw new Blocked('Cannot save an empty value');
  job.state.vars.set(key,value);
  job.result.actual=value;
};
