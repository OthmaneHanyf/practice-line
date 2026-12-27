// Small helpers. No outside packages.
import { appendFileSync, mkdtempSync, cpSync, chmodSync, readdirSync, statSync, lstatSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const env = process.env;
export const REPO = env.GITHUB_REPOSITORY;
export const OWNER = REPO?.split('/')[0];
export const RUN_URL = `${env.GITHUB_SERVER_URL}/${REPO}/actions/runs/${env.GITHUB_RUN_ID}`;
export const sleep = (s) => new Promise((r) => setTimeout(r, s * 1000 * Number(env.PRACTICE_CLOCK ?? 1)));

// One call to GitHub, with the token that this job was given. It never throws on a refusal.
export async function github(method, path, body) {
  const url = path.startsWith('http') ? path : `${env.GITHUB_API_URL}${path.startsWith('/') ? path : `/repos/${REPO}/${path}`}`;
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(url, {
      method,
      headers: { authorization: `Bearer ${env.TOKEN}`, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', 'user-agent': 'practice-line' },
      body: body ? JSON.stringify(body) : undefined,
    }).catch((e) => ({ status: 0, text: async () => String(e) }));
    const text = await res.text();
    if ((res.status === 0 || res.status >= 500) && attempt < 4) { await sleep(3 * attempt); continue; }
    let data; try { data = JSON.parse(text); } catch { data = { message: text.slice(0, 300) }; }
    return { status: res.status, ok: res.status >= 200 && res.status < 300, data, message: String(data?.message ?? '') + (data?.errors ? ' ' + JSON.stringify(data.errors) : '') };
  }
}
export async function must(method, path, body) {
  const r = await github(method, path, body);
  if (!r.ok) throw new Error(`${method} ${path} answered ${r.status}: ${r.message}`);
  return r.data;
}

export function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 1 << 24, ...opts });
  return { code: r.status, out: r.stdout ?? '', err: (r.stderr ?? '') + (r.error ? String(r.error.message) : ''), late: r.error?.code === 'ETIMEDOUT' };
}
// git with this job's token, passed on the command line only.
export function git(dir, ...args) {
  const auth = Buffer.from(`x-access-token:${env.TOKEN}`).toString('base64');
  return run('git', ['-C', dir, '-c', `http.extraheader=AUTHORIZATION: basic ${auth}`, '-c', 'user.name=practice-builder', '-c', 'user.email=builder@users.noreply.github.com', ...args], { env: { ...env, GIT_TERMINAL_PROMPT: '0' } });
}

export function output(name, value) {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  if (!env.GITHUB_OUTPUT) return console.log(`${name}=${text}`);
  const mark = randomUUID();
  appendFileSync(env.GITHUB_OUTPUT, `${name}<<${mark}\n${text}\n${mark}\n`);
}
export const summary = (text) => { console.log(text); if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, text + '\n'); };

// A closed room for code that we don't trust (the builder's product, a plugin, a plugin's tests):
// another user, no internet, no keys, its own copy of the files, and a time limit.
export function room(copies) {
  const dir = mkdtempSync(join(tmpdir(), 'room-'));
  chmodSync(dir, 0o755);
  const places = {};
  for (const [name, from] of Object.entries(copies)) {
    places[name] = join(dir, name);
    cpSync(from, places[name], { recursive: true, verbatimSymlinks: true });
    openUp(places[name]);
  }
  places.out = join(dir, 'out');
  spawnSync('mkdir', ['-m', '777', places.out]);
  return places;
}
function openUp(path) {
  const s = lstatSync(path);
  if (s.isSymbolicLink()) return;
  chmodSync(path, s.isDirectory() ? 0o755 : 0o644);
  if (s.isDirectory()) for (const f of readdirSync(path)) openUp(join(path, f));
}
export function runInRoom(args, vars, seconds) {
  const inside = ['unshare', '--net', '--pid', '--fork', '--kill-child', '--mount-proc', '--',
    'setpriv', '--reuid=65534', '--regid=65534', '--clear-groups', '--no-new-privs', '--',
    'env', '-i', 'HOME=/nonexistent', ...Object.entries(vars).map(([k, v]) => `${k}=${v}`),
    'timeout', '--kill-after=2', String(seconds), process.execPath, ...args];
  const r = process.getuid() === 0 ? run(inside[0], inside.slice(1), { cwd: '/' }) : run('sudo', ['-n', ...inside], { cwd: '/' });
  return { ...r, late: r.code === 124 || r.code === 137 };
}
// If the room can't be closed, stop. Never run untrusted code in the open.
export function checkRoom() {
  const r = runInRoom(['-e', 'console.log(process.getuid(), Object.keys(process.env).join())'], {}, 20);
  if (r.code !== 0 || !r.out.startsWith('65534 ')) throw new Error(`The closed room doesn't work here: ${r.err || r.out}`);
}
export const isFile = (p) => { try { return lstatSync(p).isFile(); } catch { return false; } };
export const listFiles = (dir, base = '') => {
  let all = [];
  for (const f of readdirSync(join(dir, base))) {
    const rel = base ? `${base}/${f}` : f, s = lstatSync(join(dir, rel));
    if (s.isDirectory()) all = all.concat(listFiles(dir, rel)); else all.push({ path: rel, kind: s.isFile() ? 'file' : 'other', size: s.size });
  }
  return all;
};
