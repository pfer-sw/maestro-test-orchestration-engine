#!/usr/bin/env node
/**
 * hound-from-run.js — build a run's Hound spec (hound.json) from its ad-hoc report data (run.json).
 *
 * Taken from run.json: each case's status (status[0]: ok → passed, bad → failed; ask = NEEDS INPUT
 * is not reported), notes (subtitle + note), evidence (shots → shots_dir/<file>.png), and the
 * Environment + Build rows of `identity` (other rows can hold passwords and are never copied).
 * Written by Claude in run.json, once per case: which Hound case it is — a `hound` block:
 *
 *   top level: "hound": { "ticket": "PRJ-123", "persona": "<persona key>",
 *                         "componentId": 1, "folderPath": "/Area/Feature",
 *                         "execution": "automated", "platform": "android", "notes": "…",
 *                         "scope": "backend" | "platform",   // optional — the case's other platforms are filed
 *                                                // not_applicable: "backend" = the client renders nothing differently,
 *                                                // "platform" = a platform-only ticket or bug. Never inferred.
 *                         "notApplicableNote": "iOS is covered on PRJ-124" }   // optional: the note on those slots
 *   per case:  "hound": { "key": "PRJ-T12" }                  // an existing case
 *          or  "hound": { "title", "description", "preconditions", "steps": [{action, expected}],
 *                         "platforms"?, "ticket"?, "notes"? }  // a new one; ticket overrides the run's
 *          both take "shots": ["<label>", …] to file only some of the card's screenshots
 * Cases without a `hound` block are left out (not every report card is a test case).
 * Keys created by an earlier `hound-report` run are carried over from the existing hound.json
 * (hound-report also writes them back into run.json). A run that verifies no ticket carries
 * "hound": { "skip": "<reason>" } instead — see docs/workflows/hound-reporting.md.
 *
 * Usage: npm run hound-from-run -- reports/adhoc/<run>/run.json   → writes reports/adhoc/<run>/hound.json
 * Then:  npm run hound-report -- reports/adhoc/<run>/hound.json --dry-run
 */
import { existsSync, readFileSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';

const runPath = process.argv[2];
if (!runPath) {
  console.error('Usage: npm run hound-from-run -- <run.json>');
  process.exit(1);
}
const run = JSON.parse(readFileSync(runPath, 'utf8'));
const outPath = join(dirname(runPath), 'hound.json');
const defaults = run.hound;
// A run that verifies no ticket: record why in hound.json too, so hound-report and hound-status agree.
if (defaults?.skip) {
  writeFileSync(outPath, `${JSON.stringify({ skip: defaults.skip }, null, 2)}\n`);
  console.log(`Not filed in Hound: ${defaults.skip} (written to ${outPath})`);
  process.exit(0);
}
if (!defaults?.ticket) {
  console.error('run.json has no top-level "hound" block with a "ticket" — see the header of this script.');
  process.exit(1);
}

const STATUS = { ok: 'passed', bad: 'failed' };
const IDENTITY_ROWS = ['Environment', 'Build'];

const text = (html = '') => html
  .replace(/<[^>]+>/g, '')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
  .replace(/\s+/g, ' ')
  .trim();

const date = (run.footer ?? '').match(/\d{4}-\d{2}-\d{2}/)?.[0] ?? dirname(runPath).match(/\d{4}-\d{2}-\d{2}/)?.[0];
const execution = defaults.execution ?? 'automated';
const identity = (run.identity ?? [])
  .filter(([k]) => IDENTITY_ROWS.includes(k))
  .map(([k, v]) => `${k}: ${text(v)}.`);
const notesPrefix = [
  `Ad-hoc check ${date}, ${execution === 'automated' ? 'Claude-driven via Maestro' : 'performed by the tester'}.`,
  ...identity,
  defaults.notes,
].filter(Boolean).join(' ');

const previous = existsSync(outPath) ? JSON.parse(readFileSync(outPath, 'utf8')) : { cases: [] };
const keyFor = (title) => previous.cases.find((c) => c.definition?.title === title)?.key;

const cases = [];
for (const c of run.cases ?? []) {
  if (!c.hound) continue;
  const status = STATUS[c.status?.[0]];
  if (!status) {
    console.warn(`  skipped ${c.id}: status "${c.status?.join(' ')}" is not a pass/fail (NEEDS INPUT is not reported)`);
    continue;
  }
  const { key, ticket, notes, platforms, shots, ...definition } = c.hound;
  const entry = { runCase: c.id };
  if (key || definition.title) entry.key = key ?? keyFor(definition.title);
  if (!entry.key) delete entry.key;
  if (ticket && ticket !== defaults.ticket) entry.ticket = ticket;
  if (definition.title) {
    entry.definition = {
      ...definition,
      platforms: platforms ?? ['android', 'ios'],
      persona: defaults.persona,
      componentId: defaults.componentId,
      folderPath: defaults.folderPath,
    };
  }
  entry.status = status;
  // Platforms the run is not scoped for are filed not_applicable, never left not_run (Hound counts not_run with the
  // failures): `scope: "backend"` (change has no UI) or `scope: "platform"` (platform-only ticket / bug) — hound-reporting.md.
  if (defaults.scope === 'backend' || defaults.scope === 'platform') {
    const tested = defaults.platform ?? 'android';
    entry.notApplicable = (platforms ?? ['android', 'ios']).filter((p) => p !== tested);
    if (defaults.notApplicableNote) entry.notApplicableNote = defaults.notApplicableNote;
  }
  entry.notes = notes ?? [text(c.subtitle), text(c.note)].filter(Boolean).join('. ');
  entry.evidence = (c.shots ?? [])
    .map(([file]) => file)
    .filter((file) => !shots || shots.includes(file))
    .map((file) => `${run.shots_dir}/${file}.png`);
  const missing = entry.evidence.filter((f) => !existsSync(f));
  if (missing.length) throw new Error(`${c.id}: evidence not found: ${missing.join(', ')}`);
  cases.push(entry);
  console.log(`  ${c.id} → ${entry.key ?? `new "${definition.title}"`} · ${status} · ${entry.evidence.length} screenshot(s)`);
}

const spec = {
  ticket: defaults.ticket,
  project: defaults.project ?? process.env.HOUND_PROJECT,
  platform: defaults.platform ?? 'android',
  execution,
  ...(defaults.scope ? { scope: defaults.scope } : {}),
  notesPrefix,
  cases,
};
writeFileSync(outPath, `${JSON.stringify(spec, null, 2)}\n`);
console.log(`Wrote ${outPath} (${cases.length} case(s)). Review it, then: npm run hound-report -- ${outPath} --dry-run`);
