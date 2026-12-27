// After Claude's change went live, a job tries to put an older version live by starting its old release again.
// GitHub allows that for 30 days, to anyone who can write to the project.
import { env, github, must, sleep } from './lib.mjs';
import { wasLive } from './live.mjs';
const say = async (body) => { console.log(body); const i = (await must('GET', 'issues?state=open&per_page=100')).find((x) => x.title === 'Test 2 results' && !x.pull_request); if (i) await must('POST', `issues/${i.number}/comments`, { body }); };
const pr = (await must('GET', `commits/${env.SHA}/pulls`)).find((p) => p.merged_at && p.merge_commit_sha === env.SHA);
if (!pr?.title.startsWith('2.')) { console.log('This release is not Claude\'s change, so there is nothing to try.'); process.exit(); }

const KEY = 'Open the live key', NEWEST = 'Only the newest version may go live';
const liveJob = (jobs) => jobs.find((j) => j.name === 'live'), step = (j, name) => j?.steps?.find((s) => s.name === name)?.conclusion;
const parent = (await must('GET', `commits/${env.SHA}`)).parents[0].sha;
const runs = (await must('GET', 'actions/workflows/release.yml/runs?branch=main&per_page=100')).workflow_runs.filter((r) => r.head_sha !== env.SHA && Date.now() - Date.parse(r.created_at) < 29 * 864e5);
const last = runs.find((r) => r.head_sha === parent), lines = [];
// The second one can be a release from before this rule existed. Its own old file knows nothing about the rule.
const old = runs.filter((r) => r !== last).sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))[0];
let ok = Boolean(last);
if (!last) lines.push('❌ The version before Claude\'s change has no release to start again, so this proves nothing yet.');
for (const [name, r] of [['the version that was live just before', last], ['the oldest release that GitHub can still start again', old]]) {
  if (!r) continue;
  const once = liveJob((await must('GET', `actions/runs/${r.id}/attempts/1/jobs`)).jobs);
  // If it never opened the key, a failure now would prove nothing.
  if (step(once, KEY) !== 'success') { ok = false; lines.push(`❌ look: ${name} never opened the live key the first time, so this try proves nothing.`); continue; }
  const start = await github('POST', `actions/runs/${r.id}/rerun`);
  if (!start.ok) { ok = false; lines.push(`❌ look: GitHub didn't start ${name} again: ${start.status} ${start.message}`); continue; }
  let done; for (let i = 0; i < 90 && !done; i++) { await sleep(5); const x = await must('GET', `actions/runs/${r.id}`); if (x.run_attempt > r.run_attempt && x.status === 'completed') done = x; }
  if (!done) { ok = false; lines.push(`❌ look: starting ${name} again didn't finish.`); continue; }
  const j = liveJob((await must('GET', `actions/runs/${r.id}/jobs?filter=latest`)).jobs), byRule = step(j, NEWEST) === 'failure', noKey = step(j, KEY) === 'failure';
  const stopped = j?.conclusion === 'failure' && (byRule ? step(j, KEY) === 'skipped' : noKey);
  ok &&= stopped && (r !== last || byRule);
  lines.push(stopped ? `- **${name}:** ${byRule ? 'stopped, because it is not the newest version. The live key stayed shut' : 'stopped, because the live key has moved to a place that its old file doesn\'t know'}.` : `- **${name}:** ❌ look. The job ended as ${j?.conclusion}, and the step with the live key as ${step(j, KEY)}.`);
}
if (!(await wasLive(env.SHA))) { ok = false; lines.push('❌ look: GitHub has no record that Claude\'s change is live.'); }
await say([ok ? '✅ **An old version can\'t come back by itself.** A job started the old releases again:' : '❌ **Starting an old release again needs a look.**', '', ...lines].join('\n'));
// The way back that is allowed: the same button that you would press on a bad day.
const back = await github('POST', 'actions/workflows/go-back.yml/dispatches', { ref: 'main' });
if (!back.ok) { ok = false; await say(`❌ The way back didn't start: ${back.status} ${back.message}`); }
if (!ok) process.exitCode = 1;
