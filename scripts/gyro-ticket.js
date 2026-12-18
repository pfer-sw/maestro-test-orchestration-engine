#!/usr/bin/env node
/**
 * gyro-ticket.js — read a Gyro ticket (e.g. PRJ-123) in the terminal.
 *
 *   npm run gyro -- <KEY> [--links] [--json]
 *
 * Read-only: only GET requests, through hound-client.js (key from .env, never printed).
 * --links adds the linked tickets; --json prints the raw responses.
 * Linked PRs are usually not in the API: find them with `git log --all --grep=<KEY>` in the app repositories.
 */
import minimist from 'minimist';
import { getTicket, getTicketLinks } from './lib/hound-client.js';

const args = minimist(process.argv.slice(2), { boolean: ['links', 'json'] });
const key = String(args._[0] ?? '');
if (!/^[A-Z][A-Z0-9]*-\d+$/.test(key)) {
  console.error('Usage: npm run gyro -- <KEY> [--links] [--json]   (e.g. PRJ-123)');
  process.exit(1);
}

try {
  const ticket = await getTicket(key);
  const links = args.links ? await getTicketLinks(ticket.id) : undefined;
  if (args.json) {
    console.log(JSON.stringify({ ticket, links }, null, 2));
  } else {
    for (const [name, value] of Object.entries(ticket)) {
      if (['string', 'number', 'boolean'].includes(typeof value) && value !== '') console.log(`${name}: ${value}`);
    }
    if (links) console.log(`links: ${JSON.stringify(links, null, 2)}`);
  }
} catch (err) {
  console.error(err.message);
  process.exit(1);
}
