#!/usr/bin/env node
/**
 * gyro-file-bug.mjs — create a Gyro bug whose screenshots sit inline in the description.
 *
 *   npm run gyro-file-bug -- <description.md> "<title>" <platform tag> <image dir>… [--release=<id>] [--priority=<p>]
 *                                                                                  [--tag=<t>]… [--dry-run]
 *
 * Every {{file.png}} / {{file.jpg}} placeholder in the markdown is looked up in the image dirs, uploaded to the new
 * ticket and replaced by ![file](attachment:<id>), so the images render inline (not only as attachments).
 * Flow: POST /api/requests → POST /api/requests/<id>/attachments?fileName=&contentType= with the file's bytes
 * **base64-encoded** as application/octet-stream (raw bytes fail with "No file uploaded") → PATCH the description.
 * Defaults (project, work type, component, release, teams, tags, priority, reporter) come from config/gyro.json.
 * Description layout that survives Gyro's editor: a `## ` heading per section — Bug description, Steps to reproduce,
 * Expected result, Actual result — with the text on the next line.
 * A release past its due date refuses new tickets (409): drop the release (--release=none) and say so.
 * --dry-run prints the ticket payload and the images it would upload; nothing is sent.
 */
import { readFileSync, existsSync } from 'fs';
import { join, extname } from 'path';
import minimist from 'minimist';
import { request, ticketUrl } from './lib/hound-client.js';

const args = minimist(process.argv.slice(2), { boolean: ['dry-run'], string: ['release', 'priority', 'tag'] });
const [md, title, platformTag, ...dirs] = args._.map(String);
if (!md || !title || !platformTag || !dirs.length) {
  console.error('Usage: npm run gyro-file-bug -- <description.md> "<title>" <platform tag> <image dir>… [--release=<id>|none] [--priority=<p>] [--tag=<t>] [--dry-run]');
  process.exit(1);
}
const config = JSON.parse(readFileSync('config/gyro.json', 'utf8'));
const bug = config.bug ?? {};
if (!bug.reporterId) { console.error('config/gyro.json → bug.reporterId is empty: set the tester\'s Gyro login (the bug is filed as them).'); process.exit(1); }
const release = args.release === 'none' ? null : (args.release ? Number(args.release) : bug.releaseId);
const extraTags = [].concat(args.tag ?? []);

let desc = readFileSync(md, 'utf8');
const images = [...new Set([...desc.matchAll(/\{\{([^}]+)\}\}/g)].map((m) => m[1]))];
const paths = Object.fromEntries(images.map((f) => [f, dirs.map((d) => join(d, f)).find(existsSync)]));
const missing = images.filter((f) => !paths[f]);
if (missing.length) { console.error(`image(s) not found in ${dirs.join(', ')}: ${missing.join(', ')}`); process.exit(1); }

const payload = {
  title, type: 'internal', subType: 'bug', priority: args.priority ?? bug.priority ?? 'medium', domain: config.project,
  workTypeId: bug.workTypeId, componentId: bug.componentId, teamIds: bug.teamIds ?? [],
  ...(release ? { releaseId: release } : {}),
  fieldValues: { tags: [platformTag, ...(bug.tags ?? []), ...extraTags] },
  reporterId: bug.reporterId, createdById: bug.reporterId, createdAt: new Date().toISOString().slice(0, 10),
  description: desc.replace(/\{\{([^}]+)\}\}/g, '_(screenshot $1 uploading)_'), descriptionFormat: 'markdown',
};
if (args['dry-run']) {
  console.log(JSON.stringify({ ...payload, description: `${payload.description.slice(0, 300)}…` }, null, 2));
  console.log(`would upload: ${images.map((f) => paths[f]).join(', ') || '(no images)'}`);
  process.exit(0);
}

const created = await request('POST', '/api/requests', { json: payload });
const ticket = created.request ?? created;
console.log(`created ${ticket.requestKey ?? ticket.key} (${ticket.id})`);
for (const f of images) {
  const type = ['.jpg', '.jpeg'].includes(extname(f).toLowerCase()) ? 'image/jpeg' : 'image/png';
  const a = await request('POST', `/api/requests/${ticket.id}/attachments?fileName=${encodeURIComponent(f)}&contentType=${type}`,
    { body: readFileSync(paths[f]).toString('base64'), contentType: 'application/octet-stream' });
  desc = desc.replaceAll(`{{${f}}}`, `![${f}](attachment:${a.id})`);
  console.log(`  attached ${f} (${a.id})`);
}
await request('PATCH', `/api/requests/${ticket.id}`, { json: { description: desc, descriptionFormat: 'markdown' } });
console.log(`description updated → ${ticketUrl(ticket.requestKey ?? ticket.key)}`);
