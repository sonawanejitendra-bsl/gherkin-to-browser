// execute.ts uses this only for an ordinary HTML select.
import { control, unique, untilFound } from '../dom.ts';
import { left, type Handler } from '../types.ts';

// Select by label, not position. Duplicate labels are not a safe choice.
export const choose:Handler=async job=>{
  const [label,field]=job.action.args;
  const input=await control(job,'choose',field);
  const option=input.getByRole('option',{name:label,exact:true,includeHidden:true});
  await untilFound(job,()=>unique(option));
  job.sent=true;
  await input.selectOption({label},{timeout:left(job)});
};
