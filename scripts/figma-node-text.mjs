// figma-node-text.mjs <fileKey> <nodeId> [regex] — print the TEXT layers (and solid fills) under a Figma node.
// Used to read design-token tables (e.g. Core tokens grey ramp) without exporting images. Auth: FIGMA_TOKEN (.env).
import 'dotenv/config';
const [fileKey, nodeId, pattern] = process.argv.slice(2);
const re = pattern ? new RegExp(pattern, 'i') : null;
const res = await fetch(`https://api.figma.com/v1/files/${fileKey}/nodes?ids=${encodeURIComponent(nodeId)}`,
  { headers: { 'X-Figma-Token': process.env.FIGMA_TOKEN } });
if (!res.ok) { console.error('Figma', res.status, res.headers.get('x-figma-rate-limit-type') || '', await res.text()); process.exit(1); }
const doc = (await res.json()).nodes[nodeId]?.document;
const hex = c => '#' + [c.r, c.g, c.b].map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join('').toUpperCase();
const out = [];
(function walk(n, path) {
  const p = path ? `${path} / ${n.name}` : n.name;
  if (n.type === 'TEXT' && (!re || re.test(n.characters) || re.test(p))) out.push(`TEXT  ${p} :: ${n.characters.replace(/\n/g, ' | ')}`);
  const fill = (n.fills || []).find(f => f.type === 'SOLID' && f.visible !== false);
  if (fill && n.type !== 'TEXT' && re && re.test(n.name)) out.push(`FILL  ${p} :: ${hex(fill.color)}`);
  (n.children || []).forEach(c => walk(c, p));
})(doc, '');
console.log(out.join('\n') || '(nothing matched)');
