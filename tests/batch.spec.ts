// Playwright discovers one independent test per file. Add new actions in handlers, not here.
import { test } from '@playwright/test';
import { settings } from '../src/settings.ts';
import { inputs } from '../src/inputs.ts';
import { watch } from '../src/scope.ts';
import { listenForDialogs } from '../src/handlers/dialog.ts';
import { runStep } from '../src/runStep.ts';
import { evidence } from '../src/evidence.ts';
import type { ScenarioState } from '../src/types.ts';

// This outer loop registers tests. It does not run any browser steps yet.
for (const {fileId,input} of inputs()) {
  if ('issue' in input) {
    // Static skip: no browser fixture is requested for malformed input.
    // The reporter distinguishes a read problem from an invalid feature using this tag.
    const annotation={type:input.technical?'input-error':'invalid-format',
      description:JSON.stringify({fileId,reason:input.issue,line:input.line})};
    test.skip(fileId,{annotation},()=>{});
    continue;
  }
  // Only a valid plan reaches the callback that asks Playwright for a page.
  const {plan}=input;
  test(fileId,async({page,context},info)=>{
    // Playwright owns this fresh context. A child page shares it only within this test.
    const state:ScenarioState={page,context,settings,frames:[],vars:new Map(),
      names:new Map([[page,'Main']]),openers:new Map(),calls:0,privateScreen:false};
    try {
      // Listen first: a dialog can appear even on the first navigation.
      listenForDialogs(state);
      // All tabs in this test must respect the same approved destination.
      await watch(state);
      // A later step may need the page or value left by the one before it.
      for (const step of plan.steps) {
        // Safe labels prevent typed data appearing in Playwright's own progress messages.
        await test.step(`${step.keyword} line ${step.line}`,async()=>{
          // Keep the browser result in memory until the privacy rules are applied.
          const raw=await runStep(step,state);
          // Wait for evidence before allowing the next action to change the screen.
          const result=await evidence(state,raw,info);
          if (result.status!=='Passed') {
            // Throw only after evidence is attached. Playwright will continue the next file.
            info.annotations.push({type:result.status==='Failed'?'mismatch':'blocked',description:result.reason});
            throw new Error(result.reason);
          }
        });
      }
    } finally {
      // This runs even on a failed assertion. The next scenario cannot inherit these values.
      state.vars.clear();
      // Close browser pages before Playwright builds its automatic error context.
      await Promise.allSettled(context.pages().map(p=>p.close()));
      // A late, unexpected popup must not leave the test marked as passed.
      if (state.problem && !info.annotations.some(a=>a.type==='blocked')) {
        info.annotations.push({type:'blocked',description:state.problem});
        throw new Error(state.problem);
      }
    }
  });
}
