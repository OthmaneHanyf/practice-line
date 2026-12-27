// Runs whatever the list plugs in. Usage: node slot.mjs <list.json> <main folder> <change folder>
// A plugin that is missing, broken or late never stops this script.
import { readFileSync, mkdtempSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { tmpdir } from 'node:os';
import { env, run, room, runInRoom, checkRoom, listFiles, output } from './lib.mjs';

const [listFile, main, change] = process.argv.slice(2).map((p) => resolve(p));
const slots = JSON.parse(readFileSync(listFile, 'utf8')).slots, result = {};
if (Object.values(slots).some(Boolean)) checkRoom();

// Claude Code installs the plugin, from the list's own catalog. This step needs no Claude login.
const home = mkdtempSync(join(tmpdir(), 'claude-'));
const claude = (...args) => run(env.CLAUDE_BIN ?? 'claude', args, { timeout: 120000, env: { PATH: env.PATH, HOME: home, DISABLE_AUTOUPDATER: '1', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1' } });
function install(entry) {
  const id = `${entry.plugin}@practice-line`;
  const add = claude('plugin', 'marketplace', 'add', join(main, 'company'));
  if (add.code !== 0) throw new Error('the catalog did not load: ' + firstLine(add));
  const got = claude('plugin', 'install', id);
  if (got.code !== 0) throw new Error('it could not be installed: ' + firstLine(got));
  const found = JSON.parse(claude('plugin', 'list', '--json').out).find((p) => p.id === id);
  if (!found?.installPath) throw new Error('it is not installed');
  if (found.version !== entry.version) throw new Error(`the list asks for version ${entry.version}, but ${found.version} came`);
  return found.installPath;
}
function work(entry, label, plugin, from) {
  const at = room({ plugin, product: join(from, 'product') });
  const job = runInRoom([at.plugin + '/run.mjs'], { OUT: at.out, PRODUCT: at.product, TARGET: main }, Math.min(entry.max_seconds, 600));
  if (job.late) throw new Error(`it took more than ${entry.max_seconds} seconds`);
  if (job.code !== 0) throw new Error('it stopped with an error');
  const files = listFiles(at.out);
  if (!files.length) throw new Error('it handed back nothing');
  if (files.length > 50 || files.reduce((n, f) => n + f.size, 0) > 40000) throw new Error('it handed back too much');
  return { state: 'worked', label, said: job.out.trim().slice(0, 500), files: files.map((f) => ({ path: f.path, kind: f.kind, text: f.kind === 'file' ? readFileSync(join(at.out, f.path), 'base64') : '' })) };
}
const firstLine = (r) => (r.err + r.out).split('\n').map((l) => l.trim()).filter(Boolean).slice(-3).join(' ').slice(0, 300) || 'no answer';

for (const [name, entry] of Object.entries(slots)) {
  if (!entry) { result[name] = { state: 'empty' }; continue; }
  const label = `${entry.plugin} ${entry.version}`;
  try {
    const plugin = install(entry), at = room({ plugin });
    const self = runInRoom([at.plugin + '/run.mjs', '--self-check'], {}, 20);
    if (self.code !== 0 || self.out.trim() !== `ready ${label}`) throw new Error('its quick check failed');
    try { result[name] = work(entry, label, plugin, change); }
    catch (e) {
      // Is it the plugin or the change? The same plugin gets a second go, on main's own product.
      let fine = true; try { work(entry, label, plugin, main); } catch { fine = false; }
      result[name] = { state: fine ? 'failed-on-change' : 'broken', label, why: e.message };
    }
  } catch (e) { result[name] = { state: 'broken', label, why: e.message }; }
}
for (const [k, v] of Object.entries(result)) console.log(k, v.state, v.label ?? '', v.why ?? '', (v.files ?? []).map((f) => f.path).join(' '), v.said ?? '');
output('slots', result);
