// execute.ts calls this handler for both checkbox sentences.
import { control } from '../dom.ts';
import { left, type Handler } from '../types.ts';

// Set the requested state; blindly toggling could undo a correct value.
export const check:Handler=async job=>{
  const box=await control(job,'check',job.action.args[0]);
  job.sent=true;
  await box.setChecked(job.action.op==='check',{timeout:left(job)});
};
