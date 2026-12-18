#!/usr/bin/env node
/**
 * gyro-comment.mjs — post a comment on a Gyro ticket with screenshots inline.
 *
 *   npm run gyro-comment -- <KEY> <body.md> <image dir>… [--dry-run]
 *
 * Every {{file.png}} / {{file.jpg}} placeholder in the body is uploaded and replaced by ![file](attachment:<id>).
 * Flow (what Gyro's own composer does): upload each image request-level (POST /attachments, base64 bytes as
 * application/octet-stream) → POST /api/requests/<id>/comments with the body → bind each image to the comment
 * (PATCH /attachments/<id> {commentId}) so it inherits the comment's visibility.
 * QA comments carry screenshots inline, never only as attachments. --dry-run lists what would be sent.
 */
import { readFileSync, existsSync } from 'fs';
import { join, extname } from 'path';
import minimist from 'minimist';
import { request, getTicket, ticketUrl } from './lib/hound-client.js';

const args = minimist(process.argv.slice(2), { boolean: ['dry-run'] });
const [key, md, ...dirs] = args._.map(String);
if (!key || !md) {
  console.error('Usage: npm run gyro-comment -- <KEY> <body.md> <image dir>… [--dry-run]');
  process.exit(1);
}
let body = readFileSync(md, 'utf8');
const images = [...new Set([...body.matchAll(/\{\{([^}]+)\}\}/g)].map((m) => m[1]))];
const paths = Object.fromEntries(images.map((f) => [f, dirs.map((d) => join(d, f)).find(existsSync)]));
const missing = images.filter((f) => !paths[f]);
if (missing.length) { console.error(`image(s) not found in ${dirs.join(', ') || '(no dirs)'}: ${missing.join(', ')}`); process.exit(1); }
if (args['dry-run']) {
  console.log(`${key}: comment of ${body.length} chars, images: ${images.map((f) => paths[f]).join(', ') || '(none)'}`);
  process.exit(0);
}

const ticket = await getTicket(key);
const ids = [];
for (const f of images) {
  const type = ['.jpg', '.jpeg'].includes(extname(f).toLowerCase()) ? 'image/jpeg' : 'image/png';
  const a = await request('POST', `/api/requests/${ticket.id}/attachments?fileName=${encodeURIComponent(f)}&contentType=${type}`,
    { body: readFileSync(paths[f]).toString('base64'), contentType: 'application/octet-stream' });
  body = body.replaceAll(`{{${f}}}`, `![${f}](attachment:${a.id})`);
  ids.push(a.id);
}
const posted = await request('POST', `/api/requests/${ticket.id}/comments`, { json: { body } });
const comment = posted.comment ?? posted;
for (const id of ids) await request('PATCH', `/api/requests/${ticket.id}/attachments/${id}`, { json: { commentId: comment.id } });
console.log(`${key}: comment ${comment.id} posted, ${ids.length} image(s) inline → ${ticketUrl(key)}`);
