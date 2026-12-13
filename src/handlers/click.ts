// execute.ts and composite actions share one no-replay click.
import type { Locator } from '@playwright/test';
import { control } from '../dom.ts';
import { guard, ready } from '../scope.ts';
import { Blocked, left, type Job, type Handler } from '../types.ts';

// Mark the click as sent before waiting: a later timeout does not prove it failed.
export async function clickOnce(job:Job,target:Locator) {
  guard(job.state);
  if (job.sent) throw new Blocked('Click already attempted');
  const page=job.state.page;
  const before=page.url();
  job.sent=true;
  await target.click({timeout:left(job)});
  // When a click changes the page, apply the destination's readiness marker too.
  if (!page.isClosed() && page.url()!==before) await ready(job,page);
}

// Simple clicks never arm a native dialog or a popup.
export const click:Handler=async job=>{
  await clickOnce(job,await control(job,'button',job.action.args[0]));
};
