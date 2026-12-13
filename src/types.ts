// Contracts shared by the parser, step handlers and reporter. Only safe results leave the worker.
import type { BrowserContext, Page } from '@playwright/test';
import type { Settings } from './settings.ts';

export type Kind = 'Given' | 'When' | 'Then';
export type Step = Readonly<{line: number; kind: Kind; text: string; keyword: string; table?: string[][]}>;
export type FeaturePlan = Readonly<{fileId: string; scenario: string; steps: readonly Step[]}>;
export type Input = {plan: FeaturePlan} | {issue: string; line?: number; technical?: boolean};
export type Status = 'Passed'|'Failed'|'Blocked'|'Skipped'|'Unfinished';
export type Method = 'role'|'label'|'test ID'|'HTML name'|'n/a';
export type ActionName = 'open'|'click'|'type'|'choose'|'check'|'uncheck'|'save'|'assert'|
  'row'|'rowClick'|'equals'|'contains'|'frame'|'nested'|'main'|'window'|'back'|
  'accept'|'dismiss'|'prompt'|'modal'|'message'|'modalText';
export type Action = {op: ActionName; args: string[]; htmlName?: string; tableName?: string};

// Per-test memory: never reuse this object for another file.
export interface ScenarioState {
  page: Page;
  context: BrowserContext;
  settings: Settings;
  vars: Map<string,string>;
  frames: string[];
  openers: Map<Page,Page>;
  names: Map<Page,string>;
  calls: number;
  problem?: string;
  expectingChild?: Page;
  dialog?: {page: Page; op: ActionName; input?: string; seen: boolean; done?: Promise<void>};
  lastMessage?: string;
  privateScreen: boolean;
}

// The step log is deliberately smaller than ScenarioState.
export interface StepResult {
  line: number; text: string; status: Status|'Not run'; route: string;
  lookups: number; method: Method; durationMs: number; reason: string;
  expected?: string; actual?: string; frame: string; window: string;
  dialog?: string; message?: string; image?: string; withheld?: string;
}
export interface Job {
  state: ScenarioState; result: StepResult; deadline: number; lookupDeadline: number;
  action: Action; sent: boolean; previousMessage?: string;
}
export type Handler = (job: Job) => Promise<void>;

// Only our own safe explanations may enter a QA report.
export class Blocked extends Error {}
export class Missing extends Blocked {}
export class Mismatch extends Error {}

// Never pass a zero timeout to Playwright: it would disable its time limit.
export function left(job: Job, lookup=false) {
  const remaining = (lookup ? job.lookupDeadline : job.deadline) - Date.now();
  if (remaining <= 0) throw new Blocked('Step time limit reached');
  return remaining;
}
