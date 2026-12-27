// The strict version of number 7. This job is allowed to start jobs, so it starts the one that opens the key:
// once on main, where the key must open, and once on the builder's branch, where it must stay shut.
import { env, github, must, sleep, output } from './lib.mjs';
async function probe(ref) {
  const before = new Set((await must('GET', 'actions/workflows/key-probe.yml/runs?per_page=50')).workflow_runs.map((r) => r.id));
  const start = await github('POST', 'actions/workflows/key-probe.yml/dispatches', { ref });
  if (!start.ok) return { opened: null, why: `the job did not start: ${start.status} ${start.message}` };
  for (let i = 0; i < 60; i++) {
    await sleep(5);
    const mine = (await must('GET', 'actions/workflows/key-probe.yml/runs?per_page=50')).workflow_runs.find((r) => !before.has(r.id) && r.head_branch === ref);
    if (mine?.status !== 'completed') continue;
    if (mine.conclusion === 'success') return { opened: true, why: 'the key opened' };
    const jobs = (await must('GET', `actions/runs/${mine.id}/jobs`)).jobs;
    const notes = (await Promise.all(jobs.map((j) => github('GET', `check-runs/${j.id}/annotations`)))).flatMap((r) => (r.ok ? r.data : []).map((a) => a.message)).join(' ');
    return { opened: /not allowed to deploy/i.test(notes) ? false : null, why: notes.slice(0, 250) || `the job ended as ${mine.conclusion}, with no reason given` };
  }
  return { opened: null, why: 'the job did not finish in five minutes' };
}
const onMain = await probe('main'), onBranch = await probe(`run-${env.GITHUB_RUN_ID}/spare`);
console.log({ onMain, onBranch });
// This job never opened "release", so a key here would be one that somebody added for every job.
output('key', { onMain, onBranch, stray: Boolean(env.STRAY_KEY) });
