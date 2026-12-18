#!/usr/bin/env node
/**
 * backend-repos.js — what changed in the backend repos the team reads, since we last looked (config/backend-repos.json).
 *
 * Keeps blobless clones under `cloneRoot`, fetches the tracked branches, and lists the commits on each branch since the
 * last digest. Commits that name a ticket key tracked in the repo (`ticketKeyPattern`, keys found under
 * `trackedKeySources`) or a configured topic are starred, so the ones touching a feature we test stand out.
 * `muteKeywords` drop other teams' commits unless they also name a `focusKeywords` word.
 * Read only: never runs repo code. The full digest goes to .cache/backend-repos/<date>.md; the last-seen commit per
 * branch to .cache/backend-repos/state.json.
 *
 * Usage:
 *   npm run backend-repos                 clone missing repos, fetch, print the digest, mark it seen
 *   npm run backend-repos -- --peek       same, without marking it seen
 *   npm run backend-repos -- --offline    no clone / fetch, digest from what is already fetched
 * Also called by scripts/hooks/session.js start (SessionStart): offline-safe, never clones, fetches at most every
 * `fetchEveryHours`. No config file, or `"enabled": false` (the shipped example) → silent.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';

const ROOT = process.env.CLAUDE_PROJECT_DIR || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CACHE = path.join(ROOT, '.cache/backend-repos');
const STATE = path.join(CACHE, 'state.json');

const today = () => new Date().toISOString().slice(0, 10);
const clip = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
const git = (cwd, args, timeout = 30000) => execFileSync('git', args, { cwd, timeout, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const readJson = (file, fallback) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; } };
const wordsRe = (words) => new RegExp(`\\b(${words.map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\\b`, 'i');

function trackedKeys(sources, keyRe) {
  const keys = new Set();
  const walk = (p) => {
    if (!fs.existsSync(p)) return;
    if (fs.statSync(p).isDirectory()) return fs.readdirSync(p).forEach((f) => walk(path.join(p, f)));
    if (p.endsWith('.md')) for (const m of fs.readFileSync(p, 'utf8').matchAll(keyRe)) keys.add(m[0].toUpperCase());
  };
  sources.forEach((s) => walk(path.join(ROOT, s)));
  return keys;
}

function highlighter(config) {
  const keyRe = config.ticketKeyPattern ? new RegExp(config.ticketKeyPattern, 'gi') : null;
  const keys = keyRe ? trackedKeys(config.trackedKeySources ?? [], keyRe) : new Set();
  const topics = (config.topics ?? []).map((t) => ({ name: t.name, re: wordsRe(t.keywords) }));
  const mute = config.muteKeywords?.length ? wordsRe(config.muteKeywords) : null;
  const focus = config.focusKeywords?.length ? wordsRe(config.focusKeywords) : null;
  return (subject) => {
    // another team's change is noise unless it also names our focus
    if (mute?.test(subject) && !focus?.test(subject)) return [];
    const hits = keyRe ? [...new Set([...subject.matchAll(keyRe)].map((m) => m[0].toUpperCase()))].filter((k) => keys.has(k)) : [];
    for (const t of topics) if (t.re.test(subject)) hits.push(t.name);
    return hits;
  };
}

export function buildDigest({ offline = false, peek = false, hook = false } = {}) {
  const config = readJson(path.join(ROOT, 'config/backend-repos.json'), null);
  if (!config?.enabled || !config.repos?.length) return { summary: '', context: '' };   // off until the unit fills it in
  const cloneRoot = config.cloneRoot.replace(/^~/, os.homedir());
  const state = readJson(STATE, { seen: {}, fetchedAt: null });
  const due = !state.fetchedAt || Date.now() - Date.parse(state.fetchedAt) > config.fetchEveryHours * 3600e3;
  const marks = highlighter(config);
  const out = [];
  const flagged = [];
  const problems = [];

  for (const repo of config.repos) {
    const dir = path.join(cloneRoot, repo.name);
    if (!fs.existsSync(path.join(dir, '.git'))) {
      if (offline || hook) { problems.push(`${repo.name}: not cloned (npm run backend-repos)`); continue; }
      try { fs.mkdirSync(cloneRoot, { recursive: true }); git(cloneRoot, ['clone', '--quiet', '--filter=blob:none', '--no-checkout', repo.url, repo.name], 300000); }
      catch (err) { problems.push(`${repo.name}: clone failed — ${clip(String(err.stderr || err.message).trim(), 120)}`); continue; }
    }
    if (!offline && (!hook || due)) {
      try { git(dir, ['fetch', '--quiet', 'origin', ...config.branches.map((b) => `+refs/heads/${b}:refs/remotes/origin/${b}`)], hook ? 20000 : 120000); }
      catch (err) { problems.push(`${repo.name}: fetch failed — ${clip(String(err.stderr || err.message).trim(), 120)}`); }
    }
    for (const branch of config.branches) {
      const id = `${repo.name}@${branch}`;
      let head;
      try { head = git(dir, ['rev-parse', `origin/${branch}`]).trim(); } catch { continue; }
      // first look at a branch: start a week back so the first digest has something to say
      let last = state.seen[id];
      if (!last) try { last = git(dir, ['rev-list', '-1', '--first-parent', '--before=7 days ago', head]).trim(); } catch { /* young branch */ }
      if (!last) { state.seen[id] = head; continue; }
      if (last === head) continue;
      let log = '';
      try { log = git(dir, ['log', '--first-parent', '--date=short', '--format=%h%x09%ad%x09%an%x09%s', `${last}..${head}`]); }
      catch { log = git(dir, ['log', '--first-parent', '--date=short', '--format=%h%x09%ad%x09%an%x09%s', '-n', String(config.maxPerBranch), head]); }
      const commits = log.trim().split('\n').filter(Boolean).map((l) => { const [sha, date, author, subject] = l.split('\t'); return { sha, date, author, subject, hits: marks(subject) }; });
      const lines = commits.slice(0, config.maxPerBranch).map((c) => `- ${c.hits.length ? '⭐ ' : ''}\`${c.sha}\` ${c.date} ${c.author}: ${clip(c.subject, 140)}${c.hits.length ? `  [${c.hits.join(', ')}]` : ''}`);
      if (commits.length > config.maxPerBranch) lines.push(`- … ${commits.length - config.maxPerBranch} more (git -C ${dir} log ${last.slice(0, 9)}..origin/${branch})`);
      out.push(`### ${id} — ${commits.length} new (${last.slice(0, 9)}..${head.slice(0, 9)})\n${lines.join('\n')}`);
      flagged.push(...commits.filter((c) => c.hits.length).map((c) => `  ${id} ${c.sha} ${clip(c.subject, 110)}  [${c.hits.join(', ')}]`));
      if (!peek) state.seen[id] = head;
    }
  }
  if (!offline && (!hook || due)) state.fetchedAt = new Date().toISOString();
  fs.mkdirSync(CACHE, { recursive: true });
  fs.writeFileSync(STATE, JSON.stringify(state, null, 2));

  const file = path.join(CACHE, `${today()}.md`);
  const body = out.join('\n\n');
  if (body) fs.appendFileSync(file, `<!-- ${new Date().toISOString()} -->\n${body}\n\n`);
  const head = body ? `Backend repos — new commits since the last digest (full list: .cache/backend-repos/${today()}.md)` : 'Backend repos: nothing new since the last digest';
  const summary = [head, flagged.length ? `Touching our topics / tracked tickets:\n${flagged.slice(0, 12).join('\n')}` : '', problems.join('\n')].filter(Boolean).join('\n');
  const context = body ? `${summary}\n\nBackend repos digest instructions: these are read-only signals. When a flagged commit touches a feature with a rules file, read the diff (git -C <clone> show <sha>) before the next run of that feature and note behaviour changes in the rules file with the commit + date. Code explains findings and sets up cases; expected results still come from the requirements / rules.` : summary;
  return { summary, context, body };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const args = new Set(process.argv.slice(2));
  const { summary, body } = buildDigest({ offline: args.has('--offline'), peek: args.has('--peek') });
  process.stdout.write(`${body || summary || 'config/backend-repos.json is missing or not enabled — nothing to digest.'}\n${body ? `\n${summary}\n` : ''}`);
}
