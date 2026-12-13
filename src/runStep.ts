// The batch calls this once per Gherkin line. It returns a result even if a control is missing.
import { interpret } from './dom.ts';
import { execute } from './execute.ts';
import { guard } from './scope.ts';
import { Blocked, Mismatch, Missing, type Job, type ScenarioState, type Step, type StepResult } from './types.ts';

// Keep all metadata together so a skipped remainder can still appear in the report.
export function blank(step:Step):StepResult {
  return {line:step.line,text:`${step.keyword} ${step.text}`,status:'Not run',route:'none',
    lookups:0,method:'n/a',durationMs:0,reason:'Previous step stopped the test',frame:'',window:''};
}

// Retry a missing locator once, never an action. One deadline covers both passes.
export async function runStep(step:Step,state:ScenarioState) {
  // Start with no success assumed. Only a completed handler can change this to Passed.
  const result=blank(step);
  // Include the time taken to understand the instruction, not just the browser wait.
  const started=Date.now();
  // Settings are in seconds. Playwright and Date.now() use milliseconds.
  const budget=state.settings.STEP_TIMEOUT_SEC*1000;
  // Give the next instruction just one chance to check the previous dialog.
  const previousMessage=state.lastMessage;
  state.lastMessage=undefined;
  // A model call changes this field only if the model is actually used.
  result.route='dom';
  try {
    // Turn a sentence into one known action and its data before touching the page.
    const action=interpret(step,state);
    // Both attempts share this job. sent protects a click or edit against replay.
    const job:Job={state,action,result,previousMessage,sent:false,
      deadline:started+budget,lookupDeadline:started+budget};
    // A popup or dialog may have arrived between instructions.
    if (state.problem) throw new Blocked(state.problem);
    // Only an open action can work before the first application page has loaded.
    if (action.op!=='open') guard(state);
    // Keep the second part of the budget for one optional fresh search.
    if (state.settings.RETRY_COUNT) job.lookupDeadline=started+Math.floor(budget/2);
    try {
      // execute.ts picks the handler. This file never calls click or fill.
      await execute(job);
    } catch (err) {
      // A duplicate, bad comparison or uncertain click is not a missing target.
      if (!(err instanceof Missing) || job.sent || result.route!=='dom' ||
          !state.settings.RETRY_COUNT || state.problem) throw err;
      // The report counts full searches, not each role or label checked.
      result.lookups=2;
      // Use only what is left of the original time limit.
      job.lookupDeadline=job.deadline;
      await execute(job);
    }
    // Verify the destination too: clicking a link can leave the approved site.
    guard(state);
    result.status='Passed';
    // Remove the placeholder reason set by blank().
    result.reason='';
  } catch (err) {
    // Playwright error text may include input data. Only expose our own controlled reasons.
    result.status=err instanceof Mismatch && !state.problem?'Failed':'Blocked';
    result.reason=state.problem ?? (err instanceof Blocked || err instanceof Mismatch ?
      err.message:'Action did not complete safely within the time limit');
  }
  // Capture the final position, so QA can see which tab and frame the evidence came from.
  result.durationMs=Date.now()-started;
  result.window=state.names.get(state.page) ?? 'Unknown';
  result.frame=state.frames.join(' / ') || 'Main';
  return result;
}
