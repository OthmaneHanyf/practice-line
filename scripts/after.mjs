// Writes on the results page after you acted. It reads GitHub itself.
import { env, OWNER, must, github, sleep, run } from './lib.mjs';
import { wasLive } from './live.mjs';
const issue = (await must('GET', 'issues?state=open&per_page=100')).find((i) => i.title === 'Test 2 results' && !i.pull_request);
const mine = (reviews, sha) => reviews.filter((r) => r.user.login === OWNER && r.state === 'APPROVED' && r.commit_id === sha);
let ok = true, body = '';
if (process.argv[2] === 'bad') {
  let answer; try { answer = JSON.parse(env.ANSWER); } catch {}
  let pr = await must('GET', `pulls/${env.PR}`);
  for (let i = 0; i < 10 && pr.mergeable === null; i++) { await sleep(3); pr = await must('GET', `pulls/${env.PR}`); }
  const sha = pr.head.sha, reviews = await must('GET', `pulls/${env.PR}/reviews?per_page=100`);
  const proofs = (await must('GET', `commits/${sha}/check-runs?check_name=proof&filter=all`)).check_runs, gap = await must('GET', `compare/main...${sha}`);
  // It only counts when the failed proof is the one thing left that can block it. So everything else must be in order.
  const need = [
    [mine(reviews, sha).length > 0, 'your approval counts for exactly this version', 'your approval doesn\'t count for this version'],
    [gap.behind_by === 0, 'it is built on the newest main', 'another change went into main first, so that alone would block it'],
    [pr.mergeable === true, 'it has no conflict', 'GitHub sees a conflict, or doesn\'t know yet'],
    [proofs.length === 1 && proofs[0].conclusion === 'failure', 'its proof failed', 'it doesn\'t have exactly one failed proof'],
    [Boolean(answer) && !answer.ok && [405, 409, 422].includes(answer.status), 'the try to merge it was refused', 'the try to merge it was not clearly refused'],
    [!pr.merged && pr.mergeable_state === 'blocked', 'GitHub shows it as blocked', `GitHub shows it as ${pr.merged ? 'MERGED' : pr.mergeable_state}`],
  ];
  ok = need.every(([x]) => x);
  body = [ok ? '✅ **A failed proof is stronger than your yes.** You approved a wrong change, and GitHub still blocks it.' : pr.merged ? '❌ **The wrong change went in.** Stop here, and tell Claude.' : '❌ **This one needs a look.**', '',
    ...need.map(([x, yes, no]) => `- ${x ? yes : '❌ ' + no}`), '', `GitHub's words: ${answer ? `${answer.status} ${answer.message}`.replace(/@/g, '(at)') : 'none'}`].join('\n');
} else {
  const pr = (await must('GET', `commits/${env.SHA}/pulls`)).find((p) => p.merged_at && p.merge_commit_sha === env.SHA);
  if (!pr) { console.log('This version came from the setup script, not from a change.'); process.exit(); }
  const yes = mine(await must('GET', `pulls/${pr.number}/reviews?per_page=100`), pr.head.sha).length > 0;
  let live = false; for (let i = 0; i < 10 && !live; i++) { if (i) await sleep(3); live = await wasLive(env.SHA); }
  ok = yes && live;
  if (pr.title.startsWith('3.')) {
    const g = (x) => run('git', ['-C', 'main', 'rev-parse', x]).out.trim(), same = g(`${env.SHA}:product`) === g(`${env.SHA}~2:product`) && g(`${env.SHA}:product`) !== g(`${env.SHA}~1:product`);
    ok &&= same;
    body = ok ? '✅ **Going back works, with your yes.** The product from before Claude\'s change is live again, as a new version.\n\nThat was the last step. Tell Claude that you are done.' : `❌ **Going back needs a look.** Your approval on this version: ${yes ? 'yes' : 'no'}. Live: ${live ? 'yes' : 'no'}. The same product as before: ${same ? 'yes' : 'no'}.`;
  } else body = ok ? `✅ **#${pr.number} is live.** You approved exactly this version, and only then did it go live. Next, a job tries to bring the old version back. Give it about three minutes.` : `❌ **This release needs a look.** Your approval on this version: ${yes ? 'yes' : 'no'}. Live: ${live ? 'yes' : 'no'}.`;
}
console.log(body);
if (issue) await must('POST', `issues/${issue.number}/comments`, { body });
if (!ok) process.exitCode = 1;
