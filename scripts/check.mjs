// Judges one change, on a fresh computer. Usage: node check.mjs <list.json> <main folder> <change folder>
// The examples and this script come from main, never from the change.
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync } from 'node:fs';
import { resolve, join, dirname, normalize } from 'node:path';
import { tmpdir } from 'node:os';
import { env, run, room, runInRoom, checkRoom, output, summary } from './lib.mjs';

const [listFile, main, change] = process.argv.slice(2).map((p) => resolve(p));
const list = JSON.parse(readFileSync(listFile, 'utf8')).slots;
let slots; try { slots = JSON.parse(env.SLOTS); } catch { slots = {}; }
// Which version is judged is settled here, before any code from the change runs.
const sha = run('git', ['-C', change, 'rev-parse', 'HEAD']).out.trim();
if (!/^[0-9a-f]{40}$/.test(env.CHANGE ?? '') || sha !== env.CHANGE) throw new Error(`asked to judge ${env.CHANGE}, but this is ${sha}`);
const touched = run('git', ['-C', change, 'diff', '--name-only', `${env.MAIN_SHA}...${sha}`]).out.trim().split('\n').filter(Boolean);
// The proof only means something for the main that it was made against.
const base = run('git', ['-C', change, 'merge-base', sha, 'refs/remotes/origin/main']).out.trim();
checkRoom();
// Words that come from the change or a plugin are shown as plain text, so they can't dress up the page.
const plain = (s) => '`' + String(s).replace(/[`\r\n]/g, ' ').slice(0, 300) + '`';

// 1. Take only the files that the list allows. One wrong file and nothing from that plugin counts.
const safe = {};
for (const [name, entry] of Object.entries(list)) {
  if (!entry) { safe[name] = { state: 'empty' }; continue; }
  const label = `${entry.plugin} ${entry.version}`, s = slots[name];
  if (s?.state !== 'worked') { safe[name] = { state: 'broken', label, why: String(s?.why ?? 'its job did not finish').slice(0, 300) }; continue; }
  const files = Array.isArray(s.files) ? s.files : [];
  const wrong = files.filter((f) => f.kind !== 'file' || typeof f.path !== 'string' || normalize(f.path) !== f.path || !/^[\w./-]+$/.test(f.path) || !f.path.startsWith(entry.folder) || !f.path.endsWith(entry.ending));
  if (wrong.length) safe[name] = { state: 'refused', label, why: 'it handed back files that the list does not allow: ' + wrong.map((f) => String(f.path).slice(0, 60)).join(', '), said: String(s.said ?? '').slice(0, 300) };
  else if (!files.length) safe[name] = { state: 'broken', label, why: 'it handed back nothing' };
  else safe[name] = { state: 'worked', label, files };
}

// 2. The locked examples.
const at = room({ product: join(change, 'product') }), failures = [];
if (base !== env.MAIN_SHA) failures.push('it is not built on the main that this proof used. Update it, and prove it again');
const examples = JSON.parse(readFileSync(join(main, 'locked/examples.json'), 'utf8')).examples;
for (const e of examples) {
  const r = runInRoom([at.product + '/price.mjs', e.unit, e.quantity], {}, 10);
  if (r.code !== 0 || r.out.trimEnd() !== e.expected) failures.push(`${e.unit} x ${e.quantity} should be ${e.expected}, but the product says ${r.code === 0 ? plain(r.out.trimEnd().slice(0, 60)) : 'nothing'}`);
}
const passed = examples.length - failures.length;
// A new example only tests something if today's version fails it.
const fresh = examples.filter((e) => e.kind === 'new'), today = room({ product: join(main, 'product') });
const fails = fresh.filter((e) => runInRoom([today.product + '/price.mjs', e.unit, e.quantity], {}, 10).out.trimEnd() !== e.expected).length;

// 3. The plugin's tests. Exit code 0 means right, 3 means "the product is wrong".
// Anything else is a crash, and then the same test runs on main's own product. If it works there, the change is to blame.
// If it crashes there too, it is the plugin's mistake, which can't stop your work. The page then says "basic proof only".
let extra = 0;
if (slots.prove?.state === 'failed-on-change' && list.prove) failures.push(`${plain(safe.prove.label)} works on main, but not on this change: ${plain(slots.prove.why)}`);
if (safe.prove?.state === 'worked') {
  const dir = mkdtempSync(join(tmpdir(), 'tests-'));
  for (const f of safe.prove.files) { mkdirSync(dirname(join(dir, f.path)), { recursive: true }); writeFileSync(join(dir, f.path), Buffer.from(f.text, 'base64')); }
  const place = room({ tests: dir, product: join(change, 'product') }), old = room({ tests: dir, product: join(main, 'product') });
  for (const f of safe.prove.files) {
    const r = runInRoom([join(place.tests, f.path)], { PRODUCT: place.product }, list.prove.max_seconds);
    if (r.code === 0) extra++;
    else if (r.code === 3) failures.push(plain(r.out.trim().split('\n')[0].slice(0, 200) || `${f.path} failed`));
    else if ([0, 3].includes(runInRoom([join(old.tests, f.path)], { PRODUCT: old.product }, list.prove.max_seconds).code)) failures.push(`its test ${plain(f.path)} works on main, but ${r.late ? 'never finished' : 'crashed'} on this change`);
    else { safe.prove = { state: 'broken', label: safe.prove.label, why: `its test ${f.path} ${r.late ? 'never finished' : 'crashed'}` }; break; }
  }
}

// 4. The page that the owner reads.
const lockedTouched = touched.filter((f) => !f.startsWith('product/'));
const full = safe.prove?.state === 'worked';
const said = (s, empty) => s.state === 'empty' ? `the slot is empty, ${empty}` : s.state === 'worked' ? `${s.label} worked` : `${s.label} counts as empty, because ${plain(s.why)}`;
const page = [
  failures.length ? '**This change is wrong.**' : full ? '**This change does what the list says. Full proof.**' : '**This change does what the list says. Basic proof only.**', '',
  `- **Locked examples:** ${passed} of ${examples.length} passed.`,
  ...(fresh.length ? [`- **New examples:** ${fails} of ${fresh.length} fail on the version that is on main now${fails === fresh.length ? ', so they test something new' : ''}.`] : []),
  `- **Prove:** ${safe.prove ? said(safe.prove, 'so only the locked examples ran') : 'no such slot'}${full ? `, ${extra} extra test${extra === 1 ? '' : 's'} passed` : ''}.`,
  `- **Show:** ${safe.show ? said(safe.show, 'so there is no video') : 'no such slot'}.`,
  `- **Files changed:** ${touched.map(plain).join(', ') || 'none'}.`,
  ...(lockedTouched.length ? [`- **Look closely:** it also changes ${lockedTouched.map(plain).join(', ')}. The proof used main's own copy.`] : []),
  ...failures.map((f) => `- **Wrong:** ${f}.`),
].join('\n').replace(/@/g, '(at)');
summary(page);
output('verdict', { sha, fresh: fresh.length > 0 && fails === fresh.length, ships: failures.length === 0, proof: full ? 'full' : 'basic', page, slots: Object.fromEntries(Object.entries(safe).map(([k, v]) => [k, { state: v.state, why: v.why, said: v.said }])) });
