// The worker attaches only approved data. The reporter reuses the same masking on unrun lines.
import type { TestInfo } from '@playwright/test';
import { cssValue, guard } from './scope.ts';
import { local, settings } from './settings.ts';
import type { ScenarioState, StepResult } from './types.ts';

// Quoted values are private by default on a real site, even on an assertion failure.
export function safeResult(original:StepResult, privateScreen=!local):StepResult {
  const policy=settings.EVIDENCE;
  const r={...original};
  const sensitive=policy.SENSITIVE_FIELDS.some(field=>r.text.toLowerCase().includes(field.toLowerCase()));
  const hide=privateScreen || !policy.SHOW_VALUES || sensitive || r.text.includes('{{PASSWORD}}') ||
    (!local && /\bI open ".*[?#]/.test(r.text));
  if (hide) {
    r.text=r.text.split(' ')[0]+' [private step]';
    r.frame='[private]';
    if (r.expected!==undefined) r.expected='[masked]';
    if (r.actual!==undefined) r.actual='[masked]';
    if (r.message!==undefined) r.message='[masked]';
  }
  return r;
}

// Approve the whole view, including every embedded document, not just the active frame.
function reviewed(state:ScenarioState) {
  try {
    guard(state);
    return state.page.frames().every(frame=>{
      const url=new URL(frame.url());
      return local || (!url.search && !url.hash && settings.EVIDENCE.APPROVED_PATHS.includes(url.pathname));
    });
  } catch {return false;}
}

// Screenshots are an explicit opt-in. Withhold when a page cannot be safely masked.
async function picture(state:ScenarioState, r:StepResult, info:TestInfo) {
  const policy=state.settings.EVIDENCE;
  if (!policy.SCREENSHOTS || !policy.SHOW_VALUES || state.privateScreen || !reviewed(state) ||
      r.text.endsWith('[private step]')) {
    r.withheld='Privacy policy: image not approved for this screen';
    return;
  }
  try {
    guard(state);
    const page=state.page;
    const documents=page.frames().map(f=>f.url());
    // Include all loaded frames in the masking policy, not just the active one.
    const mask=page.frames().flatMap(frame=>[
      frame.locator('input[type=password], [data-private]'),
      ...policy.SENSITIVE_FIELDS.flatMap(field=>[
        frame.getByLabel(field,{exact:true}),frame.getByTestId(field),
        frame.locator(`[name="${cssValue(field)}" i]`)
      ])
    ]);
    const bytes=await page.screenshot({mask,maskColor:'#162844',timeout:3000});
    // Never attach an image if the page changed during capture.
    if (!reviewed(state) || JSON.stringify(documents)!==JSON.stringify(page.frames().map(f=>f.url())))
      throw Error('Document changed');
    const name=`step-${String(r.line).padStart(2,'0')}.png`;
    await info.attach(name,{body:bytes,contentType:'image/png'});
    r.image=name;
  } catch { r.withheld='Page unavailable or masking could not be verified'; }
}

// Await the attachment before leaving the test step. Never attach raw browser errors.
export async function evidence(state:ScenarioState, original:StepResult, info:TestInfo) {
  const result=safeResult(original,state.privateScreen || (!local && !reviewed(state)));
  await picture(state,result,info);
  // An unsolicited popup during capture also invalidates a seemingly successful action.
  if (state.problem) {
    result.status='Blocked';
    result.reason=state.problem;
  }
  await info.attach(`line-${result.line}`,{body:Buffer.from(JSON.stringify(result)),contentType:'application/json'});
  return result;
}
