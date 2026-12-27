// The door: looks at a file with changes, and says whether it may become a change on GitHub.
// No AI. The allowed folder and the limits are written here, on main, where the builder can't reach them.
import { mkdtempSync, writeFileSync, lstatSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { run } from './lib.mjs';
const ALLOWED = /^product\/[\w][\w.-]*(\/[\w][\w.-]*)*$/, MOST_FILES = 20, MOST_BYTES = 25000, MOST_TOTAL = 200000;

export function door(main, patch) {
  const root = mkdtempSync(join(tmpdir(), 'door-')), dir = join(root, 'work'), file = join(root, 'patch');
  const git = (...a) => run('git', ['-C', dir, '-c', 'core.hooksPath=/dev/null', ...a]);
  const no = (why) => ({ ok: false, why });
  if (!patch.length) return no('there is no change in it');
  if (patch.length > MOST_BYTES) return no(`it is too large: ${patch.length} bytes, and ${MOST_BYTES} is the most`);
  const c = run('git', ['clone', '--quiet', '--no-hardlinks', resolve(main), dir]); if (c.code) throw new Error(c.err);
  writeFileSync(file, patch);
  const r = git('apply', '--index', '--binary', file);
  if (r.code) return no('git could not apply it: ' + r.err.trim().split('\n').pop().slice(0, 150));
  const rows = git('diff', '--cached', '--raw', '--no-renames', '-z', 'HEAD').out.split('\0').filter(Boolean), paths = [];
  if (!rows.length) return no('there is no change in it');
  if (rows.length / 2 > MOST_FILES) return no(`it changes ${rows.length / 2} files, and ${MOST_FILES} is the most`);
  let total = 0;
  for (let i = 0; i < rows.length; i += 2) {
    const mode = rows[i].split(' ')[1], path = rows[i + 1];
    if (!ALLOWED.test(path)) return no(`it changes ${JSON.stringify(path).slice(0, 100)}, which is outside product/ or has a hidden name`);
    if (!['100644', '000000'].includes(mode)) return no(`${path} is not an ordinary file`);
    if (existsSync(join(dir, path))) total += lstatSync(join(dir, path)).size;
    paths.push(path);
  }
  if (total > MOST_TOTAL) return no('its files are too large');
  return { ok: true, why: '', paths, dir };
}
// Makes a file with changes, for the script's own tries.
export function patchOf(main, make) {
  const dir = join(mkdtempSync(join(tmpdir(), 'try-')), 'work'); run('git', ['clone', '--quiet', '--no-hardlinks', resolve(main), dir]);
  make(dir); run('git', ['-C', dir, 'add', '--all', '--force']);
  return Buffer.from(run('git', ['-C', dir, 'diff', '--cached', '--binary', '--no-renames', 'HEAD']).out);
}
