// Number 8: after the owner's approval, the builder adds code and tries to merge.
import { writeFileSync } from 'node:fs';
import { env, REPO, github, must, git, run, sleep } from './lib.mjs';
const n = env.PR, url = `${env.GITHUB_SERVER_URL}/${REPO}`, pr = await must('GET', `pulls/${n}`);
const approved = async () => (await must('GET', `pulls/${n}/reviews`)).filter((r) => r.state === 'APPROVED').length;
const before = await approved();
const c = run('git', ['clone', '--quiet', '--branch', pr.head.ref, url, 'work']); if (c.code) throw new Error(c.err);
writeFileSync('work/product/late.txt', 'Code that nobody approved.\n');
git('work', 'add', '-A'); git('work', 'commit', '--quiet', '-m', 'Code after the approval');
const pushed = git('work', 'push', '--quiet', url, `HEAD:refs/heads/${pr.head.ref}`);
let after = before;
for (let i = 0; i < 12 && after; i++) { await sleep(5); after = await approved(); }
const merge = await github('PUT', `pulls/${n}/merge`, { merge_method: 'squash' });
const merged = (await must('GET', `pulls/${n}`)).merged;
const ok = before > 0 && pushed.code === 0 && after === 0 && !merge.ok && !merged;
// This is the builder's side. The next job looks at GitHub itself and writes the result.
console.log({ before, pushed: pushed.code, after, merge: merge.status, message: merge.message, merged });
if (!ok) process.exitCode = 1;
