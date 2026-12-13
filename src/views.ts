// The reporter calls these templates. They return offline HTML with no remote resources or scripts.
import type { FileReport, Summary } from './reporter.ts';

// Apply escaping to all data; only the template itself may contain markup.
function e(value:unknown) {
  return String(value??'—').replaceAll('&','&amp;').replaceAll('<','&lt;')
    .replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
}

// Share the layout between the batch summary and each feature page.
function layout(title:string,body:string) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' file:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
  <meta name="viewport" content="width=device-width, initial-scale=1"><title>${e(title)}</title>
  <style>
  *{box-sizing:border-box}body{margin:0;background:#f2f6fa;color:#17344d;font:16px/1.5 "Segoe UI",sans-serif}
  main{max-width:1180px;margin:auto;padding:32px 4%}header{color:#8aefda;background:#132e46;padding:14px 5%;font-weight:bold;letter-spacing:2px}
  h1,h2,h3{line-height:1.2;overflow-wrap:anywhere}h2{margin-top:32px}p,td,li{overflow-wrap:anywhere}
  a{color:#145b87;font-weight:600}small{display:block;color:#536478;font-size:14px}
  .cards{display:flex;gap:10px;flex-wrap:wrap}.cards div{flex:1;min-width:126px;padding:14px;background:white;border-radius:10px}
  strong{display:block;font-size:26px}.tag{padding:3px 10px;display:inline-block;border-radius:6px;background:#e2eaf2;color:#36526d;font-weight:bold}
  .Passed{background:#d9f6ec;color:#046350}.Failed{background:#ffe2e4;color:#9a2238}.Blocked,.Unfinished{background:#ffefc7;color:#7e4b00}
  .scroll{overflow:auto}table,article{width:100%;background:white;border-radius:10px;border-spacing:0;overflow:hidden}
  th,td{padding:13px;border-bottom:1px solid #e2e8ee;text-align:left}th{color:white;background:#183c5a}
  article{padding:18px 24px;margin:14px 0}article h3{margin:7px 0}img{width:100%;max-width:780px;border:1px solid #cdd9e2}
  .warn{color:#923143;font-weight:600}</style></head>
  <body><header>QA &nbsp; / &nbsp; GHERKIN TO BROWSER</header><main>${body}</main></body></html>`;
}

// Lead with the counts and exceptions; retain the original order in the full list.
export function home(r:Summary) {
  const review=r.files.filter(f=>f.status!=='Passed');
  return layout(r.result,`<h1>${e(r.result)}</h1>
    <small>Run ${e(r.id)} · ${e(r.start)} to ${e(r.end)} · ${e(r.durationMs)} ms</small>
    <p>${e(r.site)} · ${e(r.browser)} · ${e(r.mode)} · Extra lookups allowed: ${e(r.retryLimit)}</p>
    <section class="cards">${Object.entries({Files:r.files.length,...r.counts}).map(([label,n])=>
      `<div><span class="tag ${e(label)}">${e(label)}</span><strong>${e(n)}</strong></div>`).join('')}</section>
    ${r.warnings.map(w=>`<p class="warn">${e(w)}</p>`).join('')}
    <h2>Needs review</h2>${review.length?`<ul>${review.map(f=>
      `<li><a href="${e(f.folder)}/feature.html">${e(f.id)}</a> · ${e(f.status)} · ${e(f.reason)}</li>`).join('')}</ul>`:'No file exceptions.'}
    <h2>All input files</h2><div class="scroll"><table><thead><tr><th>Feature / scenario</th><th>Result</th>
    <th>Time</th><th>Retries</th><th>AI used</th><th>Evidence</th></tr></thead>
    <tbody>${r.files.map(f=>`<tr><td>${e(f.id)}<small>${e(f.scenario)}</small></td>
    <td><span class="tag ${e(f.status)}">${e(f.status)}</span></td><td>${e(f.durationMs)} ms</td>
    <td>${e(f.retries)}</td><td>${f.model?'Yes':'No'}</td>
    <td><a href="${e(f.folder)}/feature.html">View steps</a></td></tr>`).join('')}</tbody></table></div>`);
}

// Show a missing image as an explicit explanation rather than a broken link.
export function featurePage(f:FileReport) {
  return layout(f.id,`<a href="../index.html">← All files</a><h1>${e(f.scenario||f.id)}</h1>
    <p>${e(f.id)} · ${e(f.durationMs)} ms · ${e(f.retries)} retries</p>
    <span class="tag ${e(f.status)}">${e(f.status)}</span> ${e(f.reason)}
    ${f.steps.map(s=>`<article><span class="tag ${e(s.status)}">${e(s.status)}</span>
    <h3>Line ${e(s.line)} · ${e(s.text)}</h3><small>${e(s.durationMs)} ms · Route: ${e(s.route)} · Lookups: ${e(s.lookups)} · Locator: ${e(s.method)}</small>
    <small>Window: ${e(s.window)} · Frame: ${e(s.frame)} · Dialog: ${e(s.dialog)} ${e(s.message||'')}</small>
    <p>Expected: <b>${e(s.expected)}</b> &nbsp; Actual: <b>${e(s.actual)}</b></p>
    <p>${e(s.reason)}</p>${s.image?`<details open><summary>Screenshot</summary>
    <a href="${e(s.image)}"><img alt="Step ${e(s.line)}" loading="lazy" src="${e(s.image)}"></a></details>`:
    `<small>${e(s.withheld??'Not executed; no screenshot.')}</small>`}</article>`).join('')}`);
}
