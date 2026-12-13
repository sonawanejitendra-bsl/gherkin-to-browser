// The spec and the reporter share this deterministic input list. Discovery has no side effects.
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { inside, root } from './settings.ts';
import { parseFeature } from './parseFeature.ts';
import type { Input } from './types.ts';

// Use a digest for Windows-safe report directories, not user-supplied filenames.
export function folderId(fileId:string) {
  return 'file-'+createHash('sha256').update(fileId).digest('hex').slice(0,24);
}

// A proof run can select a separate input directory within the project.
export function inputs() {
  const folder=inside(root,resolve(root,process.env.QA_FEATURES ?? 'features'));
  const files=readdirSync(folder,{recursive:true,encoding:'utf8'})
    .filter(f=>f.endsWith('.feature')).map(f=>f.replaceAll('\\','/')).sort();
  return files.map(fileId=>{
    let input:Input;
    try {
      // Corrupt bytes are an input read problem, not bad Gherkin syntax.
      const source=new TextDecoder('utf-8',{fatal:true}).decode(readFileSync(inside(folder,resolve(folder,fileId))));
      input=parseFeature(fileId,source);
    } catch { input={issue:'Feature file unreadable',technical:true}; }
    return {fileId,input};
  });
}
