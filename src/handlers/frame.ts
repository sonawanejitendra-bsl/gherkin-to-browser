// execute.ts changes the current named frame path here. No stored frame elements are reused.
import { unique, untilFound } from '../dom.ts';
import { cssValue, scope } from '../scope.ts';
import { left, type Handler } from '../types.ts';

// Start every explicit frame path at the current window's main document.
export const frame:Handler=async job=>{
  const {state,action}=job;
  state.frames=[];
  if (action.op==='main') return;
  for (const name of action.args) {
    // Resolve each level independently so a missing inner frame cannot select its parent.
    const area=scope(state);
    const selector=`iframe[name="${cssValue(name)}"]`;
    const element=await untilFound(job,()=>unique(area.locator(selector)));
    await element.waitFor({state:'visible',timeout:left(job,true)});
    await area.frameLocator(selector).locator('body').waitFor({state:'attached',timeout:left(job,true)});
    state.frames.push(name);
    job.result.method='HTML name';
  }
};
