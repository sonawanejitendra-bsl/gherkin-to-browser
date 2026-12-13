// runStep calls this registry. TypeScript checks that every action has a handler.
import type { ActionName, Handler } from './types.ts';
import { open } from './handlers/open.ts';
import { click } from './handlers/click.ts';
import { type as fill } from './handlers/type.ts';
import { choose } from './handlers/choose.ts';
import { check } from './handlers/check.ts';
import { save } from './handlers/save.ts';
import { assertField } from './handlers/assert.ts';
import { frame } from './handlers/frame.ts';
import { windowStep } from './handlers/window.ts';
import { dialog } from './handlers/dialog.ts';
import { table } from './table.ts';

const handlers:Record<ActionName,Handler>={
  open,click,type:fill,choose,check,uncheck:check,save,assert:assertField,
  row:table,rowClick:table,equals:table,contains:table,
  frame,nested:frame,main:frame,window:windowStep,back:windowStep,
  accept:dialog,dismiss:dialog,prompt:dialog,modal:dialog,message:dialog,modalText:dialog
};

// A handler resolves its own target. No browser action occurs in the batch loop.
export const execute:Handler=job=>handlers[job.action.op](job);
