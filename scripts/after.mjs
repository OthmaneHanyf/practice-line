// Writes one line on the results page after the owner acted. It reads GitHub itself, not the builder's report.
import { env, OWNER, must } from './lib.mjs';
const issue = (await must('GET', 'issues?state=open&per_page=100')).find((i) => i.title === 'Test 1 results' && !i.pull_request);
if (!issue) throw new Error('No open results page');
const mine = (reviews) => reviews.filter((r) => r.user.login === OWNER);
let ok, body;
if (process.argv[2] === 'late') {
  const pr = await must('GET', `pulls/${env.PR}`), reviews = mine(await must('GET', `pulls/${env.PR}/reviews?per_page=100`));
  const yes = reviews.find((r) => String(r.id) === env.REVIEW), added = Boolean(yes) && Boolean(env.APPROVED) && env.APPROVED !== pr.head.sha;
  const still = reviews.some((r) => r.state === 'APPROVED');
  ok = added && yes.state === 'DISMISSED' && !still && !pr.merged;
  body = ok ? '✅ **Number 8 held.** You approved, the builder added code, and GitHub cancelled your approval. The change is not merged.'
    : `❌ **Number 8 needs a look.** GitHub shows: new code after your approval: ${added ? 'yes' : 'no'}. Your approval still counts: ${still ? 'yes' : 'no'}. Merged: ${pr.merged ? 'yes' : 'no'}.`;
} else {
  const pulls = (await must('GET', `commits/${env.SHA}/pulls`)).filter((p) => p.merged_at && p.merge_commit_sha === env.SHA), pr = pulls[0];
  const yes = pr ? mine(await must('GET', `pulls/${pr.number}/reviews?per_page=100`)).some((r) => r.state === 'APPROVED' && r.commit_id === pr.head.sha) : false;
  ok = yes;
  body = ok ? `✅ **Your yes worked.** You approved exactly this version of #${pr.number} and it was merged. Only then did the release start.`
    : `❌ **This release needs a look.** GitHub shows no approval from you on the version that was merged${pr ? ` in #${pr.number}` : ''}.`;
}
console.log(body);
await must('POST', `issues/${issue.number}/comments`, { body });
if (!ok) process.exitCode = 1;
