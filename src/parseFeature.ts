// Discovery calls this pure reader. A bad feature returns an issue, not a broken batch.
import { AstBuilder, Parser, GherkinClassicTokenMatcher, Errors } from '@cucumber/gherkin';
import { IdGenerator } from '@cucumber/messages';
import type { Input, Kind, Step } from './types.ts';

// Preserve the original line numbers even when setup comes from a Background.
export function parseFeature(fileId: string, source: string): Input {
  try {
    const parser = new Parser(new AstBuilder(IdGenerator.incrementing()), new GherkinClassicTokenMatcher());
    const f = parser.parse(source.replace(/^\uFEFF/,'')).feature;
    if (!f || f.language !== 'en') return {issue:'Expected an English Feature'};
    const rule = f.children.find(c=>c.rule)?.rule;
    if (rule) return {issue:'Rule is outside the input format', line:rule.location.line};
    const scenarios = f.children.flatMap(c=>c.scenario ? [c.scenario] : []);
    if (scenarios.length !== 1)
      return {issue:'Expected exactly one Scenario', line:scenarios[1]?.location.line ?? f.location.line};
    const scenario = scenarios[0];
    const line = scenario.location.line;
    if (scenario.keyword !== 'Scenario' || scenario.examples.length)
      return {issue:'Use one ordinary Scenario without Examples',line};
    if (!scenario.steps.some(s=>s.keyword.trim()==='Then'))
      return {issue:'Scenario requires a Then check',line};
    const steps: Step[] = [];
    const background = f.children.find(c=>c.background)?.background;
    for (const group of [background,scenario]) {
      // And and But inherit a keyword only within their own group.
      let kind: Kind | undefined;
      for (const s of group?.steps ?? []) {
        const keyword = s.keyword.trim();
        const line = s.location.line;
        if (s.docString || !s.text.trim()) return {issue:'Empty step or doc string',line};
        if (keyword==='Given' || keyword==='When' || keyword==='Then') kind=keyword;
        else if (!kind || !['And','But'].includes(keyword)) return {issue:'Missing or unsupported step keyword',line};
        steps.push({kind,keyword,line,text:s.text,table:s.dataTable?.rows.map(r=>r.cells.map(c=>c.value))});
      }
    }
    return {plan:{fileId,scenario:scenario.name,steps}};
  } catch (error) {
    // Never include source text from a parser exception in the report.
    if (error instanceof Errors.CompositeParserException) {
      const detail=error.errors[0] as Error & {location?:{line:number}};
      return {issue:'Invalid Gherkin syntax',line:detail?.location?.line};
    }
    if (error instanceof Errors.GherkinException) return {issue:'Invalid language or syntax'};
    return {issue:'Parser could not complete',technical:true};
  }
}
