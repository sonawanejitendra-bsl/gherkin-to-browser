// dom.ts uses this catalog. Each quoted pair is one argument, not executable code.
import type { ActionName, Kind } from './types.ts';

// Exact templates keep business checks separate from actions, even after And or But.
export const sentences: readonly [Kind,ActionName,string][] = [
  ['Given','open','I open "{}"'],
  ['When','click','I click "{}"'],
  ['When','type','I type "{}" into "{}"'],
  ['When','choose','I choose "{}" from "{}"'],
  ['When','check','I check "{}"'],
  ['When','uncheck','I uncheck "{}"'],
  ['When','save','I save the "{}" as "{}"'],
  ['When','row','I open the row where "{}" equals "{}"'],
  ['When','rowClick','I click "{}" on the row where "{}" equals "{}"'],
  ['When','frame','I switch to the frame "{}"'],
  ['When','nested','I switch to the frame "{}" then "{}"'],
  ['When','main','I return to the main page'],
  ['When','window','I click "{}" and switch to the new window'],
  ['When','back','I return to the previous window'],
  ['When','accept','I click "{}" and accept the dialog'],
  ['When','dismiss','I click "{}" and dismiss the dialog'],
  ['When','prompt','I click "{}" and accept the prompt with "{}"'],
  ['When','modal','I click "{}" in the "{}" dialog'],
  ['Then','assert','the "{}" equals "{}"'],
  ['Then','equals','the "{}" column equals "{}"'],
  ['Then','contains','the "{}" column contains "{}"'],
  ['Then','message','the browser dialog message equals "{}"'],
  ['Then','modalText','the "{}" dialog text equals "{}"']
];
