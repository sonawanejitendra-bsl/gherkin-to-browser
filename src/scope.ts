// The batch installs these checks before navigation. Handlers ask for the current page or frame.
import type { FrameLocator, Locator, Page } from '@playwright/test';
import { allowed, mapped } from './settings.ts';
import { Blocked, left } from './types.ts';
import type { Job, ScenarioState } from './types.ts';

export type Scope = Page | FrameLocator | Locator;

// Hex-escape every character, including quotes, so a name stays one CSS string.
export function cssValue(text: string) {
  if (!text.trim() || text.includes('\0')) throw new Blocked('Invalid control name');
  return [...text].map(c=>'\\'+c.codePointAt(0)!.toString(16)+' ').join('');
}

// Only inspect the approved documents; a blank initial tab is not a test page.
export function guard(s: ScenarioState) {
  if (s.problem) throw new Blocked(s.problem);
  if (s.page.isClosed() || !allowed(s.page.url()) ||
      s.page.frames().some(f=>!allowed(f.url())))
    throw new Blocked('Page or frame unavailable or outside approved site');
}

// A fresh chain avoids retaining browser elements across navigations.
export function scope(s: ScenarioState): Page | FrameLocator {
  guard(s);
  let target: Page | FrameLocator = s.page;
  for (const name of s.frames) target=target.frameLocator(`iframe[name="${cssValue(name)}"]`);
  return target;
}

// Generate a step-local signal when an unexpected document or page appears.
export async function watch(s: ScenarioState) {
  const context=s.context;
  // A context route also covers the initial navigation of child pages.
  await context.route('**/*', async route=>{
    const r=route.request();
    if (r.isNavigationRequest() && !allowed(r.url())) {
      s.problem='Navigation outside approved site';
      await route.abort();
    } else await route.continue();
  });
  // Track later changes, including redirects not seen by the route.
  function observe(p:Page) {
    p.on('framenavigated',frame=>{
      if (frame.url()!=='about:blank' && !allowed(frame.url())) s.problem='Unapproved document';
      if (p===s.page && frame===p.mainFrame()) s.frames=[];
    });
  }
  observe(s.page);
  context.on('page',child=>{
    observe(child);
    if (!s.expectingChild) s.problem='Unexpected or extra child window';
    else {
      s.openers.set(child,s.expectingChild);
      s.names.set(child,`Child ${s.openers.size}`);
      s.expectingChild=undefined;
    }
  });
}

// Wait for the document and any application-specific test ID marking readiness.
export async function ready(job: Job, page: Page, expected?: string) {
  await page.waitForURL(expected ? u=>u.href===expected : u=>u.href!=='about:blank',
    // DOMContentLoaded alone can leave nested frames with an empty URL.
    {waitUntil:'load', timeout:left(job)});
  if (!allowed(page.url())) throw new Blocked('Unapproved destination');
  const marker=mapped(job.state.settings.READY,new URL(page.url()).pathname);
  if (marker) await page.getByTestId(marker).waitFor({state:'visible',timeout:left(job)});
}
