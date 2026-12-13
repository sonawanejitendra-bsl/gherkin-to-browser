// execute.ts calls this handler for an explicit popup or return-to-opener step.
import { control } from '../dom.ts';
import { guard, ready } from '../scope.ts';
import { Blocked, left, type Handler } from '../types.ts';
import { clickOnce } from './click.ts';

// Keep each parent in the same test context; a second child cannot overwrite the first.
export const windowStep:Handler=async job=>{
  const {state:s,action}=job;
  if (action.op==='back') {
    const parent=s.openers.get(s.page);
    if (!parent || parent.isClosed()) throw new Blocked('No open parent window');
    s.page=parent;
    s.frames=[];
    guard(s);
    await parent.bringToFront();
    return;
  }
  const target=await control(job,'button',action.args[0]);
  const opener=s.page;
  s.expectingChild=opener;
  try {
    // Start listening before the click. A separate context monitor counts every page.
    const [child]=await Promise.all([
      opener.waitForEvent('popup',{timeout:left(job)}),
      clickOnce(job,target)
    ]);
    await ready(job,child);
    if (s.problem || s.openers.get(child)!==opener) throw new Blocked('Unexpected popup');
    s.page=child;
    s.frames=[];
    guard(s);
  } finally {
    s.expectingChild=undefined;
  }
};
