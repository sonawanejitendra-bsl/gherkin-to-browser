// execute.ts routes a Then field check here. Only a verified mismatch is Failed.
import { setTimeout as pause } from 'node:timers/promises';
import { guard } from '../scope.ts';
import { Mismatch, type Handler, type Job } from '../types.ts';
import { readField } from './save.ts';

// Poll only the read, never the earlier click. A read error goes back as Blocked.
export async function compare(job:Job,read:()=>Promise<string>,expected:string) {
  job.result.expected=expected;
  for (;;) {
    guard(job.state);
    const value=(await read()).trim();
    job.result.actual=value;
    if (value===expected.trim()) return;
    // Leave a small margin to save evidence before the scenario timeout.
    const remaining=job.deadline-Date.now();
    if (remaining<=100) throw new Mismatch('Expected and actual values differ');
    await pause(Math.min(150,remaining-80));
  }
}

// Scope the comparison to the requested field, not all text on the page.
export const assertField:Handler=async job=>{
  const [name,expected]=job.action.args;
  await compare(job,await readField(job,name),expected);
};
