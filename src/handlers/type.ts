// execute.ts uses this handler for text entry. Credentials never enter the saved-value map.
import { control } from '../dom.ts';
import { local, secret, sensitive } from '../settings.ts';
import { guard } from '../scope.ts';
import { Blocked, left, type Handler } from '../types.ts';

// Only the reserved token may fill a password input, never a plain text box.
export const type:Handler=async job=>{
  const [value,name]=job.action.args;
  const field=await control(job,'type',name);
  const password=value==='{{PASSWORD}}';
  const protectedInput=await field.evaluate(e=>e.matches('input[type=password]'),undefined,{timeout:left(job)});
  if (protectedInput) job.state.privateScreen=true;
  if (password !== protectedInput)
    throw new Blocked('Password field and placeholder must match');
  const s=job.state;
  if (sensitive(name) || await field.evaluate(e=>e.hasAttribute('data-private'),undefined,{timeout:left(job)}))
    s.privateScreen=true;
  const text=password ? secret(s.settings.PASSWORD_REF,local) : value;
  guard(s);
  job.sent=true;
  // If the page re-renders, a password must still resolve to a password input.
  if (password) await field.and(s.page.locator('input[type=password]')).fill(text,{timeout:left(job)});
  else await field.fill(text,{timeout:left(job)});
};
