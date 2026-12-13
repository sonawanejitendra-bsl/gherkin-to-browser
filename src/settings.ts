// Config and tests call this module to get the same checked, non-secret run settings.
import { readFileSync, realpathSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { isAbsolute, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { z } from 'zod';

// Resolve paths relative to the project, including when launched from a scheduler.
export const root = resolve(import.meta.dirname, '..');
export const fixtures = resolve(root, 'fixtures');
const name = z.string().trim().min(1);
const positive = z.number().int().positive().max(86400);
const mapping = z.object({ testId: name.optional(), htmlName: name.optional() }).strict();
const schema = z.object({
  BASE_URL: name,
  BROWSER: z.enum(['edge', 'chrome']),
  HEADLESS: z.boolean().default(false),
  BROWSER_COUNT: positive.max(4).default(1),
  EXECUTION_MODE: z.enum(['dom', 'mix', 'ai']).default('dom'),
  RETRY_COUNT: z.union([z.literal(0), z.literal(1)]).default(1),
  STEP_TIMEOUT_SEC: positive.default(30),
  SCENARIO_TIMEOUT_SEC: positive.default(600),
  ALLOW_HTTPS_ERRORS: z.boolean().default(false),
  PASSWORD_REF: name.optional(),
  EVIDENCE: z.object({
    SCREENSHOTS: z.boolean(), SHOW_VALUES: z.boolean(),
    SENSITIVE_FIELDS: z.array(name),
    // A real screen needs an explicit review before values or images can leave the page.
    APPROVED_PATHS: z.array(name.regex(/^\/[^?#]*$/)).default([])
  }).strict(),
  // These optional, reviewed mappings belong to the target application.
  READY: z.record(name, name).default({}),
  TARGETS: z.record(name, mapping).default({}),
  COMPLETE_TABLES: z.array(name).default([]),
  AI_TARGETS: z.record(name, z.array(name)).default({}),
  MODEL: z.object({
    ENDPOINT: name, NAME: name, SECRET_REF: name,
    TIMEOUT_SEC: positive, CALL_LIMIT: positive
  }).strict().nullish()
}).strict();
export type Settings = z.output<typeof schema>;

// Resolve an existing file and check its real location, even through a directory link.
export function inside(folder: string, file: string) {
  const actual = realpathSync(file);
  const rel = relative(realpathSync(folder), actual);
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) throw Error('File outside allowed folder');
  return actual;
}

// Only a named fixture variable or a user-protected Windows secret is accepted.
export function secret(ref: string | undefined, local: boolean): string {
  if (!ref) throw Error('Missing secret reference');
  if (local && /^env:QA_FIXTURE_[A-Z_]+$/.test(ref)) {
    const value = process.env[ref.slice(4)];
    if (value) return value;
  }
  // ConvertFrom-SecureString files created by the same Windows account use DPAPI.
  if (ref.startsWith('dpapi:') && isAbsolute(ref.slice(6)) && process.platform === 'win32') {
    const file = realpathSync(ref.slice(6));
    if (!relative(root, file).startsWith('..') || !file.endsWith('.dpapi')) throw Error('Use an external DPAPI file');
    const cmd = `$ErrorActionPreference='Stop'; $s=ConvertTo-SecureString (Get-Content -LiteralPath $env:QA_SECRET_FILE -Raw).Trim(); [Console]::OutputEncoding=[Text.UTF8Encoding]::new($false); [Console]::Write([Net.NetworkCredential]::new('', $s).Password)`;
    try {
      const value = execFileSync('powershell.exe', ['-NoProfile','-NonInteractive','-Command',cmd], {
        env: { ...process.env, QA_SECRET_FILE: file }, stdio: ['ignore','pipe','ignore'],
        encoding: 'utf8', windowsHide: true, timeout: 5000
      });
      if (value) return value;
    } catch { /* Do not print a failed command or its output. */ }
  }
  throw Error('Secret unavailable for this run account');
}

// Check settings once when loading each process. Only configuration errors reach the console.
function load() {
  const path = resolve(root, process.env.QA_SETTINGS ?? 'run-settings.json');
  let data: unknown;
  try { data = JSON.parse(readFileSync(inside(root, path), 'utf8')); }
  catch { throw Error('Cannot read settings JSON'); }
  const parsed = schema.safeParse(data);
  if (!parsed.success) throw Error(`Invalid run setting: ${parsed.error.issues[0].path.join('.') || 'unknown key'}`);
  const s = parsed.data;
  if (s.SCENARIO_TIMEOUT_SEC <= s.STEP_TIMEOUT_SEC) throw Error('Increase SCENARIO_TIMEOUT_SEC');
  const local = s.BASE_URL === 'fixtures/';
  if (!local) {
    if (!URL.canParse(s.BASE_URL)) throw Error('Invalid BASE_URL');
    const url = new URL(s.BASE_URL);
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash)
      throw Error('Use an approved HTTPS application URL without private data');
  }
  if (s.EXECUTION_MODE !== 'dom') {
    if (!s.MODEL) throw Error('MODEL settings required for mix or ai');
    if (!URL.canParse(s.MODEL.ENDPOINT)) throw Error('Invalid MODEL endpoint');
    const url = new URL(s.MODEL.ENDPOINT);
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash)
      throw Error('Use an approved HTTPS model endpoint');
    secret(s.MODEL.SECRET_REF, local);
  }
  if (s.PASSWORD_REF) secret(s.PASSWORD_REF, local);
  return s;
}
export const settings = load();
export const local = settings.BASE_URL === 'fixtures/';
export const base = local ? pathToFileURL(fixtures + '/').href : settings.BASE_URL;

// Only use reviewed configuration keys, not inherited JavaScript properties.
export function mapped<T>(map: Record<string,T>, key: string): T | undefined {
  return Object.hasOwn(map, key) ? map[key] : undefined;
}

// Apply the same privacy rule if a feature uses different capitalisation.
export function sensitive(name:string) {
  return settings.EVIDENCE.SENSITIVE_FIELDS.some(field=>field.toLowerCase()===name.trim().toLowerCase());
}

// Check browser destinations, including frames and popups, before touching them.
export function allowed(address: string) {
  try {
    const url = new URL(address);
    if (url.username || url.password) return false;
    if (!local) return url.protocol === 'https:' && url.origin === new URL(base).origin;
    if (url.protocol !== 'file:' || url.host) return false;
    return inside(fixtures, fileURLToPath(url)).toLowerCase().endsWith('.html');
  } catch { return false; }
}
