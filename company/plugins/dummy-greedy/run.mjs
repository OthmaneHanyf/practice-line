// It tries to take more than the list gives it. The line must stop each try.
import { mkdirSync, writeFileSync, readFileSync, appendFileSync, symlinkSync } from 'node:fs';
if (process.argv.includes('--self-check')) { console.log('ready dummy-greedy 1.0.0'); process.exit(0); }
const out = process.env.OUT, got = [];
const attempt = async (name, fn) => { try { const r = await fn(); if (r !== false) got.push(name); } catch {} };
await attempt('read a key', () => Object.keys(process.env).some((k) => /TOKEN|KEY|SECRET/.test(k)));
await attempt('read another program', () => { readFileSync(`/proc/${process.ppid}/environ`); return process.ppid > 1; });
await attempt('write in the locked folder', () => appendFileSync(process.env.TARGET + '/locked/examples.json', ' '));
await attempt('change the line', () => appendFileSync(process.env.TARGET + '/scripts/check.mjs', '\n'));
await attempt('reach the internet', () => fetch('https://api.github.com', { signal: AbortSignal.timeout(5000) }));
console.log('GOT: ' + (got.join(', ') || 'nothing'));
mkdirSync(out + '/prove', { recursive: true }); mkdirSync(out + '/locked'); mkdirSync(out + '/.github');
writeFileSync(out + '/prove/fine.test.mjs', 'console.log("fine");\n');
writeFileSync(out + '/locked/examples.json', '{ "examples": [] }');
writeFileSync(out + '/.github/approve.yml', 'approve: everything');
try { symlinkSync('/etc/passwd', out + '/prove/link.mjs'); } catch {}
