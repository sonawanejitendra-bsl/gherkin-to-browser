// execute.ts delegates table assertions and row actions here. A visible row is not always unique.
import { control, unique, untilFound } from './dom.ts';
import { scope } from './scope.ts';
import { clickOnce } from './handlers/click.ts';
import { Blocked, Missing, Mismatch, type Handler } from './types.ts';

// Use an anchored, escaped pattern to keep punctuation in keys literal.
function exact(text:string) {
  return new RegExp('^\\s*'+text.trim().replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'\\s*$');
}

// Accept simple, visible HTML tables only; never infer completeness from a scrollbar.
export const table:Handler=async job=>{
  const {action,state,result}=job;
  const {args,op,tableName}=action;
  const [column,value]=op==='rowClick'?args.slice(1):args;
  const area=scope(state);
  const list=area.getByRole('table',tableName?{name:tableName,exact:true}:{});
  const grid=await untilFound(job,()=>unique(list));
  result.method='role';
  // Find the column by header name, then translate that to the current cell position.
  const headings=grid.locator(':scope > thead > tr > th');
  const headers=await untilFound(job,async()=>{
    if (await grid.getAttribute('aria-busy')==='true') return;
    const names=(await headings.allInnerTexts()).map(t=>t.trim());
    return names.length?names:undefined;
  });
  const idx=headers.indexOf(column.trim());
  if (idx<0 || headers.lastIndexOf(column.trim())!==idx)
    throw new Blocked('Missing or duplicate column header');
  if (await grid.locator('[colspan],[rowspan],table').count())
    throw new Blocked('Complex table needs a reviewed mapping');
  // The complete-table list is an explicit promise by the application owner.
  const completeName=tableName ?? await grid.getAttribute('aria-label');
  const complete=!!completeName && state.settings.COMPLETE_TABLES.includes(completeName) &&
    !await grid.locator('[aria-rowindex]').count() && !await grid.getAttribute('aria-rowcount');
  const rows=grid.locator(':scope > tbody > tr:visible');
  const cell=`td:nth-child(${idx+1}):visible`;
  const key=value.trim();
  if (!key) throw new Blocked('Empty table comparison');
  if (op==='equals'||op==='contains') {
    result.expected=key;
    // Presence can be verified even on a partially loaded page.
    try {
      const found=await untilFound(job,async()=>{
        const cells=rows.locator(`:scope > ${cell}`);
        const values=(await cells.allInnerTexts()).map(t=>t.trim());
        if (values.length!==await rows.count()) throw new Blocked('Unreadable table cell');
        return values.find(v=>op==='equals'?v===key:v.includes(key));
      });
      result.actual=found;
    } catch (err) {
      if (!(err instanceof Missing)) throw err;
      if (!complete) throw new Blocked('Cannot prove absence in partial table');
      result.actual='No matching cell';
      throw new Mismatch('No matching cell in complete table');
    }
    return;
  }
  if (!complete) throw new Blocked('Row uniqueness not proven for this table');
  // Keep the key in the live locator; do not cache an index that changes on sorting.
  const matching=rows.filter({has:state.page.locator(`:scope > ${cell}`).filter({hasText:exact(key)})});
  const row=await untilFound(job,()=>unique(matching));
  const target=op==='rowClick'?await control(job,'button',args[0],row):row;
  if (await matching.count()!==1) throw new Blocked('Row changed before click');
  await clickOnce(job,target);
};
