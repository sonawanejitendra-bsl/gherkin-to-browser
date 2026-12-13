// The router reads a sentence here. Handlers reuse the same strict, scoped control search.
import type { Locator } from '@playwright/test';
import { setTimeout as pause } from 'node:timers/promises';
import { sentences } from './sentences.ts';
import { cssValue, guard, scope } from './scope.ts';
import type { Scope } from './scope.ts';
import { mapped, sensitive } from './settings.ts';
import { Blocked, Missing, left } from './types.ts';
import type { Action, Job, Method, ScenarioState, Step } from './types.ts';

// Reject blank values before a downstream action can use the wrong record.
export function requiredVar(state:ScenarioState,key:string) {
  const value=state.vars.get(key);
  if (!value?.trim()) throw new Blocked('Missing or blank saved value');
  return value;
}

// Quoted text is parsed as data. It never changes which action the line represents.
export function interpret(step:Step,state:ScenarioState):Action {
  // A table written under a Gherkin step is not the same as an HTML table in a browser.
  if (step.table) throw new Blocked('Step data tables have no supported handler');
  // Keep a separate list of arguments in the order in which QA wrote them.
  const args:string[]=[];
  // Example: I click "Save" becomes I click "{}" with one argument, Save.
  const pattern=step.text.replace(/"((?:[^"\\]|\\.)*)"/g,(_,v:string)=>{
    // Preserve literal quotes and backslashes inside an argument.
    args.push(v.replace(/\\(["\\])/g,'$1'));
    return '"{}"';
  });
  let body=pattern;
  // These suffixes give optional scope and fallback information, not new actions.
  const htmlName=body.endsWith(' using HTML name "{}"') ? args.pop() : undefined;
  if (htmlName!==undefined) body=body.slice(0,-' using HTML name "{}"'.length);
  const tableName=body.endsWith(' in table "{}"') ? args.pop() : undefined;
  if (tableName!==undefined) body=body.slice(0,-' in table "{}"'.length);
  // Check the keyword too: an assertion must not accidentally execute a click.
  const op=sentences.find(([kind,,template])=>kind===step.kind && template===body)?.[1];
  // Report the missing action without echoing any quoted business data.
  if (!op) {
    const verb=body.match(/^I (hover|drag|upload|download|scroll|right-click|load more|select a date)\b/i)?.[1];
    throw new Blocked(verb ? `Unsupported action: ${verb}` : 'Unsupported sentence; check src/sentences.ts');
  }
  if (args.some(v=>!v.trim()) || htmlName==='' || tableName==='')
    throw new Blocked('Unsupported sentence or empty argument');
  if (tableName && !['row','rowClick','equals','contains'].includes(op))
    throw new Blocked('Unexpected table qualifier');
  if (htmlName && !['click','type','choose','check','uncheck','save','assert','rowClick','window','accept','dismiss','prompt'].includes(op))
    throw new Blocked('Unexpected control qualifier');
  // Variables may supply business values, never an action, URL, frame or control name.
  const values:Record<string,number>={type:0,choose:0,row:1,rowClick:2,equals:1,contains:1,assert:1,message:0,modalText:1,prompt:1};
  const resolved=args.map((arg,i)=>{
    // Plain quoted data can be used as written.
    if (!arg.includes('{{')) return arg;
    // Leave this token untouched. Only type.ts may obtain the actual password.
    if (arg==='{{PASSWORD}}' && op==='type' && i===0) return arg;
    // A variable replaces the entire value, not a fragment of a selector.
    const key=arg.match(/^\{\{([A-Za-z_]\w*)\}\}$/)?.[1];
    if (!key || key==='PASSWORD' || values[op]!==i) throw new Blocked('Invalid variable reference');
    return requiredVar(state,key);
  });
  return {op,args:resolved,htmlName,tableName};
}

// One resolution pass can wait for rendering without ever repeating the action itself.
export async function untilFound<T>(job: Job, find:()=>Promise<T|undefined>):Promise<T> {
  // An action such as opening a row may search several times within one lookup.
  if (!job.result.lookups) job.result.lookups=1;
  do {
    // Stop polling if the user journey leaves the approved application.
    guard(job.state);
    // Callers pass a read-only search. There must never be a click in this loop.
    const item=await find();
    if (item!==undefined) return item;
    // Give a slow page time to render without spending the next lookup's budget.
    const remaining=job.lookupDeadline-Date.now();
    if (remaining<=0) break;
    await pause(Math.min(80,remaining));
  } while (Date.now()<job.lookupDeadline);
  // This specific error is the only one runStep.ts may retry.
  throw new Missing('Target not found in the selected scope');
}

// Do not resolve duplicates by taking the first match.
export async function unique(locator:Locator) {
  const n=await locator.count();
  if (n>1) throw new Blocked('Multiple matches in the selected scope');
  return n===1 ? locator : undefined;
}

type Purpose='button'|'type'|'choose'|'check'|'field';
type Role=Parameters<Locator['getByRole']>[0];
const roles:Record<Purpose,Role[]>={
  button:['button','link'],type:['textbox','searchbox','spinbutton'],
  choose:['combobox','listbox'],check:['checkbox'],
  field:['textbox','searchbox','spinbutton','status','combobox']
};
const compatible:Record<Purpose,string>={
  button:'button,a[href],input[type=button],input[type=submit],[role=button],[role=link]',
  type:'input:not([type]),input:is([type=text],[type=email],[type=search],[type=tel],[type=url],[type=password],[type=number]),textarea',
  choose:'select',check:'input[type=checkbox],[role=checkbox]',
  field:'input:not([type=hidden]),textarea,select,output'
};

// A named button AND a named link are ambiguous, even though their roles differ.
async function match(job:Job,area:Scope,purpose:Purpose,name:string,explicit?:string) {
  // The application's reviewed settings can supply otherwise invisible identifiers.
  const entry=mapped(job.state.settings.TARGETS,name);
  // Store functions, not results, so we search only as far as necessary.
  const methods:[Method,()=>Locator][]=[
    ['role',()=>roles[purpose].map(role=>area.getByRole(role,{name,exact:true})).reduce((a,b)=>a.or(b))],
    ['label',()=>area.getByLabel(name,{exact:true})]
  ];
  if (entry?.testId) methods.push(['test ID',()=>area.getByTestId(entry.testId!)]);
  // Never assume a visible label is also an HTML name.
  const html=explicit ?? entry?.htmlName;
  if (html) methods.push(['HTML name',()=>area.locator(`[name="${cssValue(html)}"]`).and(area.locator(compatible[purpose]))]);
  for (const [method,build] of methods) {
    // Zero matches allows the next method. Multiple matches stop the test.
    const found=await unique(build());
    if (found) return {found,method};
  }
}

// AI may only disambiguate approved alternative names for the same known intent.
async function modelMatch(job:Job,area:Scope,purpose:Purpose,name:string) {
  const s=job.state.settings;
  const approved=mapped(s.AI_TARGETS,name) ?? [];
  if (!approved.length || job.state.privateScreen || sensitive(name))
    throw new Blocked('No approved model input for this control');
  // An ambiguous original target must block even in AI-first mode.
  const original=await match(job,area,purpose,name,job.action.htmlName);
  const options=original ? [name] : approved;
  const candidates:string[]=[];
  for (const alias of options) {
    if (sensitive(alias)) continue;
    if (await match(job,area,purpose,alias,alias===name?job.action.htmlName:undefined)) candidates.push(alias);
  }
  if (!candidates.length) throw new Missing('No eligible target on screen');
  // A DOM-only run never needs to load this adapter.
  const {suggest}=await import('./ai.ts');
  const chosen=await suggest(job,name,candidates);
  // Re-check the live target after waiting for the response.
  guard(job.state);
  const live=await match(job,area,purpose,chosen,chosen===name?job.action.htmlName:undefined);
  if (!live) throw new Blocked('Suggested control disappeared');
  return live;
}

// Every handler gets a live locator, scoped to its own page, row, frame or dialog.
export async function control(job:Job,purpose:Purpose,name:string,area:Scope=scope(job.state)) {
  const {state,action,result}=job;
  const mode=state.settings.EXECUTION_MODE;
  // Assertions, table decisions, dialogs, windows and private data always stay local.
  const eligible=['click','type','choose','check','uncheck'].includes(action.op) &&
    !action.args.includes('{{PASSWORD}}') && !sensitive(name) && !state.privateScreen;
  // In mix mode only the second lookup is available for a reviewed alternative.
  const viaModel=eligible && (mode==='ai' || (mode==='mix' && result.lookups===2 && !!mapped(state.settings.AI_TARGETS,name)));
  result.lookups ||= 1;
  const hit=viaModel ? await modelMatch(job,area,purpose,name)
    : await untilFound(job,()=>match(job,area,purpose,name,action.htmlName));
  // Save the successful method even if the control later turns out to be unusable.
  result.method=hit.method;
  // An incompatible match must not turn into a click or a search for a different control.
  await hit.found.waitFor({state:'visible',timeout:left(job)});
  if (purpose!=='field' && !await hit.found.evaluate((e,selector)=>e.matches(selector),compatible[purpose],{timeout:left(job)}))
    throw new Blocked('Wrong control type for this action');
  guard(state);
  return hit.found;
}
